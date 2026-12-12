# Ball holdout: St Kilda vs North Melbourne (v1 and v2)

Protected evaluation set for the ball detector. **Never train on it, and never
train on any frame from this match.** T2's holdout was lost because it only
existed outside git, so the labels are kept here. The full export and clip go
on the team Drive in `afl_player_tracking/ball/holdout/` (not uploaded yet as of
9 Dec 2026).

v1 (50 frames, 8 Dec) and v2 (75 frames, 9 Dec) come from the same 30 s clip and
don't share any frames. Evaluate on both together (`v1v2_eval`, 119 frames).

## Source

| | |
|---|---|
| Broadcast | `data/videos/broadcast_stkilda_northmelbourne.mp4` (St Kilda vs North Melbourne, full broadcast) |
| Clip | 0:20 to 0:50 of the broadcast (30 s), 1920×1080, 25 fps, Q1 19:46 to 19:28 on the game clock |
| v1 frames | 200 to 224 (wide shot from behind the goals, live play) and 450 to 474 (closer shot, ball held, then handballed) |
| v2 frames | 100 to 124 (a kick: close shot as the ball leaves the boot, then a wide shot with the ball high in the air against the crowd), 325 to 349 (wide shot behind the goals: ball small near the boundary, then kicked up against the crowd), 550 to 574 (wide shot, a player holding the ball among a group) |
| Broadcast time of labelled frames | v1: 0:28.00 to 0:28.96 and 0:38.00 to 0:38.96. v2: 0:24.00 to 0:24.96, 0:33.00 to 0:33.96 and 0:42.00 to 0:42.96 |
| Labelled by | Ahmed Irfan, v1 on 8 Dec 2026 and v2 on 9 Dec 2026, in Label Studio, one class `BALL`, following `docs/ball_labeling_guidelines.md` |

Recreate the clip and frames from `player_tracking/`:

```bash
ffmpeg -ss 20 -i data/videos/broadcast_stkilda_northmelbourne.mp4 -t 30 -c:v libx264 -crf 18 -an data/videos/ball_holdout_stknm.mp4
mkdir -p data/ball_holdout/images
ffmpeg -i data/videos/ball_holdout_stknm.mp4 -vf "select='between(n\,450\,474)+between(n\,200\,224)'" -fps_mode passthrough -frame_pts 1 -q:v 2 data/ball_holdout/images/ball_holdout_stknm_frame_%04d_.jpg
mkdir -p data/ball_holdout_v2/images
ffmpeg -i data/videos/ball_holdout_stknm.mp4 -vf "select='between(n\,100\,124)+between(n\,325\,349)+between(n\,550\,574)'" -fps_mode passthrough -frame_pts 1 -q:v 2 data/ball_holdout_v2/images/ball_holdout_stknm_frame_%04d_.jpg
```

## v1 counts (from the export ZIP)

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
- v2 label files use the same naming (frames 100 to 124, 325 to 349, 550 to 574).
- Not in git (`data/ball_holdout/`, `data/ball_holdout_v2/`, and the team Drive once uploaded): the clip, the images,
  `ball_holdout_stknm_v1.zip` (Label Studio "YOLO with Images" export, SHA-256
  `1606f28d23303d77794736a6dc852fecca49c49683c30d32d79c0f54a97f309c`) and
  `ball_holdout_stknm_v1_eval.zip` (the same without frames 455 to 457, SHA-256
  `c23591667ecdc5f79c9fa9c79ea36a8a37ee4d33c38f4c73b7a4dd7bf0a82070`),
  `ball_holdout_stknm_v2.zip` (SHA-256
  `3205b1176b4ec9e226bc5a6359f522a73091ea4d8b01e1f81b535ad78fedd4d0`),
  `ball_holdout_stknm_v2_eval.zip` (without 329, 334, 335, SHA-256
  `07827be8186efd21647c54e933126ce4c6bd7d9b11da4f4f727d763f7265f7d0`) and
  `ball_holdout_stknm_v1v2_eval.zip` (both eval sets together, SHA-256
  `a235cd2146ef50ebdf35f2a95d4ba6c93d8ae36f25e96d0859c550e09d666f43`).

## v2 counts (from the export ZIP)

| | Frames |
|---|---|
| Labelled frames in the ZIP | 75 |
| Ball visible (one `BALL` box) | 70 |
| Empty label file | 5: 109, 110, 329, 334, 335 |
| Truly empty (no ball in shot) | 2: 109 and 110. The ball has just been kicked out of the top of the shot |
| Uncertain, left out | 3: 329, 334 and 335. The ball is held and hidden behind players near the boundary; it is visible in 328, 330, 333 and 336 |
| Used for evaluation | 72 (70 ball, 2 empty) |

The labeller noted frames 90, 91, 115 and 116 as left out because the ball wasn't
visible. 90 and 91 aren't in v2, and 115 and 116 have a `BALL` box in the export
(the ball high in the air against the crowd), so they are kept as labelled. Check
this if the holdout is relabelled.

**Only 2 empty frames**, so false positives on ball-free frames are still barely
measured. A v3 with ball-free shots (crowd, bench, replays, close-ups) is needed.

## Combined evaluation set

`ball_holdout_stknm_v1v2_eval.zip`: v1 eval (47) plus v2 eval (72) = 119 frames,
117 with a ball and 2 empty. 6 uncertain frames are left out (455 to 457, 329,
334, 335), so pass `--expected-total-frames 125`.

Results on this holdout are in `docs/ball_detection_status.md`.
