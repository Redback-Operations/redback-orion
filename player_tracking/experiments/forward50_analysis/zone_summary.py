"""Collapse per-frame player zones into one zone summary per track ID."""

from __future__ import annotations

from pathlib import Path

import pandas as pd

ZONES = [
    "left_pocket",
    "left_half_forward",
    "central_corridor",
    "right_half_forward",
    "right_pocket",
]
# Fixed order. If two labels tie for the most frames, the earlier one wins.
ALL_LABELS = ZONES + ["unassigned", "outside"]
# unassigned and outside are not in ZONES because they are not valid for the forward50 analysis, but we still want to count them in the summary.


def summarise_zones(positions: pd.DataFrame) -> pd.DataFrame:
    """One row per player_id. `positions` needs the columns player_id and zone."""
    # Frames per player (rows) and label (columns); 0 where a label never occurs.
    counts = (
        pd.crosstab(positions["player_id"], positions["zone"])
        .reindex(columns=ALL_LABELS, fill_value=0)
    )
    frames_seen = counts.sum(axis=1)
    shares = counts.div(frames_seen, axis=0).round(4).add_prefix("share_")
    top_zone = counts.idxmax(axis=1)  # label with the most frames

    summary = pd.concat(
        [frames_seen.rename("frames_seen"), top_zone.rename("top_zone"), shares],
        axis=1,
    )
    # rename_axis keeps the first column called player_id even with no rows
    return summary.rename_axis("player_id").reset_index()


def write_zone_summary(positions_csv: Path, output_csv: Path) -> pd.DataFrame:
    """Read player_positions.csv and write zone_summary.csv."""
    positions = pd.read_csv(positions_csv, usecols=["player_id", "zone"])
    summary = summarise_zones(positions)
    summary.to_csv(output_csv, index=False)
    return summary
