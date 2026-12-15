import sys
import unittest
from pathlib import Path
from types import SimpleNamespace

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from evaluate_temporal_tracker import detect_balls, tile_starts  # noqa: E402


class Tensorish(list):
    def tolist(self):
        return list(self)


class FakeModel:
    """Returns a ball (class 32) and a player (class 0) at fixed spots in whatever it's given."""

    def __init__(self):
        self.calls = []

    def predict(self, image, conf, imgsz, verbose):
        self.calls.append((image.shape[:2], imgsz))
        boxes = SimpleNamespace(xyxy=Tensorish([[10, 20, 30, 40], [50, 50, 90, 150]]),
                                cls=Tensorish([32, 0]), conf=Tensorish([0.8, 0.9]))
        return [SimpleNamespace(boxes=boxes)]


class DetectBallsTests(unittest.TestCase):
    def test_tiles_cover_the_frame_with_overlap(self):
        self.assertEqual(tile_starts(1920, 640), [0, 512, 1024, 1280])
        self.assertEqual(tile_starts(1080, 640), [0, 440])
        self.assertEqual(tile_starts(500, 640), [0])

    def test_whole_frame_keeps_only_the_ball_class(self):
        boxes, confidences = detect_balls(FakeModel(), np.zeros((1080, 1920, 3)), 32, 0.05, 1280)
        self.assertEqual(boxes, [[10, 20, 30, 40]])
        self.assertEqual(confidences, [0.8])

    def test_tiled_boxes_are_moved_back_to_frame_pixels(self):
        model = FakeModel()
        boxes, _ = detect_balls(model, np.zeros((1080, 1920, 3)), 32, 0.05, 1280, tile=640)
        self.assertEqual(len(model.calls), 8)  # 4 across x 2 down
        self.assertTrue(all(call == ((640, 640), 640) for call in model.calls))
        self.assertIn([10 + 1280, 20 + 440, 30 + 1280, 40 + 440], boxes)


if __name__ == "__main__":
    unittest.main()
