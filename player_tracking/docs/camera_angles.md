# Broadcast Camera Angle Tracking Evaluation

## Purpose

This evaluation tests the player-tracking model on different AFL broadcast camera angles. The objective is to identify which shot types can be tracked reliably, which cause tracking problems, and what improvements may be needed.

All clips were processed using:

- Model: `player_ref_best.pt` (default model)
- Confidence threshold: `0.3`
- Tracker: `analysis_pipeline/configs/afl_broadcast_bytetrack.yaml`
- Frame rate: 25 FPS
- Resolution: 1920 x 1080

## Test clips and results

| Shot type | Source and start time | Duration | Tracks/min | Short-lived tracks | Camera motion (mean / p95 / max px/frame) | Rating |
|---|---|---:|---:|---:|---:|---|
| Wide main camera | Essendon vs Hawthorn, 00:20 | 10 sec | 259.04 | 11 (25.6%) | 15.166 / 31.021 / 36.514 | Good |
| Wide main camera | St Kilda vs North Melbourne, 00:12 | 12 sec | 215.72 | 12 (27.9%) | 0.903 / 4.121 / 9.125 | Good |
| Close-up | Essendon vs Hawthorn, 00:34 | 15 sec | 12.03 | 1 (33.3%) | 11.493 / 30.047 / 104.960 | Usable |
| Behind goals | Essendon vs Hawthorn, 02:54 | 14 sec | 292.26 | 17 (25.0%) | 3.412 / 8.893 / 10.803 | Good |
| Replay / slow motion | St Kilda vs North Melbourne, 01:25 | 15 sec | 124.29 | 17 (58.6%) | 49.873 / 115.475 / 3416.717* | Good |
| Camera cut | Essendon vs Hawthorn, 00:30 | 15 sec | 96.26 | 15 (62.5%) | 12.521 / 30.708 / 105.045 | Usable |
| Crowd | Essendon vs Hawthorn, 1:54:55 | 10 sec | 24.10 | 2 (50.0%) | 2.864 / 8.273 / 28.845 | Unusable |

\* Replay motion maximum is unreliable: the extreme estimate occurred during transitions with only 2–3 optical-flow inliers. The replay also contained substantial camera movement.

Tracks per minute is a fragmentation proxy, not a count of unique real-world players. Short-lived tracks are also a fragmentation indicator, not a direct ID-switch count.

## Visual inspection findings

### 1. Wide main camera — Essendon vs Hawthorn

- Most players were detected consistently.
- Approximately 3–4 players were missed.
- Umpires were correctly labelled `REF`.
- Bounding boxes were generally stable.
- Track ID 6 flickered a couple of times, possibly due to brief player overlap.
- Overall, the wide angle was tracked well.

### 2. Wide main camera — St Kilda vs North Melbourne

- Almost all players were detected and highlighted.
- Two players disappeared when they made close contact during a tackle.
- Both players had been detected before the tackle.
- The main weakness was player occlusion during physical contact.
- Overall, this was the strongest visual result.

### 3. Close-up — Essendon vs Hawthorn

- Both main players were detected consistently.
- A background person was incorrectly detected as a player for a few seconds when one of the main players approached them.
- Background-person false positives are the main weakness.

### 4. Behind goals — Essendon vs Hawthorn

- Almost all players were detected consistently.
- A few player detections flickered on and off occasionally.
- A bystander was incorrectly detected for approximately 1–2 seconds at the beginning.
- Four umpires were detected and labelled `REF`, although their detections flickered several times.
- Overall, the angle was tracked well.

### 5. Replay / slow motion — St Kilda vs North Melbourne

- Most players were detected throughout the replay.
- Some players were missed when they made close contact during tackles.
- Player overlap and occlusion were the main weaknesses.

### 6. Camera cut — Essendon vs Hawthorn

- A background person was incorrectly detected as a player at one point.
- Part of this clip overlaps with the close-up footage, so the same issue should not be treated as independent evidence.
- Background-person false positives remain a weakness.

### 7. Crowd — Essendon vs Hawthorn

- The clip begins with approximately 2 seconds of an AFL player, followed by approximately 8 seconds of crowd footage.
- During the crowd section, the normal tracker incorrectly detected multiple crowd members as players.
- Bounding boxes flickered between different people and tracking IDs.
- The crowd section was unsuitable for reliable player tracking.

## Grass-filter experiment

The crowd clip was processed again using `--grass-filter`, with the same confidence threshold and tracker configuration.

| Metric | Normal tracking | Grass-filtered |
|---|---:|---:|
| CSV detections | 80 | 1 |
| Unique track IDs | 4 | 1 |
| Short-lived tracks | 2 (50.0%) | 1 (100.0%) |
| Mean confidence | 0.511 | 0.455 |

Visual inspection showed that:

- The genuine AFL player was almost entirely missed by the grass-filtered run.
- The player was detected only briefly just before the camera switched to the crowd.
- The bounding box still flickered onto crowd members approximately four times.
- Almost all detections were removed, but some false positives remained.

**Conclusion:** The default grass filter (`--grass-min 0.3`) was too aggressive for this clip. It removed genuine player detections as well as most crowd false positives. It is not recommended as a general solution or as a filter to enable across all broadcast footage.

## Comparison with baseline

The existing 60-second baseline results were:

| Baseline match | Tracks/min | Short-lived tracks | Mean confidence | Sudden count changes |
|---|---:|---:|---:|---:|
| Essendon vs Hawthorn | 155.10 | 43.2% | 0.514 | 6 |
| St Kilda vs North Melbourne | 184.12 | 25.5% | 0.523 | 9 |

The two wide-angle tests had lower short-lived-track percentages and higher mean confidence than the Essendon baseline. The St Kilda wide-angle test had a slightly higher short-lived-track percentage than its baseline, but also higher mean confidence.

These comparisons should be treated cautiously because the camera-angle clips are much shorter than the 60-second baseline clips and contain different action and shot compositions. Tracks per minute is not directly comparable as a measure of player count because the shot content differs.

## Recommendations

### Shots to use

- Wide main-camera footage is the most reliable input for player tracking.
- Behind-goal footage is also suitable, although occasional player and umpire detection flickering should be expected.
- Replays can be used, but players overlapping during tackles may be missed.

### Shots to flag or skip

- Crowd-only shots should be flagged or skipped because crowd members generate false player detections and unstable IDs.
- Close-ups should be treated cautiously when background people are visible.
- Camera cuts should be flagged for review, particularly when the new view contains background people or a substantially different scene.

### Grass filter

Do not enable `--grass-filter` universally based on this experiment. On the crowd clip it removed nearly all detections, including the genuine player, without completely eliminating false positives.

### Most useful additional training data

The most useful additional training examples would include:

1. Players tackling, colliding and overlapping, including examples where one player partly or completely occludes another.
2. Close-up footage containing spectators, coaches and other background people.
3. Behind-goal footage with field umpires and goal umpires.
4. Crowd shots, to help distinguish spectators from AFL players.
5. Replay footage, slow motion and different camera angles.
6. Frames immediately before and after broadcast camera cuts.

Training data should include difficult negative examples, especially spectators and background people that resemble players.

## Overall conclusion

The model performs best on wide main-camera footage and also gives good results from behind-goal and replay footage. The most consistent weakness across the tests is missing players during close contact and tackles. Background people and crowd members can also be incorrectly detected as players.

The crowd test demonstrates that the default grass filter is not a reliable general fix. Broadcast shot-type detection or filtering, combined with more diverse training data, would be more promising improvements.
