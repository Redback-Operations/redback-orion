# Forward-50 Player Location Analysis

## Project Overview

This project analyses behind-goal Australian football footage and converts player detections into structured location and zone data. It uses YOLO to detect people, BoT-SORT to track them across frames and manually calibrated polygons to divide the Forward 50 into positional zones.

## How It Works

1. The user loads a football video.
2. The Forward-50 boundary and five zones are manually calibrated.
3. YOLO detects players in each video frame (player_ref_best.pt separates players from umpires).
4. BoT-SORT assigns tracking IDs.
5. The program calculates each person's location using the bottom-centre of their bounding box.
6. The location is checked against the Forward-50 and zone polygons.
7. The results are saved to video, CSV and JSON files.

The estimated ground location is calculated using:

```python
ground_x = (x1 + x2) / 2
ground_y = y2
```

The bottom-centre point is used because it provides an estimate of where the player's feet meet the ground.

## Positional Zones

The five Forward-50 zones are:

- `left_pocket`
- `left_half_forward`
- `central_corridor`
- `right_half_forward`
- `right_pocket`

The program can also return:

- `outside` - the player is outside the calibrated Forward 50.
- `unassigned` - the player is inside the Forward 50 but does not fall within a calibrated zone.

Zone assignment occurs for every processed frame, so a player's zone can change as they move.

## Main Files

- `forward50_tracker.py` - runs detection, tracking and zone assignment.
- `calibrate_zones.py` - allows the user to define the Forward-50 and zone boundaries.
- `geometry.py` - contains the location and polygon calculations.
- `validate_outputs.py` - validates the generated CSV data.
- `config.example.json` - contains the model, processing and zone settings.
- `tests/test_geometry.py` - contains the automated geometry tests.
- `zone_summary.py` - collapses the per-frame zones into one summary row per tracking ID.
- `tests/test_zone_summary.py` - contains the automated zone summary tests.

## Installation

Forward-50 uses the same environment as the player_tracking pipeline. For installation, follow the steps from the player_tracking README:
```bash
cd player_tracking/player_service
uv venv .venv --python 3.11
source .venv/bin/activate          # Windows: .venv\Scripts\activate
uv pip install -r requirements.txt
cd ..
```
Run all the commands below from the player_tracking folder.

Then, copy the example config:
```bash
cp experiments/forward50_analysis/config.example.json experiments/forward50_analysis/config.json
```

If you created `config.json` before this change, set `"model"` to `models/player_ref_best.pt` in it, otherwise the old model is still used.

The first tracking run may download the selected pretrained YOLO model.

The default model, models/player_ref_best.pt, is not stored in the repo. Download it from
player_tracking/ with `python training/download_models.py player_ref_best.pt` (see
docs/setup.md).

## Calibrating a Video

The camera view must be calibrated before analysis:

```bash
python experiments/forward50_analysis/calibrate_zones.py \
  --video data/videos/f50_clip_2.mp4 \
  --config experiments/forward50_analysis/config.json \
  --time 6
```
Time is set to 6 seconds as the calibration is used on a snapshot in the middle of a 10 second clip. Change time as needed. 

The calibration tool asks the user to outline:

1. The full Forward-50 boundary
2. Left pocket
3. Left half-forward
4. Central corridor
5. Right half-forward
6. Right pocket

Click at least three points around each boundary and press **Enter** to save it. Press **U** to undo the previous point or **Escape** to cancel. Different camera views should use separate configuration files.

## Running the Program

```bash
python experiments/forward50_analysis/forward50_tracker.py \
  --video data/videos/f50_clip_2.mp4 \
  --config experiments/forward50_analysis/config.json \
  --output outputs/f50_clip_2
```

## Outputs

The program produces:

- `annotated_forward50.mp4` - shows tracking IDs, ground points and zone labels.
- `player_positions.csv` - contains each detection's frame, ID, confidence, bounding box, ground location and zone.
- `zone_occupancy.csv` - contains the number of detected players in each zone per frame.
- `run_summary.json` - contains processing information, results and limitations.
- `zone_summary.csv` - one row per tracking ID: frames seen, `top_zone` (the label with the most frames, which can be `outside` or `unassigned`; ties go to the earlier label in the zone list) and the share of frames in each zone. A row is one track, not one player, so a player who gets new IDs after being hidden appears several times. Short tracks give a weak answer, so check `frames_seen`.

## Testing and Validation

Run the automated tests using:

```bash
python -m pytest experiments/forward50_analysis/tests
```

Validate the output data using:

```bash
python experiments/forward50_analysis/validate_outputs.py --output outputs/f50_clip_2
```

The outputs should also be visually checked to confirm that the calculated ground points appear near the players' feet and that the displayed zone labels match the CSV records. The pipeline has been tested on a 10 second clip. 

## Sprint 3 run: clip 2

Clip: Brisbane vs Port Adelaide, Q4 10:59 on the game clock, cut from
broadcast_brisbane_portadelaide.mp4 at 1:55:22-1:55:35 (13 s). Analysed from 2 s to 10 s,
where the camera is steady (it pans before and after).

Results (run_summary.json): 200 frames, 2,126 detections, 1,793 inside the forward 50,
1,785 assigned a zone (99.55%). Detections by zone: left_half_forward 616,
right_half_forward 694, central_corridor 472, left_pocket 3, right_pocket 0,
unassigned 8, outside 333. 60 unique tracking IDs, about 35 frames each on average.

How the zones were drawn:
Zone naming: zones are named from the attacking team's view. The camera is behind the
goals looking up the field and the attackers face the camera, so the image is mirrored:
left_pocket and left_half_forward appear on the right of the screen, and right_pocket and
right_half_forward on the left. When calibrating, the tool prompts for left_pocket first,
but that zone is drawn on the right side of the screen.

- Forward 50: goal line (bottom edge drawn under the scoreboard bar) to the 50 m arc.
- Central corridor follows the goal square's side lines, not the posts.
- Pocket/half-forward boundary about 60% of the way up from the goal line to the arc.

Observations: umpires are counted as players; the pockets are nearly empty because play
was up the field; a few players are missed; labels overlap when players are close.
The 99.55% reflects that the zones tile the forward 50 with no gaps, not accuracy.

Limits: the camera is steady only in this window, the full forward-50 is not in frame, the sides near the boundary are cropped, and many short tracking IDs mean per-track zones are weak.

Source video can be found in the team Drive folder "afl_player_tracking".

```bash
ffmpeg -ss 1:55:22 -i data/videos/broadcast_brisbane_portadelaide.mp4 -t 13 -c:v libx264 -crf 18 -preset veryfast -an data/videos/f50_clip_2.mp4
```


## Umpire Exclusion

Umpires are excluded by using our own model, models/player_ref_best.pt, which separates
PLAYER (class 0) from REF (class 1). With "person_class_id": 0 in config.json, only
players are tracked. The earlier idea of checking jumper colours is not needed.

### Model comparison

Compared yolo11n.pt (general person model) with player_ref_best.pt on 10 hand-counted
frames from clip 2, counting people inside the forward 50 outline. 

| Model | Umpires counted as players | Players missed | Players correctly counted |
|---|---|---|---|
| yolo11n.pt | 13 of 20 (65%) | 21 of 100 (21%) | 79 of 100 |
| player_ref_best.pt | 0 of 20 (0%) | 8 of 100 (8%) | 92 of 100 |

Conclusion: player_ref_best.pt removes umpires from the player count and misses fewer
players, so it is now the default model in config.example.json.

Limits: 10 frames from one 8 s clip (frames 0.8 s apart, so not independent); hand counts
near the outline are a judgement call; frames 1-3 have the outline up to about 20 px off
because the camera drifts slightly; check whether the model was trained on this match.

Some frames contained a gap between the real 50-metre line and the calibrated line. Only players inside the calibrated line were measured for model selection. 

## Current Limitations

- Locations are image-based estimates rather than exact GPS coordinates.
- Different camera positions currently require separate manual calibrations.
- Camera movement can make fixed zone polygons inaccurate.
- Players can receive new tracking IDs after occlusion or leaving the frame.
- Umpires are filtered out by the default model (`player_ref_best.pt`), but other people, such as trainers or crowd members, may still be detected as players.
- Labels can overlap when several players are close together.
- Some frames contain a gap between the real 50-metre line and the calibrated zone, meaning some players that are inside the forward-50 are not correctly identified.

## Future Improvements

- Reduce tracking-ID switches.
- Improve handling of camera movement.
- Add team and jersey-number information where reliable.
- Add `job_id` and `video_id` fields for backend integration.
- Connect the pipeline to the Project Orion upload workflow.
