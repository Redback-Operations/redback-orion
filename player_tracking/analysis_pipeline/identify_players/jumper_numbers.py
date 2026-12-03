
from __future__ import annotations

import csv
from collections import Counter
from dataclasses import dataclass
from pathlib import Path
from typing import Callable

from .player_crops import extract_track_crops


@dataclass
class PlayerDetection:
    frame: int
    track_id: str
    x1: float
    y1: float
    x2: float
    y2: float


def read_tracking_rows(csv_path: str | Path) -> list[PlayerDetection]:
    """Read player detections from the pipeline tracking CSV."""
    rows = []

    with Path(csv_path).open(newline="", encoding="utf-8-sig") as file:
        reader = csv.DictReader(file)

        for row in reader:
            class_name = row.get("class", "").upper()

            if class_name in {"REF", "REFEREE", "UMPIRE"}:
                continue

            rows.append(
                PlayerDetection(
                    frame=int(row["frame"]),
                    track_id=str(row["track_id"]),
                    x1=float(row["x1"]),
                    y1=float(row["y1"]),
                    x2=float(row["x2"]),
                    y2=float(row["y2"]),
                )
            )

    return rows


def count_jumper_votes(ocr_results):
    """Return the most common valid jumper and its vote count."""
    votes = Counter()

    for _, text, confidence in ocr_results:
        cleaned = "".join(char for char in text if char.isdigit())

        if cleaned and len(cleaned) <= 2 and confidence >= 0.25:
            votes[cleaned] += 1

    if not votes:
        return "", 0

    return votes.most_common(1)[0]


def _recognise_crops(
    image_paths: dict[str, list[Path]],
    progress: Callable[[str], None] | None = None,
) -> dict[str, tuple[str, int]]:
    """Read OCR predictions and return jumper plus votes per track."""
    try:
        import easyocr
    except ImportError as exc:
        raise RuntimeError("EasyOCR is not installed") from exc

    reader = easyocr.Reader(["en"], gpu=False)
    answers = {}

    for track_id, paths in image_paths.items():
        all_results = []

        for path in paths:
            if progress:
                progress(f"Reading jumper numbers for track {track_id}")

            results = reader.readtext(
                str(path),
                allowlist="0123456789",
                detail=1,
            )
            all_results.extend(results)

        answers[track_id] = count_jumper_votes(all_results)

    return answers


def run_ocr(
    image_paths: dict[str, list[Path]],
    progress: Callable[[str], None] | None = None,
) -> dict[str, str]:
    """Studio-compatible OCR interface."""
    results = _recognise_crops(image_paths, progress)

    return {
        track_id: jumper
        for track_id, (jumper, votes) in results.items()
        if votes > 0
    }


def read_jumper_numbers(
    video: str | Path,
    tracks_csv: str | Path,
    out_dir: str | Path,
) -> dict:
    """Extract player crops, recognise jumpers and write jumpers.csv."""
    output_dir = Path(out_dir)
    output_dir.mkdir(parents=True, exist_ok=True)

    rows = read_tracking_rows(tracks_csv)

    if not rows:
        raise ValueError("No player detections found in tracks CSV")

    crop_paths = extract_track_crops(
        video,
        rows,
        output_dir / "jumper_crops",
    )

    predictions = _recognise_crops(crop_paths)
    track_ids = sorted({row.track_id for row in rows})

    csv_path = output_dir / "jumpers.csv"

    with csv_path.open("w", newline="", encoding="utf-8") as file:
        writer = csv.writer(file)
        writer.writerow(["track_id", "jumper", "votes"])

        for track_id in track_ids:
            jumper, votes = predictions.get(track_id, ("", 0))
            writer.writerow([track_id, jumper, votes])

    recognised = sum(
        1 for jumper, votes in predictions.values() if votes > 0
    )

    return {
        "csv": str(csv_path),
        "tracks": len(track_ids),
        "recognised": recognised,
    }
