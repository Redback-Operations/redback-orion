# Player tracking output for the backend (`POST /analyse`)

Response format of `player_service`'s `POST /analyse`, plus a timing check. For Henry and the backend team, and for Luke and the frontend to review.

The five existing endpoints (`/tracking`, `/path_trajectory`, `/jersey_color`, `/tackle`, `/formation`) keep working until the backend switches over.

## Why one endpoint

Today `backend/app/routes/upload.py` (`process_video`) calls five player endpoints and stores their answers as `results.player`. That has three problems:

- The calls are synchronous, with 600 to 1000 s timeouts. A full match takes hours (see Timing), so it can't fit in one request.
- The same video is uploaded four times (`/tracking`, `/jersey_color`, `/formation`, `/path_trajectory`).
- The backend converts our tracking JSON to CSV itself before calling `/tackle`, so a change on our side can break the backend.

`POST /analyse` runs the whole pipeline (`analysis_pipeline/run_pipeline.py`) as one background job, tracking the video once. Its result uses **the same keys the backend stores as `results.player` today**, so the backend can store it as it is and `backend/API_CONTRACT.md` doesn't change for the frontend. The only additions are `workload` and `players`.

## Requests

```
POST /analyse
Content-Type: multipart/form-data
video: <file>          .mp4, .avi or .mov
```

Returns `202` straight away:

```json
{"job_id": "9f2c…e41a", "status": "processing"}
```

If this video was analysed before, `status` is that result's status (`done` or `partial`) and nothing re-runs. Tracks saved by `/tracking` are reused too (`player_service/tracks.py`, keyed by the file's SHA-256).

```
GET /analyse/{job_id}
```

| While | Body |
|---|---|
| running | `{"status": "processing", "video_id": "…", "progress": 50}` (`progress` is 0 to 100, counted in pipeline steps, not time) |
| finished | the result below, `status` `done` or `partial` |
| tracking failed | `{"status": "failed", "video_id": "…", "error": "…"}` |
| unknown id | `404 {"detail": "Unknown job_id"}` |

The status words are the ones the contract uses for backend jobs, with the same meaning the backend gives them today: `partial` means at least one player stage failed, just as one failed player call makes a backend job `partial` now.

## Result

Values are real output from the 5-minute timing clip (`workload_clip.mp4`, see Timing). Lists are cut to one item, and long ids and file names are shortened with `…`. `exported_tracks` wasn't recorded in that run, so it's left as `…` (a count of tracks). See "What the sample shows" before trusting the numbers.

```json
{
  "status": "done",
  "video_id": "9f2c…e41a",
  "processing_seconds": 617.7,

  "tracking": {
    "status": "success",
    "video_info": {"duration": 302.08, "fps": 25, "total_frames": 7552, "resolution": [1920, 1080]},
    "tracking_results": [
      {
        "frame_number": 3092,
        "timestamp": 123.64,
        "players": [
          {
            "player_id": 2317, "team_id": 0, "team_name": "PLAYER",
            "bbox": {"x1": 1521, "y1": 509, "x2": 1560, "y2": 593},
            "center": {"x": 1540, "y": 551},
            "confidence": 0.61, "width": 38, "height": 83
          }
        ]
      }
    ],
    "video_url": "/outputs/tracks/9f2c…e41a.mp4"
  },

  "jersey_color": {
    "status": "success",
    "players_by_cluster": {"2317": "Cluster_1"},
    "video_url": "/outputs/analyse/9f2c…e41a/teams/…_workload_clip_clustered.mp4",
    "csv_url": "/outputs/analyse/9f2c…e41a/teams/…_workload_clip_metrics.csv"
  },

  "formation": {
    "status": "success",
    "video_url": "/outputs/analyse/9f2c…e41a/formation.mp4"
  },

  "tackle": {
    "status": "success",
    "events": [
      {
        "event_id": 2, "event_type": "multi_player_tackle",
        "start_frame": 3776, "end_frame": 3795,
        "start_time_s": 151.0, "end_time_s": 151.76, "duration_frames": 20,
        "players_involved": 32, "cluster_score": 41.65, "confidence": 1.0,
        "bounding_box": {"x_min": 31, "y_min": 451, "x_max": 1124, "y_max": 785}
      }
    ],
    "csv_url": "/outputs/analyse/9f2c…e41a/tackles.csv"
  },

  "movement": {
    "status": "success",
    "metric_mode": "pixel_estimate",
    "calibration_available": false,
    "movement_metrics": {"metric_mode": "pixel_estimate", "calibration_available": false, "exported_tracks": "…"},
    "video_url": "/outputs/analyse/9f2c…e41a/movement/trajectory.mp4",
    "metrics_csv_url": "/outputs/analyse/9f2c…e41a/movement/player_metrics.csv"
  },

  "workload": {
    "status": "success",
    "heatmaps_url": "/outputs/analyse/9f2c…e41a/heatmaps/"
  },

  "players": [
    {
      "track_id": 2317,
      "role": "PLAYER",
      "team": "Cluster_1",
      "player_uid": null,
      "jumper_number": null,
      "first_seen_s": 123.64,
      "last_seen_s": 142.56,
      "distance_m": 133.6,
      "avg_speed_kmh": 25.4,
      "max_speed_kmh": 39.7,
      "max_accel_mps2": null,
      "workload_score": 50.0,
      "fatigue_risk": "Moderate",
      "zone": null,
      "reviewed": false
    }
  ],

  "errors": {}
}
```

### What the sample shows

The format is the point of this doc. The numbers show where the pipeline is today, and the frontend should not present them as reliable yet.

- **Tracks are short.** The longest player track in 5 minutes is 19 seconds, and there are 945 track IDs for 36 players and a handful of umpires on the ground. Players get a new ID every time they leave the frame or the camera cuts. Per-player totals only become meaningful once tracks are joined into players (`player_uid`, Yash, Sprint 3).
- **Speeds are too high.** 25 km/h average and 40 km/h top speed over 19 seconds is not realistic (AFL top speeds are around 30 to 35 km/h). The pixel estimate doesn't allow for the camera panning and zooming. This is what `metric_mode: "pixel_estimate"` warns about, and it's being worked on (workload fixes, field calibration).
- **The tackle event is a false positive.** 32 players "involved" means a crowded wide shot, not a tackle. The rule thresholds have never been measured against labelled tackles (Tyson's ML task).

### Fields

| Field | Meaning |
|---|---|
| `status` | `done` when every stage ran; `partial` when at least one stage failed (see `errors`). Tracking failing fails the whole job (`failed`). |
| `video_id` | SHA-256 of the uploaded file, the same as `job_id`. The same video always gets the same id. The backend keeps its own UUID job id and stores this one alongside it. |
| `processing_seconds` | How long the job took on the server. |
| `tracking` | Exactly what `/tracking` returns, plus `status`. `analytics.py` loops over `tracking_results` for the dashboard's tracking numbers. |
| `jersey_color` | Team grouping by jumper colour (`identify_players`): `players_by_cluster` (track id → cluster label), the clustered video and metrics CSV. |
| `formation` | The formation overlay video, as `/formation` returns. |
| `tackle` | `events` and `csv_url`, as `/tackle` returns. The detector's thresholds haven't been measured yet (Tyson's ML task), so treat events as candidates. |
| `movement` | What `analytics.py` reads from `/path_trajectory` today (`metric_mode`, `calibration_available`, `movement_metrics.exported_tracks`), plus the trajectory video and metrics CSV. `metric_mode` is `pixel_estimate` today: distances and speeds use a fixed metres-per-pixel guess, so the dashboard should label them as estimates. |
| `workload` | New. `heatmaps_url` is the folder of per-track heatmap PNGs. |
| `players[]` | New. One row per track. A track is one continuous follow of one person; the same real player can get several tracks if they leave the screen. |
| `players[].track_id` | Matches `player_id` in `tracking.tracking_results`. |
| `players[].role` | `PLAYER` or `REF`. |
| `players[].team` | Cluster label from `jersey_color`, not a club name, until team classification is finalised (Nonye's comparison, Sprint 3). |
| `players[].player_uid`, `jumper_number`, `reviewed` | `null` / `false` for now. Filled by the jumper-number and identity stages (Yash, Sprint 2–3): `player_uid` joins several tracks of the same player, `reviewed` is true once a person has confirmed it in the Studio. Kept separate from `team`, as the T2 handover asked. |
| `players[].distance_m`, `avg_speed_kmh`, `max_speed_kmh` | From `movement_metrics`. Estimates, see `metric_mode`. |
| `players[].max_accel_mps2` | `null` until per-player acceleration is built (Backlog task). |
| `players[].workload_score`, `fatigue_risk` | From `workload_heatmaps`. `fatigue_risk` is `Low`, `Moderate` or `High`. The score is being reworked (Tyson) to be absolute rather than relative to other players in the clip; field names stay the same. |
| `players[].zone` | `null` for now. Field zone per player needs field calibration. |
| `errors` | Stage name → error message for any stage that failed, e.g. `{"formation": "RuntimeError: ..."}`. A failed stage's section is `null`, the same as a failed endpoint call in the backend today. Empty when everything ran. |

Every field that isn't built yet is present with `null`, so the frontend can code against the final shape now.

All `*_url` values are `/outputs/...` paths on the player service. `result_formatter.py` already turns the URLs in `tracking`, `jersey_color`, `formation` and `movement` into full URLs. It doesn't touch `tackle.csv_url` (the same as today) or the new `workload.heatmaps_url`.

## Timing

Measured 2026-11-27 on `run_pipeline.py` (what `/analyse` runs), on a 5-minute clip of live play (Essendon vs Hawthorn, 1920x1080, 25 fps, 7,552 frames). Machine: Apple M4 Pro laptop, 48 GB RAM, using the Mac GPU (MPS). No stage errors.

| Stage | Time | Notes |
|---|---|---|
| Detect and track | ~3 min 53 s | YOLO + ByteTrack, 945 track IDs |
| Teams (jumper colour) | ~1 min 3 s | |
| Movement metrics | ~1 min 3 s | |
| Tackles | ~1 s | 1 candidate event |
| Workload + heatmaps | ~3 min 30 s | Almost all of it is drawing one heatmap per track (945 PNGs) |
| Formation video | ~46 s | |
| **Total** | **10 min 18 s** | about **2x the length of the clip** |

Stage times are from the output files' timestamps, so they're approximate; the total is measured.

What it means:

- **A 5-minute clip only just fits in one synchronous request.** 10 minutes is under the backend's longest current timeout (1000 s for `/path_trajectory` and `/formation`), with little margin. A slower machine (no GPU) would go over.
- **A full match does not.** At about 2x real time, a full broadcast (roughly 2.5 hours of video) would take around 5 hours. Detection alone would be about 2 hours, far past the 600 s `/tracking` allows today. That's why `/analyse` is a background job that the backend polls, the same way the frontend polls `/status/{job_id}`.
- **Response size:** `tracking.json` for 5 minutes is 11 MB (7,502 frames with players, 945 tracks). A full match would be roughly 30 times that. `tracking_results` stays in the response anyway, because `analytics.py` loops over it to work out the dashboard's tracking numbers. Worth revisiting if full-match responses get too big.
- **Easy speed-up:** heatmaps for very short tracks (a few seconds on screen) are a third of the time and aren't useful. Skipping tracks shorter than, say, 5 seconds would cut that stage sharply. Separate change; not needed for the format.

## What the backend needs to change

1. Replace the five player calls in `process_video` with `POST /analyse`, then poll `GET /analyse/{job_id}` until `status` isn't `processing`.
2. Keep its own UUID job id and hold ours (`job_id`) while polling.
3. Store the finished result as `results.player`. A `partial` result makes the job `partial`, as a failed player call does today; `failed` fails the player side, with the message in `error`.

## Things the backend should know

- **Two dashboard numbers are always 0 today.** `backend/app/routes/analytics.py` reads `player_result.tackle.tackles`, but `/tackle` (and `/analyse`) return `events`; and it reads `player_result.formation.formations`, but `/formation` returns only `video_url`. So tackle and formation counts show 0 whatever the video. Reading `tackle.events` fixes the first.
- **Distances differ slightly between two modules.** `movement_metrics` and `workload_heatmaps` each convert pixels to metres their own way. `players[]` takes distance and speed from `movement_metrics` only, and workload score and fatigue from `workload_heatmaps`, so each number has one source.
- **`heatmaps_url` is a folder.** `/outputs` serves files, not folder listings, so the frontend can't open it directly yet. Listing the heatmap files is a follow-up if the dashboard wants them.
