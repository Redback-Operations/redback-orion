
"""Tests for jumper-number recognition in the player tracking pipeline."""

import csv
from pathlib import Path
from unittest.mock import MagicMock, patch

from analysis_pipeline.identify_players.jumper_numbers import (
    count_jumper_votes,
    read_tracking_rows,
    run_ocr,
    read_jumper_numbers,
)


def test_majority_vote():
    results = [
        (None, "12", 0.95),
        (None, "12", 0.80),
        (None, "7", 0.90),
    ]

    assert count_jumper_votes(results) == ("12", 2)


def test_invalid_predictions():
    results = [
        (None, "123", 0.95),
        (None, "9", 0.10),
        (None, "ABC", 0.90),
    ]

    assert count_jumper_votes(results) == ("", 0)


def test_numeric_cleanup():
    results = [
        (None, "#23", 0.90),
        (None, "23", 0.85),
    ]

    assert count_jumper_votes(results) == ("23", 2)


def test_read_tracking_rows(tmp_path):
    csv_path = tmp_path / "tracks.csv"

    csv_path.write_text(
        "frame,track_id,class,confidence,x1,y1,x2,y2\n"
        "0,7,PLAYER,0.9,10,20,50,100\n"
        "1,8,REF,0.9,20,30,60,110\n",
        encoding="utf-8",
    )

    rows = read_tracking_rows(csv_path)

    assert len(rows) == 1
    assert rows[0].track_id == "7"
    assert rows[0].frame == 0


def test_studio_ocr_interface():
    fake_reader = MagicMock()
    fake_reader.readtext.return_value = [
        (None, "15", 0.95),
        (None, "15", 0.80),
    ]

    fake_easyocr = MagicMock()
    fake_easyocr.Reader.return_value = fake_reader

    with patch.dict("sys.modules", {"easyocr": fake_easyocr}):
        answers = run_ocr({"7": [Path("crop.jpg")]})

    assert answers == {"7": "15"}


def test_jumper_csv_output(tmp_path):
    tracks_csv = tmp_path / "tracks.csv"

    tracks_csv.write_text(
        "frame,track_id,class,confidence,x1,y1,x2,y2\n"
        "0,7,PLAYER,0.9,10,20,50,100\n"
        "1,8,PLAYER,0.9,20,30,60,110\n",
        encoding="utf-8",
    )

    fake_reader = MagicMock()
    fake_reader.readtext.return_value = [(None, "12", 0.95)]

    fake_easyocr = MagicMock()
    fake_easyocr.Reader.return_value = fake_reader

    fake_crops = {
        "7": [Path("track7.jpg")],
        "8": [Path("track8.jpg")],
    }

    with (
        patch.dict("sys.modules", {"easyocr": fake_easyocr}),
        patch(
            "analysis_pipeline.identify_players.jumper_numbers.extract_track_crops",
            return_value=fake_crops,
        ),
    ):
        result = read_jumper_numbers(
            tmp_path / "video.mp4",
            tracks_csv,
            tmp_path / "output",
        )

    with open(result["csv"], newline="", encoding="utf-8") as file:
        rows = list(csv.DictReader(file))

    assert len(rows) == 2
    assert rows[0] == {"track_id": "7", "jumper": "12", "votes": "1"}
    assert rows[1] == {"track_id": "8", "jumper": "12", "votes": "1"}
    assert result["tracks"] == 2
    assert result["recognised"] == 2


def test_missing_jumper_keeps_track(tmp_path):
    tracks_csv = tmp_path / "tracks.csv"

    tracks_csv.write_text(
        "frame,track_id,class,confidence,x1,y1,x2,y2\n"
        "0,9,PLAYER,0.9,10,20,50,100\n",
        encoding="utf-8",
    )

    fake_reader = MagicMock()
    fake_reader.readtext.return_value = []

    fake_easyocr = MagicMock()
    fake_easyocr.Reader.return_value = fake_reader

    with (
        patch.dict("sys.modules", {"easyocr": fake_easyocr}),
        patch(
            "analysis_pipeline.identify_players.jumper_numbers.extract_track_crops",
            return_value={"9": [Path("crop.jpg")]},
        ),
    ):
        result = read_jumper_numbers(
            tmp_path / "video.mp4",
            tracks_csv,
            tmp_path / "output",
        )

    with open(result["csv"], newline="", encoding="utf-8") as file:
        rows = list(csv.DictReader(file))

    assert rows == [{"track_id": "9", "jumper": "", "votes": "0"}]
    assert result["recognised"] == 0
