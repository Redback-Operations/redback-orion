import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from ball_in_view import summarise  # noqa: E402


class SummariseTest(unittest.TestCase):
    def test_counts_frames_at_or_above_each_threshold(self):
        s = summarise([0.0, 0.1, 0.3, 0.6], thresholds=(0.05, 0.25, 0.5))
        self.assertEqual(s["frames"], 4)
        self.assertEqual(s["ball_in_view_pct"], {"0.05": 75.0, "0.25": 50.0, "0.5": 25.0})

    def test_empty_video(self):
        self.assertEqual(summarise([])["ball_in_view_pct"]["0.25"], 0.0)


if __name__ == "__main__":
    unittest.main()
