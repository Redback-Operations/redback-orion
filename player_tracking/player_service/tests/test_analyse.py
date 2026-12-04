import asyncio
import hashlib
import io
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi import BackgroundTasks, HTTPException, UploadFile


SERVICE_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SERVICE_DIR))

import config
import main
import routes.analyse as analyse_route


VIDEO = b"fake video"
JOB_ID = hashlib.sha256(VIDEO).hexdigest()


progress_seen = []


def fake_run_all(video, out_dir, model, tracks_csv, tracking, on_progress):
    """Stands in for run_pipeline.run_all: writes two output files, formation fails."""
    on_progress(3, 6)
    progress_seen.append(analyse_route.jobs[JOB_ID]["progress"])
    out = Path(out_dir)
    for name in ("movement/trajectory.mp4", "movement/player_metrics.csv", "tackles.csv",
                 "teams/x_clustered.mp4", "teams/x_metrics.csv"):
        (out / name).parent.mkdir(parents=True, exist_ok=True)
        (out / name).write_bytes(b"")
    return {
        "stages": {
            "teams": {"players_by_cluster": {"7": "Cluster_1"},
                      "files": ["x_clustered.json", "x_clustered.mp4", "x_metrics.csv"]},
            "movement": {
                "metric_mode": "pixel_estimate",
                "calibration_available": False,
                "exported_tracks": 1,
                "players": [{
                    "track_id": "7", "initial_class_name": "PLAYER",
                    "first_time_sec": "1.0", "last_time_sec": "3.0",
                    "total_distance_m": "12.5", "avg_speed_kmh": "20.0", "max_speed_kmh": "25.0",
                }],
            },
            "tackles": {"events": [{"event_id": 1}]},
            "workload": {"players": [{"player_id": 7, "game_total": {"workload_score": 40.0, "fatigue_risk": "Low"}}]},
        },
        "errors": {"formation": "RuntimeError: boom"},
    }


class AnalyseRouteTests(unittest.TestCase):
    def setUp(self):
        temp = Path(self.enterContext(tempfile.TemporaryDirectory()))
        for name in ("uploads", "outputs", "outputs/tracks"):
            (temp / name).mkdir()
        self.tracking_runs = []

        def fake_run_tracking(video_path, tracks_dir, key):
            self.tracking_runs.append(key)
            (tracks_dir / f"{key}.csv").write_text("frame,track_id,class,confidence,x1,y1,x2,y2\n")
            return {"tracking_results": [], "video_url": f"/outputs/tracks/{key}.mp4"}

        fake_pipeline = type(sys)("analysis_pipeline.run_pipeline")
        fake_pipeline.run_all = fake_run_all
        for p in (
            patch.object(config, "UPLOADS_DIR", temp / "uploads"),
            patch.object(config, "OUTPUTS_DIR", temp / "outputs"),
            patch.object(config, "TRACKS_DIR", temp / "outputs" / "tracks"),
            patch.object(analyse_route, "run_tracking", fake_run_tracking),
            patch.dict(analyse_route.jobs, clear=True),
            patch.dict(sys.modules, {"analysis_pipeline.run_pipeline": fake_pipeline}),
        ):
            self.enterContext(p)
        self.uploads = temp / "uploads"

    def post(self):
        tasks = BackgroundTasks()
        reply = asyncio.run(analyse_route.analyse(tasks, UploadFile(filename="clip.mp4", file=io.BytesIO(VIDEO))))
        return reply, tasks

    def get(self, job_id=JOB_ID):
        return asyncio.run(analyse_route.analyse_status(job_id))

    def test_job_runs_once_and_returns_the_agreed_format(self):
        reply, tasks = self.post()
        self.assertEqual(reply, {"job_id": JOB_ID, "status": "processing"})
        self.assertEqual(self.get(), {"status": "processing", "video_id": JOB_ID, "progress": 0})

        progress_seen.clear()
        asyncio.run(tasks())  # what FastAPI does after sending the reply
        result = self.get()

        self.assertEqual(progress_seen, [50])  # 3 of 6 steps, visible to GET while running

        self.assertEqual(self.tracking_runs, [JOB_ID])  # nothing saved, so tracking ran once
        self.assertEqual(list(self.uploads.iterdir()), [])  # upload deleted after the job
        # The keys the backend stores as results.player today, plus workload and players.
        self.assertEqual(set(result), {"status", "video_id", "processing_seconds", "tracking", "jersey_color",
                                       "formation", "tackle", "movement", "workload", "players", "errors"})
        self.assertEqual(result["status"], "partial")  # formation failed
        self.assertEqual(result["errors"], {"formation": "RuntimeError: boom"})
        self.assertIsNone(result["formation"])  # a failed stage is None, like a failed call in the backend
        self.assertEqual(result["video_id"], JOB_ID)
        self.assertEqual(result["tracking"]["status"], "success")
        self.assertEqual(result["tracking"]["video_url"], f"/outputs/tracks/{JOB_ID}.mp4")
        job = f"/outputs/analyse/{JOB_ID}"
        self.assertEqual(result["jersey_color"], {
            "status": "success", "players_by_cluster": {"7": "Cluster_1"},
            "video_url": f"{job}/teams/x_clustered.mp4", "csv_url": f"{job}/teams/x_metrics.csv"})
        self.assertEqual(result["tackle"], {
            "status": "success", "events": [{"event_id": 1}], "csv_url": f"{job}/tackles.csv"})
        movement = result["movement"]
        # analytics.py reads these three
        self.assertEqual(movement["metric_mode"], "pixel_estimate")
        self.assertFalse(movement["calibration_available"])
        self.assertEqual(movement["movement_metrics"]["exported_tracks"], 1)
        # result_formatter.py turns these into full URLs
        self.assertEqual(movement["video_url"], f"{job}/movement/trajectory.mp4")
        self.assertEqual(movement["metrics_csv_url"], f"{job}/movement/player_metrics.csv")
        self.assertEqual(result["workload"], {"status": "success", "heatmaps_url": None})  # fake wrote no heatmaps
        self.assertEqual(result["players"], [{
            "track_id": 7, "role": "PLAYER", "team": "Cluster_1", "player_uid": None, "jumper_number": None,
            "first_seen_s": 1.0, "last_seen_s": 3.0, "distance_m": 12.5, "avg_speed_kmh": 20.0,
            "max_speed_kmh": 25.0, "max_accel_mps2": None, "workload_score": 40.0, "fatigue_risk": "Low",
            "zone": None, "reviewed": False,
        }])

        # The same video again: already finished (partial here), no new job and no second tracking run.
        reply, tasks = self.post()
        self.assertEqual(reply, {"job_id": JOB_ID, "status": "partial"})
        self.assertEqual(len(tasks.tasks), 0)
        self.assertEqual(self.tracking_runs, [JOB_ID])

    def test_tracking_failure_fails_the_job(self):
        def broken_tracking(video_path, tracks_dir, key):
            raise RuntimeError("no frames")

        with patch.object(analyse_route, "run_tracking", broken_tracking):
            _, tasks = self.post()
            asyncio.run(tasks())
        self.assertEqual(self.get(), {"status": "failed", "video_id": JOB_ID, "error": "RuntimeError: no frames"})

    def test_unknown_or_malformed_job_id_is_404(self):
        for job_id in ("0" * 64, "..", "abc"):
            with self.assertRaises(HTTPException) as caught:
                self.get(job_id)
            self.assertEqual(caught.exception.status_code, 404)

    def test_outputs_route_serves_subfolders_but_not_files_outside_outputs(self):
        nested = config.OUTPUTS_DIR / "analyse" / "x" / "teams"
        nested.mkdir(parents=True)
        (nested / "a.mp4").write_bytes(b"ok")
        self.assertTrue(asyncio.run(main.download("analyse/x/teams/a.mp4")).path.endswith("a.mp4"))
        with self.assertRaises(HTTPException):
            asyncio.run(main.download("../uploads"))
        with self.assertRaises(HTTPException):
            asyncio.run(main.download("../../config.py"))


if __name__ == "__main__":
    unittest.main()
