# Player Tracking Baseline Metrics

## 1. Overview

This baseline evaluates the existing player detection and tracking pipeline using two AFL broadcast clips from different matches. The purpose is to understand the current tracking performance, identify weaknesses and establish measurements for comparison with future improvements.

Two clips of approximately 60 seconds each were selected.

## 2. Test Environment

| Component | Specification |
|---|---|
| Device | MacBook Air |
| Processor | Apple M4 |
| CPU cores | 10 (4 performance, 6 efficiency) |
| RAM | 16 GB |
| Operating system | macOS 26.6.2 |
| Python | 3.11.9 |
| Video frame rate | 25 FPS |
| Detection confidence | 0.3 |
| Tracker | ByteTrack |
| Model | player_ref_best.pt |

## 3. Baseline Videos

| Match | Clip | Duration | Resolution |
|---|---|---|---|
| Essendon vs Hawthorn | baseline_essendon_hawthorn.mp4 | 60 seconds | 1920×1080 |
| St Kilda vs North Melbourne | baseline_stkilda_northmelbourne.mp4 | 60 seconds | 1920×1080 |

Both clips were extracted from their original full-match broadcast videos using FFmpeg.

**Clip extraction details:**
- Start time: 00:10:00 (600 seconds) into each broadcast.
- Duration: 60 seconds per clip.
- Resolution: 1920×1080.
- Frame rate: 25 FPS.
- Clip storage location: `player_tracking/baseline/videos/`
- Original broadcast videos were stored locally and were not committed to the Git repository.
- The extracted clips and generated outputs are Git-ignored and are not included in the repository.

The clips can be recreated from the original broadcast videos using FFmpeg with the same start time and duration.

## 4. Tracking Configuration

Both clips were processed using the same model, confidence threshold and ByteTrack configuration.

Command used:

```bash
python player_tracking/analysis_pipeline/detect_and_track.py player_tracking/baseline/videos/baseline_essendon_hawthorn.mp4 --tracker player_tracking/analysis_pipeline/configs/afl_broadcast_bytetrack.yaml --conf 0.3

python player_tracking/analysis_pipeline/detect_and_track.py player_tracking/baseline/videos/baseline_stkilda_northmelbourne.mp4 --tracker player_tracking/analysis_pipeline/configs/afl_broadcast_bytetrack.yaml --conf 0.3
```

Both videos processed successfully, with 1,499 frames processed per clip.

### Evaluation

The generated tracking CSV files were analysed using `analyze_tracking.py` at 25 FPS.

**Essendon vs Hawthorn:**
```bash
python player_tracking/evaluation/analyze_tracking.py player_tracking/outputs/baseline_essendon_hawthorn_player_ref_best.csv --fps 25 --output-prefix player_tracking/outputs/baseline_essendon_hawthorn
```

**St Kilda vs North Melbourne:**
```bash
python player_tracking/evaluation/analyze_tracking.py player_tracking/outputs/baseline_stkilda_northmelbourne_player_ref_best.csv --fps 25 --output-prefix player_tracking/outputs/baseline_stkilda_northmelbourne
```

## 5. Automated Evaluation Results

| Metric | Essendon vs Hawthorn | St Kilda vs North Melbourne |
|---|---:|---:|
| Detections | 5,805 | 15,283 |
| Unique track IDs | 155 | 184 |
| Class-track segments | 155 | 184 |
| Tracks per minute | 155.10 | 184.12 |
| Short-lived tracks | 67 (43.2%) | 47 (25.5%) |
| Mean frame confidence | 0.514 | 0.523 |
| Processing runtime (seconds) | 87.75 | 87.36 |
| Low-confidence detections (<0.25) | 0 (0.00%) | 0 (0.00%) |
| Sudden count-change events | 6 | 9 |
| Suspected re-associations | 0 | 0 |

These metrics provide an indication of tracking quality, but they are not ground-truth measurements of identity switches. The suspected re-associations metric only identifies potential re-associations where a track ID is associated with a different detection class. A value of zero does not mean that no player ID switches occurred, as identity switches between players of the same class are not detected by this metric. Visual inspection is therefore necessary to identify these cases.

## 6. Visual Inspection and Observations

### Essendon vs Hawthorn

- Most of the main players were detected and had tracking boxes.
- Some background players were not highlighted consistently.
- Player number 15 was assigned tracking ID 763 from approximately 30 to 40 seconds.
- The same player was then assigned ID 853 for the remainder of the clip.
- This suggests an ID switch where the tracker lost the original identity and created a new track.

### St Kilda vs North Melbourne

- An identity switch was observed when Player 7 (ID 8) and Player 3 (ID 9) crossed paths. After crossing, Player 3 was assigned ID 8, while Player 7 was assigned ID 20, previously associated with another player.
- Tracking boxes occasionally disappeared when players overlapped.
- Some players were not consistently highlighted with detection boxes.
- Tracking appeared less reliable during crowded gameplay and player interactions.
- This example shows that player identity can be lost or reassigned during close interactions, even when the tracker does not assign the same ID to multiple detections simultaneously.

## 7. Main Issues Identified

1. **ID switches:** The same player can receive a different tracking ID during a clip.
2. **Player overlap:** Tracking boxes can disappear when players overlap.
3. **Missed detections:** Some players, particularly those in the background, are not detected consistently.
4. **Identity reassignment:** Player identities can be reassigned to different tracking IDs after close interactions.
5. **Tracking fragmentation:** A high proportion of short-lived tracks was observed, particularly in the Essendon vs Hawthorn clip.

## 8. Conclusion

The baseline testing shows that the current pipeline can successfully detect and track many players across AFL broadcast footage. Both clips processed successfully using the existing model and ByteTrack configuration.

However, visual inspection identified issues with ID consistency, overlapping players and missed background detections. The Essendon vs Hawthorn clip also had a higher proportion of short-lived tracks.

These results provide a starting point for future improvements. The same clips and evaluation settings can be reused to compare tracking performance after changes to the model, tracker or configuration.

## 9. Generated Outputs

The following files were generated during testing:

- `player_tracking/outputs/baseline_essendon_hawthorn_player_ref_best.mp4`
- `player_tracking/outputs/baseline_essendon_hawthorn_player_ref_best.csv`
- `player_tracking/outputs/baseline_essendon_hawthorn.md`
- `player_tracking/outputs/baseline_essendon_hawthorn.json`
- `player_tracking/outputs/baseline_stkilda_northmelbourne_player_ref_best.mp4`
- `player_tracking/outputs/baseline_stkilda_northmelbourne_player_ref_best.csv`
- `player_tracking/outputs/baseline_stkilda_northmelbourne.md`
- `player_tracking/outputs/baseline_stkilda_northmelbourne.json`