import sys
import unittest
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from zone_summary import summarise_zones


class ZoneSummaryTests(unittest.TestCase):
    def test_frames_seen_and_shares_are_per_track(self):
        rows = pd.DataFrame({
            "player_id": [1, 1, 1, 1, 1, 2, 2],
            "zone": ["left_pocket", "left_pocket", "left_pocket", "central_corridor",
                     "outside", "right_pocket", "right_pocket"],
        })
        result = summarise_zones(rows).set_index("player_id")
        self.assertEqual(result.loc[1, "frames_seen"], 5)
        self.assertEqual(result.loc[2, "frames_seen"], 2)
        self.assertAlmostEqual(result.loc[1, "share_left_pocket"], 0.6)
        self.assertAlmostEqual(result.loc[1, "share_outside"], 0.2)

    def test_top_zone_is_the_zone_with_most_frames(self):
        rows = pd.DataFrame({
            "player_id": [1, 1, 1, 1, 2, 2],
            "zone": ["left_pocket", "left_pocket", "left_pocket", "central_corridor",
                     "right_pocket", "right_pocket"],
        })
        result = summarise_zones(rows).set_index("player_id")
        self.assertEqual(result.loc[1, "top_zone"], "left_pocket")
        self.assertEqual(result.loc[2, "top_zone"], "right_pocket")

    def test_outside_can_be_the_top_zone(self):
        rows = pd.DataFrame({
            "player_id": [1, 1, 1, 1],
            "zone": ["outside", "outside", "outside", "right_half_forward"],
        })
        result = summarise_zones(rows).set_index("player_id")
        self.assertEqual(result.loc[1, "top_zone"], "outside")

    def test_tie_goes_to_the_earlier_label(self):
        rows = pd.DataFrame({
            "player_id": [1, 1, 2, 2],
            "zone": ["right_pocket", "left_pocket", "outside", "central_corridor"],
        })
        result = summarise_zones(rows).set_index("player_id")
        self.assertEqual(result.loc[1, "top_zone"], "left_pocket")
        self.assertEqual(result.loc[2, "top_zone"], "central_corridor")


if __name__ == "__main__":
    unittest.main()
