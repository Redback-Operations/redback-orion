# Ball holdout: St Kilda vs North Melbourne (v1)

Protected evaluation set for the ball detector. **Never train on it, and never
train on any frame from this match.** T2's holdout was lost because it only
existed outside git, so the labels are kept here. The full export and clip go
on the team Drive in `afl_player_tracking/ball/holdout/` (not uploaded yet as of
8 Dec 2026).

## Source

| | |
|---|---|
| Broadcast | `data/videos/broadcast_stkilda_northmelbourne.mp4` (St Kilda vs North Melbourne, full broadcast) |
| Clip | 0:20 to 0:50 of the broadcast (30 s), 1920×1080, 25 fps, Q1 19:46 to 19:28 on the game clock |
| Labelled frames | 200 to 224 (wide shot from behind the goals, live play) and 450 to 474 (closer shot, ball held, then handballed) |
| Broadcast time of labelled frames | 0:28.00 to 0:28.96 and 0:38.00 to 0:38.96 |
| Labelled by | Ahmed Irfan, 8 Dec 2026, in Label Studio, one class `BALL`, following `docs/ball_labeling_guidelines.md` |

Recreate the clip and frames from `player_tracking/`:

```bash
ffmpeg -ss 20 -i data/videos/broadcast_stkilda_northmelbourne.mp4 -t 30 -c:v libx264 -crf 18 -an data/videos/ball_holdout_stknm.mp4
mkdir -p data/ball_holdout/images
ffmpeg -i data/videos/ball_holdout_stknm.mp4 -vf "select='between(n\,450\,474)+between(n\,200\,224)'" -fps_mode passthrough -frame_pts 1 -q:v 2 data/ball_holdout/images/ball_holdout_stknm_frame_%04d_.jpg
```

## Counts (from the export ZIP)

| | Frames |
|---|---|
| Labelled frames in the ZIP | 50 |
| Ball visible (one `BALL` box) | 47: all of 200 to 224, and 450 to 454, 458 to 474 |
| Empty label file | 3: 455, 456, 457 |
| Used for evaluation | 47 (frames 455 to 457 left out, see below) |

**Frames 455 to 457 are uncertain, not empty.** The ball is in shot but hidden
behind a player's legs: it is visible in 453 and 454 and reappears in 458. Under
guideline 6 (mostly hidden, position would be guessed) these are uncertain. The
labeller skipped about 5 or 6 frames as uncertain in Label Studio, but the export
contains all 50 frames and only these 3 have no box. It isn't recorded which
other frames were skipped or whether they were labelled later; check this if the
holdout is relabelled.

Because the remaining 47 frames all contain a ball, this holdout measures
**recall** (does the detector find the ball) but has **no true empty frames**, so
it cannot measure false positives on ball-free frames. Wrong boxes on ball frames
are still reported.

## Files

- `labels/ball_holdout_stknm_frame_NNNN_.txt`: the 50 YOLO label files from the
  export (class 0 = `BALL`, normalised `cx cy w h`), with Label Studio's random
  filename prefix removed.
- Not in git (`data/ball_holdout/`, and the team Drive once uploaded): the clip, the 50 images,
  `ball_holdout_stknm_v1.zip` (Label Studio "YOLO with Images" export, SHA-256
  `1606f28d23303d77794736a6dc852fecca49c49683c30d32d79c0f54a97f309c`) and
  `ball_holdout_stknm_v1_eval.zip` (the same without frames 455 to 457, SHA-256
  `c23591667ecdc5f79c9fa9c79ea36a8a37ee4d33c38f4c73b7a4dd7bf0a82070`).

Results on this holdout are in `docs/ball_detection_status.md`.
