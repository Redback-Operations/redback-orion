"""POST /analyse: every player stage on one video, as a background job.

POST saves the video, starts the job and returns its job_id straight away.
GET /analyse/{job_id} returns {"status": "processing", "progress": 0-100}
until the job ends, then the response described in docs/backend_output.md.

The job reuses saved tracks (tracks.py), so tracking never runs twice for
one video, then runs analysis_pipeline/run_pipeline.py's run_all on them.
The job_id is the video's SHA-256: posting the same video again returns the
same job instead of starting a new one.
"""

import json
import shutil
import time
import uuid
from pathlib import Path

from fastapi import APIRouter, BackgroundTasks, File, HTTPException, UploadFile

import config
from routes.tracking import run_tracking
from tracks import file_hash, get_tracks, tracks_csv_path

router = APIRouter()

# ponytail: running and failed jobs are kept in memory, so a restart forgets
# them and this only works with one worker process. Finished jobs survive
# because their response is saved to disk. Move job state to a database if
# player_service ever runs several workers.
jobs: dict[str, dict] = {}


def job_dir(job_id: str) -> Path:
    return config.OUTPUTS_DIR / "analyse" / job_id


def number(value):
    return float(value) if value not in (None, "") else None


def build_response(job_id: str, tracking: dict, results: dict, out: Path, seconds: float) -> dict:
    """Turn run_all's results into the /analyse response (docs/backend_output.md).

    Uses the same keys the backend stores as results.player today (tracking,
    jersey_color, formation, tackle, movement), each with the fields its old
    endpoint returned, so the backend can store it as it is. A stage that
    failed is None, the same as a failed endpoint call in the backend.
    """
    stages, errors = results["stages"], results["errors"]
    movement = stages.get("movement", {})
    teams = stages.get("teams", {})
    clusters = teams.get("players_by_cluster", {})
    workload = {str(p["player_id"]): p.get("game_total", {})
                for p in stages.get("workload", {}).get("players", [])}

    players = []
    for row in movement.get("players", []):
        track_id = row["track_id"]
        load = workload.get(track_id, {})
        players.append({
            "track_id": int(track_id),
            "role": row.get("initial_class_name"),
            "team": clusters.get(track_id),
            "player_uid": None,
            "jumper_number": None,
            "first_seen_s": number(row.get("first_time_sec")),
            "last_seen_s": number(row.get("last_time_sec")),
            "distance_m": number(row.get("total_distance_m")),
            "avg_speed_kmh": number(row.get("avg_speed_kmh")),
            "max_speed_kmh": number(row.get("max_speed_kmh")),
            "max_accel_mps2": None,
            "workload_score": load.get("workload_score"),
            "fatigue_risk": load.get("fatigue_risk"),
            "zone": None,
            "reviewed": False,
        })

    def url(relative: str):
        """/outputs URL for a file the job wrote, or None if that stage didn't write it."""
        return f"/outputs/analyse/{job_id}/{relative}" if (out / relative).exists() else None

    def teams_file(suffix: str):
        name = next((n for n in teams.get("files", []) if n.endswith(suffix)), None)
        return url(f"teams/{name}") if name else None

    def section(stage: str, fields: dict):
        return None if stage in errors else {"status": "success", **fields}

    heatmaps = url("heatmaps")

    return {
        "status": "partial" if errors else "done",
        "video_id": job_id,
        "processing_seconds": round(seconds, 1),
        "tracking": {"status": "success", **tracking},
        "jersey_color": section("teams", {
            "players_by_cluster": clusters,
            "video_url": teams_file("_clustered.mp4"),
            "csv_url": teams_file("_metrics.csv"),
        }),
        "formation": section("formation", {"video_url": url("formation.mp4")}),
        "tackle": section("tackles", {
            "events": stages.get("tackles", {}).get("events", []),
            "csv_url": url("tackles.csv"),
        }),
        "movement": section("movement", {
            "metric_mode": movement.get("metric_mode"),
            "calibration_available": bool(movement.get("calibration_available")),
            "movement_metrics": {
                "metric_mode": movement.get("metric_mode"),
                "calibration_available": bool(movement.get("calibration_available")),
                "exported_tracks": movement.get("exported_tracks"),
            },
            "video_url": url("movement/trajectory.mp4"),
            "metrics_csv_url": url("movement/player_metrics.csv"),
        }),
        "workload": section("workload", {"heatmaps_url": f"{heatmaps}/" if heatmaps else None}),
        "players": players,
        "errors": errors,
    }


def run_job(job_id: str, video_path: Path) -> None:
    """Track (or reuse tracks), run every stage and save the response."""
    from analysis_pipeline.run_pipeline import run_all

    def on_progress(done, total):
        # ponytail: counts steps, not time. Tracking is one step of six but takes
        # about 40% of the time, so the number moves unevenly.
        jobs[job_id]["progress"] = round(100 * done / total)

    start = time.monotonic()
    out = job_dir(job_id)
    try:
        tracking = get_tracks(video_path, config.TRACKS_DIR, run_tracking, key=job_id)
        results = run_all(video_path, out_dir=out, model=config.MODEL_PATH, on_progress=on_progress,
                          tracks_csv=tracks_csv_path(config.TRACKS_DIR, job_id), tracking=tracking)
        response = build_response(job_id, tracking, results, out, time.monotonic() - start)
        part = out / "response.json.part"
        part.write_text(json.dumps(response, default=str))
        part.replace(out / "response.json")  # GET never sees a half-written file
        jobs.pop(job_id, None)
    except config.DownloadError as e:
        jobs[job_id] = {"status": "failed", "video_id": job_id, "error": f"Tracking model unavailable. {e}"}
    except Exception as e:  # tracking failed: the whole job fails, like /tracking returning 500
        jobs[job_id] = {"status": "failed", "video_id": job_id, "error": f"{type(e).__name__}: {e}"}
    finally:
        video_path.unlink(missing_ok=True)


@router.post("/analyse", status_code=202)
async def analyse(background_tasks: BackgroundTasks, video: UploadFile = File(...)):
    if not video.filename.lower().endswith((".mp4", ".avi", ".mov")):
        raise HTTPException(status_code=400, detail="Invalid file type. Use .mp4, .avi or .mov")

    video_path = config.UPLOADS_DIR / f"{uuid.uuid4()}_{Path(video.filename).name}"
    with open(video_path, "wb") as f:
        shutil.copyfileobj(video.file, f)
    job_id = file_hash(video_path)

    saved = job_dir(job_id) / "response.json"
    if saved.exists():  # already analysed: return its status (done or partial)
        video_path.unlink(missing_ok=True)
        return {"job_id": job_id, "status": json.loads(saved.read_text())["status"]}
    if jobs.get(job_id, {}).get("status") == "processing":
        video_path.unlink(missing_ok=True)
        return {"job_id": job_id, "status": "processing"}

    jobs[job_id] = {"status": "processing", "video_id": job_id, "progress": 0}
    background_tasks.add_task(run_job, job_id, video_path)
    return {"job_id": job_id, "status": "processing"}


@router.get("/analyse/{job_id}")
async def analyse_status(job_id: str):
    if len(job_id) != 64 or not all(c in "0123456789abcdef" for c in job_id):
        raise HTTPException(status_code=404, detail="Unknown job_id")
    saved = job_dir(job_id) / "response.json"
    if job_id not in jobs and saved.exists():
        return json.loads(saved.read_text())
    if job_id in jobs:
        return jobs[job_id]
    raise HTTPException(status_code=404, detail="Unknown job_id")
