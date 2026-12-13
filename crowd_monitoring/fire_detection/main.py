"""
fire_detector_color.py

Fire detection service using classic HSV color thresholding.
Handles fire detection only - crowd detection and stampede detection
are separate services.

Input: frame metadata JSON from Video Processing (video_id, video_path,
frame_width, frame_height, frames[]).

Output: detections JSON for Data Aggregation (video_id, detections[]),
each with frame_id, timestamp, camera_id, zone_id, fire_detected,
smoke_detected, confidence, severity, and bounding_box when fire is
detected.

camera_id/zone_id aren't in the frame metadata we get from Video
Processing, so they're passed in per-video by the caller (one video =
one fixed camera in one zone). If that changes we'll need to pull
them from a lookup table instead.

Uses HSV color thresholding to find red/orange/yellow blobs - no
model to load, runs fast. On its own it is prone to false positives
(stage lighting, orange signage, club scarves, skin tones), so
FireDetector adds a temporal layer on top: a region only counts as
fire once it shows up in N of the last M frames AND it moves/flickers
(frame differencing + area variation). Static orange objects are
rejected. Smoke is a rough gray/low-saturation heuristic, only
reported next to confirmed fire.

process_frame() is the old stateless single-frame check (kept for
backward compatibility and as the baseline in evaluate.py).
FireDetector / process_video() are the temporal versions.
"""

import os
import json
import sys
from collections import deque

import cv2
import numpy as np


# HSV range for fire-colored pixels (red/orange/yellow)
FIRE_LOWER_HSV = (0, 100, 150)
FIRE_UPPER_HSV = (35, 255, 255)
FIRE_MIN_AREA_PX = 800          # ignore blobs smaller than this

# smoke tends to be low-saturation gray/white; much less reliable
# than the fire color check
SMOKE_LOWER_HSV = (0, 0, 120)
SMOKE_UPPER_HSV = (180, 40, 220)
SMOKE_MIN_AREA_PX = 1500

# severity buckets - cutoffs picked by hand, retune once we have
# real footage to test against
SEVERITY_MEDIUM_CONF = 0.5
SEVERITY_HIGH_CONF = 0.8

# confidence reported when nothing is detected
NO_DETECTION_CONFIDENCE = 0.03

# --- temporal filter (FireDetector) ---
TEMPORAL_N = 3                  # region must be seen in N ...
TEMPORAL_M = 5                  # ... of the last M frames
MATCH_IOU = 0.15                # min IoU to treat a blob as the same region
MOTION_PIXEL_DELTA = 25         # gray level change that counts as "moved"
MIN_MOTION_RATIO = 0.04         # mean fraction of changed pixels in the box
MIN_AREA_CV = 0.08              # OR: std/mean of blob area over the window
MAX_REGIONS = 5                 # cap on regions reported per frame


def load_exclusion_mask(mask_path, frame_shape):
    """
    Loads a per-camera mask image (white = scan, black = ignore, e.g.
    roof, signage, floodlights) and resizes it to the frame size.
    Returns a uint8 0/255 array, or None if no path is given.
    """
    if not mask_path:
        return None
    img = cv2.imread(mask_path, cv2.IMREAD_GRAYSCALE)
    if img is None:
        print(f"[fire_detector_color] WARNING: couldn't read mask: {mask_path}, ignoring")
        return None
    h, w = frame_shape[:2]
    img = cv2.resize(img, (w, h), interpolation=cv2.INTER_NEAREST)
    return np.where(img > 127, 255, 0).astype(np.uint8)


def _detect_fire_blobs(frame_bgr, scan_mask=None):
    """
    Returns a list of (x, y, w, h, area) boxes for fire-colored
    regions in the frame, sorted largest-first. scan_mask (optional,
    255 = scan) excludes ignored areas.
    """
    hsv = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2HSV)
    mask = cv2.inRange(hsv, np.array(FIRE_LOWER_HSV), np.array(FIRE_UPPER_HSV))
    if scan_mask is not None:
        mask = cv2.bitwise_and(mask, scan_mask)

    kernel = np.ones((5, 5), np.uint8)
    mask = cv2.erode(mask, kernel, iterations=1)
    mask = cv2.dilate(mask, kernel, iterations=2)

    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)

    boxes = []
    for c in contours:
        area = cv2.contourArea(c)
        if area > FIRE_MIN_AREA_PX:
            x, y, w, h = cv2.boundingRect(c)
            boxes.append((x, y, w, h, area))

    boxes.sort(key=lambda b: b[4], reverse=True)
    return boxes


def _detect_smoke(frame_bgr, scan_mask=None, near_boxes=None):
    """
    Rough smoke check - looks for large low-saturation gray/white
    blobs. Not a reliable smoke detector; a real version would need
    optical flow or a trained model.

    If near_boxes (list of (x, y, w, h)) is given, only blobs
    overlapping the area around/above a fire box count - smoke far
    from any fire is ignored.
    """
    hsv = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2HSV)
    mask = cv2.inRange(hsv, np.array(SMOKE_LOWER_HSV), np.array(SMOKE_UPPER_HSV))
    if scan_mask is not None:
        mask = cv2.bitwise_and(mask, scan_mask)
    if near_boxes:
        zone = np.zeros_like(mask)
        fh, fw = mask.shape[:2]
        for (x, y, w, h) in near_boxes:
            x0, x1 = max(0, x - w // 2), min(fw, x + w + w // 2)
            y0, y1 = max(0, y - 2 * h), min(fh, y + h)
            zone[y0:y1, x0:x1] = 255
        mask = cv2.bitwise_and(mask, zone)

    kernel = np.ones((7, 7), np.uint8)
    mask = cv2.dilate(mask, kernel, iterations=1)

    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    for c in contours:
        if cv2.contourArea(c) > SMOKE_MIN_AREA_PX:
            return True
    return False


def _confidence_from_area(area, frame_area):
    """
    Converts a fire blob's pixel area into a confidence score -
    bigger blob relative to frame size = higher confidence. Not a
    calibrated probability, just a usable signal for Data
    Aggregation. Scaling factor picked by trial and error against
    sample footage.
    """
    ratio = area / frame_area
    confidence = min(0.3 + ratio * 20, 0.97)
    return round(confidence, 2)


def _severity_from_confidence(confidence):
    if confidence >= SEVERITY_HIGH_CONF:
        return "HIGH"
    elif confidence >= SEVERITY_MEDIUM_CONF:
        return "MEDIUM"
    else:
        return "LOW"


def process_frame(frame_bgr, frame_id, timestamp, camera_id, zone_id):
    """
    Runs the color-threshold fire detector on a single already-loaded
    frame (BGR numpy array) and returns one detection entry.
    """
    frame_area = frame_bgr.shape[0] * frame_bgr.shape[1]
    fire_boxes = _detect_fire_blobs(frame_bgr)

    if not fire_boxes:
        return {
            "frame_id": frame_id,
            "timestamp": timestamp,
            "camera_id": camera_id,
            "zone_id": zone_id,
            "fire_detected": False,
            "smoke_detected": False,
            "confidence": NO_DETECTION_CONFIDENCE,
            "severity": "NONE",
        }

    # only room for one bounding_box per detection, so take the
    # largest fire-colored blob
    x, y, w, h, area = fire_boxes[0]
    confidence = _confidence_from_area(area, frame_area)
    smoke = _detect_smoke(frame_bgr)

    return {
        "frame_id": frame_id,
        "timestamp": timestamp,
        "camera_id": camera_id,
        "zone_id": zone_id,
        "fire_detected": True,
        "smoke_detected": smoke,
        "confidence": confidence,
        "severity": _severity_from_confidence(confidence),
        "bounding_box": {
            "x": int(x),
            "y": int(y),
            "width": int(w),
            "height": int(h),
        },
    }


def _iou(a, b):
    ax, ay, aw, ah = a
    bx, by, bw, bh = b
    ix = max(0, min(ax + aw, bx + bw) - max(ax, bx))
    iy = max(0, min(ay + ah, by + bh) - max(ay, by))
    inter = ix * iy
    union = aw * ah + bw * bh - inter
    return inter / union if union else 0.0


class _Track:
    """One candidate fire region followed across frames."""

    def __init__(self, box, area):
        self.box = box
        self.hits = deque([True], maxlen=TEMPORAL_M)
        self.areas = deque([area], maxlen=TEMPORAL_M)
        self.motion = deque(maxlen=TEMPORAL_M)
        self.matched_now = True
        self.misses = 0

    def update(self, box, area, motion):
        self.box = box
        self.hits.append(True)
        self.areas.append(area)
        self.motion.append(motion)
        self.matched_now = True
        self.misses = 0

    def miss(self):
        self.hits.append(False)
        self.matched_now = False
        self.misses += 1

    def hit_count(self):
        return sum(self.hits)

    def mean_motion(self):
        return float(np.mean(self.motion)) if self.motion else 0.0

    def area_cv(self):
        a = np.array(self.areas, dtype=float)
        return float(a.std() / a.mean()) if len(a) > 1 and a.mean() else 0.0

    def confirmed(self):
        if self.hit_count() < TEMPORAL_N:
            return False
        # static lookalikes (signs, scarves, banners) neither move nor
        # change size from frame to frame
        return self.mean_motion() >= MIN_MOTION_RATIO or self.area_cv() >= MIN_AREA_CV


class FireDetector:
    """
    Stateful per-camera fire detector. Feed frames in order with
    process(). Use one instance per camera/video; call reset() (or
    make a new one) when the video changes.

    Latency note: a region needs TEMPORAL_N sightings before it is
    reported, so the first few frames of a real fire are not flagged.
    """

    def __init__(self, scan_mask=None):
        self.scan_mask = scan_mask
        self.reset()

    def reset(self):
        self.tracks = []
        self.prev_gray = None
        self.prev_shape = None

    def _motion_ratio(self, gray, box):
        if self.prev_gray is None:
            return 0.0
        x, y, w, h = box
        cur = gray[y:y + h, x:x + w]
        prev = self.prev_gray[y:y + h, x:x + w]
        if cur.size == 0:
            return 0.0
        diff = cv2.absdiff(cur, prev)
        return float((diff > MOTION_PIXEL_DELTA).mean())

    def process(self, frame_bgr, frame_id, timestamp, camera_id, zone_id):
        if self.prev_shape != frame_bgr.shape:
            self.reset()
            self.prev_shape = frame_bgr.shape
            if self.scan_mask is not None and self.scan_mask.shape != frame_bgr.shape[:2]:
                self.scan_mask = cv2.resize(
                    self.scan_mask, (frame_bgr.shape[1], frame_bgr.shape[0]),
                    interpolation=cv2.INTER_NEAREST)

        frame_area = frame_bgr.shape[0] * frame_bgr.shape[1]
        gray = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2GRAY)
        blobs = _detect_fire_blobs(frame_bgr, self.scan_mask)

        # match blobs to existing tracks (greedy, best IoU first)
        for t in self.tracks:
            t.matched_now = False
        unmatched = list(blobs)
        pairs = []
        for t in self.tracks:
            for b in blobs:
                iou = _iou(t.box, b[:4])
                if iou >= MATCH_IOU:
                    pairs.append((iou, t, b))
        pairs.sort(key=lambda p: p[0], reverse=True)
        used_blobs = set()
        for iou, t, b in pairs:
            if t.matched_now or id(b) in used_blobs:
                continue
            t.update(b[:4], b[4], self._motion_ratio(gray, b[:4]))
            used_blobs.add(id(b))
        unmatched = [b for b in blobs if id(b) not in used_blobs]

        for t in self.tracks:
            if not t.matched_now:
                t.miss()
        for b in unmatched:
            self.tracks.append(_Track(b[:4], b[4]))
        # drop tracks that have been absent for a whole window
        self.tracks = [t for t in self.tracks if t.misses < TEMPORAL_M]
        self.prev_gray = gray

        confirmed = [t for t in self.tracks if t.matched_now and t.confirmed()]
        confirmed.sort(key=lambda t: t.box[2] * t.box[3], reverse=True)
        confirmed = confirmed[:MAX_REGIONS]

        base = {
            "frame_id": frame_id,
            "timestamp": timestamp,
            "camera_id": camera_id,
            "zone_id": zone_id,
        }
        if not confirmed:
            return {**base, "fire_detected": False, "smoke_detected": False,
                    "confidence": NO_DETECTION_CONFIDENCE, "severity": "NONE",
                    "regions": []}

        regions = []
        for t in confirmed:
            x, y, w, h = t.box
            regions.append({
                "x": int(x), "y": int(y), "width": int(w), "height": int(h),
                "confidence": self._confidence(t, frame_area),
            })
        top = max(regions, key=lambda r: r["confidence"])
        smoke = _detect_smoke(frame_bgr, self.scan_mask,
                              [t.box for t in confirmed])
        return {
            **base,
            "fire_detected": True,
            "smoke_detected": smoke,
            "confidence": top["confidence"],
            "severity": _severity_from_confidence(top["confidence"]),
            # largest region, kept so existing consumers keep working
            "bounding_box": {k: top[k] for k in ("x", "y", "width", "height")},
            "regions": regions,
        }

    @staticmethod
    def _confidence(track, frame_area):
        """
        Heuristic score mixing size, how consistently the region has
        been seen, and how much it moves/flickers. Still not a
        calibrated probability - tune against evaluate.py output.
        """
        x, y, w, h = track.box
        size = min((w * h) / frame_area * 20, 1.0)
        persistence = track.hit_count() / TEMPORAL_M
        flicker = min(max(track.mean_motion() / (MIN_MOTION_RATIO * 5),
                          track.area_cv() / (MIN_AREA_CV * 5)), 1.0)
        score = 0.15 + 0.3 * size + 0.3 * persistence + 0.25 * flicker
        return round(min(score, 0.97), 2)


def process_video(frame_metadata, camera_id, zone_id, mask_path=None, temporal=True):
    """
    Main entry point. Takes Video Processing output (already parsed
    into a dict) and returns the Fire Detection output dict, ready
    for Data Aggregation.

    mask_path: optional exclusion mask image (white = scan, black =
    ignore). temporal=False falls back to the old stateless check.
    """
    video_id = frame_metadata["video_id"]
    detections = []
    detector = None
    if temporal:
        scan_mask = None
        if mask_path:
            h, w = frame_metadata.get("frame_height"), frame_metadata.get("frame_width")
            if h and w:
                scan_mask = load_exclusion_mask(mask_path, (h, w))
        detector = FireDetector(scan_mask)

    for frame_info in frame_metadata["frames"]:
        frame_path = frame_info["frame_path"]

        if not os.path.exists(frame_path):
            print(f"[fire_detector_color] WARNING: frame not found on disk: {frame_path}, skipping")
            continue

        frame_bgr = cv2.imread(frame_path)
        if frame_bgr is None:
            print(f"[fire_detector_color] WARNING: couldn't read frame: {frame_path}, skipping")
            continue

        args = dict(frame_id=frame_info["frame_id"], timestamp=frame_info["timestamp"],
                    camera_id=camera_id, zone_id=zone_id)
        if detector is not None:
            detection = detector.process(frame_bgr, **args)
        else:
            detection = process_frame(frame_bgr, **args)
        detections.append(detection)

    return {
        "video_id": video_id,
        "detections": detections,
    }


def _build_sample_input(output_dir="output"):
    """
    Builds a small runnable demo: two synthetic frames (one plain,
    one with a bright orange patch) written to disk, plus the
    frame-metadata dict this service expects as input.
    """
    frames_dir = os.path.join(output_dir, "sample_frames")
    os.makedirs(frames_dir, exist_ok=True)

    frame1 = np.full((720, 1280, 3), 60, dtype=np.uint8)
    frame1_path = os.path.join(frames_dir, "frame_000001.jpg")
    cv2.imwrite(frame1_path, frame1)

    frame2 = frame1.copy()
    cv2.rectangle(frame2, (850, 320), (1030, 520), (0, 100, 255), -1)  # BGR orange
    frame2_path = os.path.join(frames_dir, "frame_000002.jpg")
    cv2.imwrite(frame2_path, frame2)

    return {
        "video_id": "DEMO_VID_001",
        "video_path": "demo_stadium_cam_02.mp4",
        "frame_width": 1280,
        "frame_height": 720,
        "frames": [
            {"frame_id": 1, "timestamp": 0.0, "frame_path": frame1_path},
            {"frame_id": 2, "timestamp": 1.0, "frame_path": frame2_path},
        ],
    }


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("No frame_metadata.json given - running built-in demo instead.")
        print("(Usage: python main.py <frame_metadata.json> [camera_id] [zone_id])")
        print()

        input_metadata = _build_sample_input()
        cam_id = "CAM_02"
        zone = "ZONE_B"
    else:
        with open(sys.argv[1]) as f:
            input_metadata = json.load(f)

        cam_id = sys.argv[2] if len(sys.argv) > 2 else "CAM_UNKNOWN"
        zone = sys.argv[3] if len(sys.argv) > 3 else "ZONE_UNKNOWN"

    output = process_video(input_metadata, camera_id=cam_id, zone_id=zone)
    print(json.dumps(output, indent=2))