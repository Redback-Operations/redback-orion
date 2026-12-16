import sys
import unittest
from pathlib import Path
from unittest import mock

SERVICE_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SERVICE_DIR))

import config
from routes import tracking


class RunTrackingTests(unittest.TestCase):

    @mock.patch("analysis_pipeline.detect_and_track.run")
    @mock.patch("routes.tracking.to_legacy_json")
    @mock.patch("config.ensure_model")
    def test_run_tracking_passes_configured_settings(
        self, mock_model, mock_legacy, mock_run
    ):
        mock_model.return_value = Path("/models/player.pt")
        mock_run.return_value = {
            "csv": Path("/tmp/tracks.csv"),
            "video": Path("/tmp/video.mp4"),
            "fps": 25,
        }
        mock_legacy.return_value = {"tracking_results": []}

        video = Path("/tmp/input.mp4")
        output = Path("/tmp/tracks")

        result = tracking.run_tracking(video, output, "test-job")

        mock_run.assert_called_once_with(
            video,
            model_path=mock_model.return_value,
            tracker=config.TRACKER_CONFIG,
            conf=config.TRACKING_CONFIDENCE,
            out_dir=output,
            stem="test-job",
        )

        self.assertEqual(
            result["video_url"], "/outputs/tracks/video.mp4"
        )


if __name__ == "__main__":
    unittest.main()