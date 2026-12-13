"""
evaluate.py - precision/recall for the fire detector.

Compares the old stateless check (process_frame) with the temporal
FireDetector on labelled clips.

Usage:
  python evaluate.py --synthetic            # built-in generated clips
  python evaluate.py --clips path/to/clips  # your own labelled clips

Clip layout for --clips (one folder per clip, frames sorted by name):
  clips/fire/<clip_name>/*.jpg          real fire
  clips/no_fire/<clip_name>/*.jpg       nothing happening
  clips/lookalike/<clip_name>/*.jpg     scarves, signs, flares, floodlights...
"lookalike" clips count as negatives (no fire) but are reported
separately so you can see which kind of false positive remains.

A clip is "predicted fire" if fire_detected is true in at least
--min-frames frames (default 2).
"""

import argparse
import glob
import os
import sys

import cv2
import numpy as np

from main import FireDetector, process_frame

W, H = 640, 360


def _bg(rng):
    return np.clip(rng.normal(70, 6, (H, W, 3)), 0, 255).astype(np.uint8)


def _synthetic_clips(seed=0, n_frames=12):
    """Yields (label, name, [frames])."""
    rng = np.random.default_rng(seed)
    for i in range(4):  # flickering, moving fire
        frames = []
        cx, cy = int(rng.integers(150, 500)), int(rng.integers(150, 280))
        for _ in range(n_frames):
            f = _bg(rng)
            r = int(rng.integers(35, 60))
            jx, jy = int(rng.integers(-12, 13)), int(rng.integers(-12, 13))
            g = int(rng.integers(80, 200))  # orange..yellow
            cv2.ellipse(f, (cx + jx, cy + jy), (r, int(r * 1.4)), 0, 0, 360, (0, g, 255), -1)
            frames.append(f)
        yield "fire", f"fire_{i}", frames
    for i in range(3):  # static orange sign / club banner
        frames = []
        x, y = int(rng.integers(50, 400)), int(rng.integers(50, 200))
        for _ in range(n_frames):
            f = _bg(rng)
            cv2.rectangle(f, (x, y), (x + 140, y + 70), (0, 110, 255), -1)
            frames.append(f)
        yield "lookalike", f"static_sign_{i}", frames
    for i in range(2):  # static banner with tiny sensor-noise changes
        frames = []
        for _ in range(n_frames):
            f = _bg(rng)
            cv2.rectangle(f, (200, 100), (360, 190), (0, 140, 255), -1)
            f = np.clip(f.astype(int) + rng.integers(-3, 4, f.shape), 0, 255).astype(np.uint8)
            frames.append(f)
        yield "lookalike", f"noisy_banner_{i}", frames
    for i in range(3):  # empty scene
        yield "no_fire", f"empty_{i}", [_bg(rng) for _ in range(n_frames)]
    # one-frame orange flash (e.g. camera flash / glare)
    frames = [_bg(rng) for _ in range(n_frames)]
    cv2.circle(frames[5], (300, 150), 50, (0, 120, 255), -1)
    yield "lookalike", "single_frame_flash", frames


def _disk_clips(root):
    for label in ("fire", "no_fire", "lookalike"):
        for clip_dir in sorted(glob.glob(os.path.join(root, label, "*"))):
            paths = sorted(glob.glob(os.path.join(clip_dir, "*.jpg")) +
                           glob.glob(os.path.join(clip_dir, "*.png")))
            frames = [cv2.imread(p) for p in paths]
            frames = [f for f in frames if f is not None]
            if frames:
                yield label, os.path.basename(clip_dir), frames


def _predict(frames, mode):
    det = FireDetector() if mode == "temporal" else None
    flagged = 0
    for i, f in enumerate(frames):
        if det:
            d = det.process(f, i, float(i), "CAM", "ZONE")
        else:
            d = process_frame(f, i, float(i), "CAM", "ZONE")
        flagged += bool(d["fire_detected"])
    return flagged


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--synthetic", action="store_true")
    ap.add_argument("--clips")
    ap.add_argument("--min-frames", type=int, default=2)
    a = ap.parse_args()
    if a.synthetic == bool(a.clips):
        sys.exit("Pass exactly one of --synthetic or --clips <dir>")

    clips = list(_synthetic_clips() if a.synthetic else _disk_clips(a.clips))
    if not clips:
        sys.exit("No clips found.")

    print(f"{'clip':24}{'label':11}{'baseline':>10}{'temporal':>10}   (frames flagged)")
    stats = {m: dict(tp=0, fp=0, fn=0, tn=0, fp_lookalike=0) for m in ("baseline", "temporal")}
    for label, name, frames in clips:
        row = []
        for mode in ("baseline", "temporal"):
            n = _predict(frames, mode)
            row.append(n)
            pred, truth = n >= a.min_frames, label == "fire"
            s = stats[mode]
            if pred and truth: s["tp"] += 1
            elif pred and not truth:
                s["fp"] += 1
                s["fp_lookalike"] += label == "lookalike"
            elif truth: s["fn"] += 1
            else: s["tn"] += 1
        print(f"{name:24}{label:11}{row[0]:>10}{row[1]:>10}")

    print()
    for mode, s in stats.items():
        p = s["tp"] / (s["tp"] + s["fp"]) if s["tp"] + s["fp"] else float("nan")
        r = s["tp"] / (s["tp"] + s["fn"]) if s["tp"] + s["fn"] else float("nan")
        print(f"{mode:9} precision={p:.2f} recall={r:.2f}  "
              f"TP={s['tp']} FP={s['fp']} (lookalike {s['fp_lookalike']}) FN={s['fn']} TN={s['tn']}")


if __name__ == "__main__":
    main()
