#!/usr/bin/env python3

import sys
from pathlib import Path

PLAYER_TRACKING_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(PLAYER_TRACKING_DIR))


def prepare_tracking() -> None:
    import cv2
    import imageio_ffmpeg
    from ultralytics import YOLO


prepare_tracking()

from review_tool.app import main


if __name__ == "__main__":
    main()