# Ball Detection Pilot — Current Status

## T3 rebuild: new baseline (8 Dec 2026)

### Why the numbers start again

T2's best detector (V4), its datasets, the Label Studio exports and the St
Kilda–North Melbourne holdout labels were not in git, on the `models-v1`
release or on the team Drive (checked 3 Dec 2026), and the author can't be
contacted. T2's V4 figures further down can't be reproduced, so T3 rebuilt the
holdout and measured the detectors we do have. Everything below is on the new
holdout only; don't compare it directly with the T2 figures.

### Holdout

`evaluation/ball_holdout/README.md`: St Kilda vs North Melbourne, broadcast
0:20 to 0:50, frames 200–224 (wide shot behind the goals, live play) and
450–474 (closer shot, ball held then handballed). 50 frames labelled, 47 with a
ball. Frames 455–457 have the ball hidden behind a player and are excluded as
uncertain. **All 47 scored frames contain a ball, so this measures recall
only: there are no empty frames to measure false positives on.**

### Detectors compared

| Option | Model | Ball class |
|---|---|---|
| Pretrained COCO | `yolo11x.pt` (Ultralytics, downloaded on first use) | 32 `sports ball` |
| Archived football model | `archive/player_tracking_legacy/early_afl_work/football_detect/Models/yolov8/weights/best.pt` (YOLOv8, single class) | 0 `football` |
| Seven teams + ball + posts | `models/all_classes_best.pt` (`models-v1`) | 7 `BALL` |

Each was run on the whole frame (imgsz 1280) and with tiling (`--tile 640`:
overlapping 640 px tiles, 8 per 1920×1080 frame), confidence 0.05.

### Results (47 ball frames)

A hit is a predicted box with IoU ≥ 0.3 against the labelled ball (the script's
primary threshold). Results at IoU 0.1 and 0.5 are in the same summary files.

| Detector | Mode | Hits (IoU ≥ 0.3) | Recall | Recall at IoU 0.5 | Wide frames (200–224) | Closer frames (450–474) | Mean IoU of hits | Frames with a box but no hit | Run time, 47 frames* |
|---|---|---|---|---|---|---|---|---|---|
| **YOLO11x sports ball** | **whole frame** | **47** | **1.000** | **1.000** | **25/25** | **22/22** | **0.77** | **0** | **17 s** |
| YOLO11x sports ball | tiled | 46 | 0.979 | 0.979 | 25/25 | 21/22 | 0.76 | 1 | 54 s |
| Archived football | whole frame | 37 | 0.787 | 0.638 | 25/25 | 12/22 | 0.66 | 3 | 3 s |
| Archived football | tiled | 25 | 0.532 | 0.532 | 25/25 | 0/22 | 0.74 | 11 | 9 s |
| all_classes_best BALL | whole frame | 4 | 0.085 | 0.085 | 4/25 | 0/22 | 0.63 | 0 | 4 s |
| all_classes_best BALL | tiled | 1 | 0.021 | 0.021 | 1/25 | 0/22 | 0.61 | 0 | 13 s |

\* Wall time on an M4 Pro MacBook, including loading the model, so a rough
guide only.

Other observations:

- YOLO11x on the whole frame had a box of confidence ≥ 0.50 on every one of the
  47 frames, and an extra (wrong) box on 4 frames.
- Tiling didn't help any model here and adds extra boxes: the tiled YOLO11x
  run put more than one box on 37 of 47 frames. It may still help on wider,
  more distant shots than these.
- The archived football model and `all_classes_best.pt` both lose the ball on
  the closer frames, where it is large and partly covered by hands and bodies.
- `all_classes_best.pt`'s BALL class is effectively unusable on its own (4 of
  47), which fits T2's finding that its BALL class needed a dedicated detector.

### Baseline and limits

**Baseline: pretrained YOLO11x, `sports ball` class, whole frame.** No AFL
training was needed to find the ball on these frames, so Part 1 step 3
(training our own detector) is on hold until a harder test shows it is needed.

Limits before relying on this:

1. Only two short moments of one match (47 highly correlated frames), and the
   ball is fairly visible in both: the hardest frames were left out as
   uncertain. Expect lower recall on fast kicks, packs and distant play.
2. No empty frames, so false positives (shoes, socks, umpires, crowd objects,
   T2's main problem) aren't measured yet.
3. YOLO11x is large: about 0.35 s per frame here, so every frame of a full match
   (about 180,000 frames) would take many hours. Smaller YOLO11 sizes and
   detecting every few frames need testing before it can join the pipeline.

### Reproduce

From `player_tracking/` on branch `feature/player-ball-baseline` (PR #187):

```bash
GT=data/ball_holdout/ball_holdout_stknm_v1_eval.zip
ARCH=../archive/player_tracking_legacy/early_afl_work/football_detect/Models/yolov8/weights/best.pt
run() { python experiments/ball_tracking/evaluate_temporal_tracker.py --ground-truth $GT --expected-total-frames 50 --output-dir outputs/ball_eval/$1 "${@:2}"; }
run coco_full --model yolo11x.pt --ball-class 32
run coco_tile --model yolo11x.pt --ball-class 32 --tile 640
run archived_full --model $ARCH --ball-class 0
run archived_tile --model $ARCH --ball-class 0 --tile 640
run allclasses_full --model models/all_classes_best.pt --ball-class 7
run allclasses_tile --model models/all_classes_best.pt --ball-class 7 --tile 640
```

Each run writes `tracker_evaluation_summary.json` and a per-frame CSV.

### Next

1. Extend the holdout (v2) with empty frames and hard frames (kicks in the air,
   packs, distant balls, boundary spare balls) from a different moment of the
   same match, so false positives and hard cases are measured.
2. Test smaller YOLO11 sizes (n, s, m) on the same holdout for speed against
   recall.
3. Record ball-in-view % on `test_clip_20s` and the two baseline clips with the
   chosen detector (Part 1 step 5).
4. Back up the holdout export and clip to the team Drive.

---

## T2 pilot (history)

## Purpose

This work investigates a dedicated AFL ball detector before ball tracking and
trajectory generation are added to Project Orion. It remains an experimental
pilot and does not modify the active player-tracking service.

## Work completed

- Established a baseline showing that the original all-classes model produced
  no BALL detections on a fixed 20-second CAR–GCS clip.
- Audited the existing dataset and found only 29 BALL annotations.
- Defined consistent rules for visible, blurred, distant, held and partly
  occluded balls, as well as negative and uncertain examples.
- Built and evaluated several versioned ball-only datasets and models.
- Expanded Dataset V4 to 206 reviewed images: 187 training images and 19
  preserved validation images.
- Coordinated a beginner-friendly video scouting task with another team member,
  then reviewed and labelled the resulting candidate frames.
- Compared V3 and V4 on unchanged validation images and fixed video clips.
- Tested standard ByteTrack, BoT-SORT and a tuned ByteTrack configuration.
- Developed a ball-specific temporal tracker that bridges short detection gaps
  and rejects implausible track candidates.
- Reviewed and accepted a corrected 29-image yellow-ball batch contributed by
  Fortune after providing specific annotation feedback.
- Built Dataset V5 with 243 training images and the unchanged 19-image V4
  validation set, then completed a separate 30-epoch experiment.
- Compared V5 with V4 on the fixed validation set, the CAR–GCS development clip
  and the protected St Kilda–North Melbourne holdout.

## Current result

V4 improved fixed-set precision from 0.4766 to 0.5453 and mAP50 from 0.4972
to 0.5217. Visual review found that V4 followed the red ball more often and
gave cleaner high-confidence behaviour on the reviewed yellow-ball clip.

V5 increased the reviewed training set using 48 additional positive examples
and 8 additional negative examples. It detected a held ball that V4 missed,
but fixed-set precision fell to 0.4340 and mAP50 fell to 0.3660. On both fixed
video clips, V5 produced more low-confidence activity and visual review found
additional shoe and sock detections. V5 is therefore preserved as a useful
negative experiment and does not replace V4.

The detector is not finished. It can still lose the ball during fast or
occluded movement and can sometimes confuse shoes, clothing, referees or crowd
objects with the ball. The validation set is small, and the reviewed videos are
development or same-match tests rather than fully independent match evidence.

Standard trackers did not maintain one reliable ball identity. Lower tracking
thresholds admitted more false detections, while higher thresholds caused the
real ball track to break. The ball-specific temporal prototype rejected more
false tracks than the standard configurations, but its stricter filtering also
reduced real-ball coverage. Tracking therefore remains a separate experimental
phase based on the V4 detector.

## Documentation

- [`ball_detection_pilot.md`](ball_detection_pilot.md) — initial baseline and
  first labelling pilot.
- [`ball_labeling_guidelines.md`](ball_labeling_guidelines.md) — annotation and
  quality-review rules.
- [`ball_detection_v4_experiment.md`](ball_detection_v4_experiment.md) —
  Dataset V4 training and evaluation evidence.
- [`dataset_v5_experiment_report.md`](dataset_v5_experiment_report.md) —
  Dataset V5 construction, evaluation and the decision to retain V4.
- [`../experiments/ball_tracking/bytetrack_ball.yaml`](../experiments/ball_tracking/bytetrack_ball.yaml) — tuned
  experimental tracker configuration.

## Evidence storage

Full match videos, labelled datasets, Label Studio exports, model weights,
training runs and annotated evidence videos are intentionally excluded from
Git because they are large experimental artifacts. The experiment report
records dataset counts, settings, comparisons and important limitations.

## Next phase

1. Keep V4 as the detector baseline and preserve V5 as a documented negative
   experiment.
2. Continue the ball-specific temporal tracker using frozen V4 weights.
3. Measure real-ball coverage, predicted gap frames, false tracks and track
   continuity using the unchanged comparison clips.
4. Define how ball coordinates, confidence and trajectory output could be
   exposed without modifying the active service prematurely.
5. Present the detector and tracker evidence to the Player Tracking team before
   proposing integration.
