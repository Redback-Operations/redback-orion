"""Ball in view %: share of a video's frames where the detector finds a ball.

Writes one CSV row per frame (the best ball box, if any) and prints a JSON
summary per video. The per-frame CSV is also the ball input for possession
work (Part 2 of the ball task).

    python experiments/ball_tracking/ball_in_view.py data/videos/test_clip_20s.mp4 \
        --model yolo11m.pt --ball-class 32 --output-dir outputs/ball_in_view
"""

import argparse
import csv
import json
import time
from pathlib import Path

import cv2

THRESHOLDS = (0.05, 0.25, 0.5)


def summarise(confidences, thresholds=THRESHOLDS):
    """confidences: best ball confidence per frame (0 when no box)."""
    n = len(confidences)
    return {
        "frames": n,
        "ball_in_view_pct": {
            str(t): round(100 * sum(c >= t for c in confidences) / n, 1) if n else 0.0
            for t in thresholds
        },
    }


def run(video, model, ball_class, imgsz, conf, device, out_dir):
    out_dir.mkdir(parents=True, exist_ok=True)
    cap = cv2.VideoCapture(str(video))
    fps = cap.get(cv2.CAP_PROP_FPS)
    best_confs, started = [], time.perf_counter()
    with open(out_dir / f"{video.stem}_ball.csv", "w", newline="") as f:
        w = csv.writer(f)
        w.writerow(["frame", "timestamp", "boxes", "confidence", "cx", "cy", "w", "h"])
        frame = 0
        while True:
            ok, img = cap.read()
            if not ok:
                break
            boxes = model.predict(img, imgsz=imgsz, conf=conf, classes=[ball_class],
                                  device=device, verbose=False)[0].boxes
            if len(boxes):
                i = int(boxes.conf.argmax())
                cx, cy, bw, bh = (round(v, 1) for v in boxes.xywh[i].tolist())
                c = round(float(boxes.conf[i]), 4)
                w.writerow([frame, round(frame / fps, 3), len(boxes), c, cx, cy, bw, bh])
            else:
                c = 0.0
                w.writerow([frame, round(frame / fps, 3), 0, "", "", "", "", ""])
            best_confs.append(c)
            frame += 1
    cap.release()
    summary = summarise(best_confs)
    summary.update(video=video.name, seconds=round(time.perf_counter() - started, 1))
    return summary


def main():
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("videos", nargs="+", type=Path)
    p.add_argument("--model", default="yolo11m.pt")
    p.add_argument("--ball-class", type=int, default=32, help="32 = sports ball in COCO models")
    p.add_argument("--imgsz", type=int, default=1280)
    p.add_argument("--conf", type=float, default=0.05)
    p.add_argument("--device", default=None, help="e.g. mps, cpu, 0")
    p.add_argument("--output-dir", type=Path, default=Path("outputs/ball_in_view"))
    a = p.parse_args()

    from ultralytics import YOLO
    model = YOLO(a.model)
    results = [run(v, model, a.ball_class, a.imgsz, a.conf, a.device, a.output_dir)
               for v in a.videos]
    (a.output_dir / "summary.json").write_text(json.dumps(results, indent=2))
    print(json.dumps(results, indent=2))


if __name__ == "__main__":
    main()
