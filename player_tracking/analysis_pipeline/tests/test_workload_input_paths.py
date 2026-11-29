import pytest

from analysis_pipeline.workload_heatmaps.heatmappipeline_xuan import parse_inputs


@pytest.mark.parametrize(
    "value, expected_path, expected_label",
    [
        ("players.csv:Xuan", "players.csv", "Xuan"),
        (
            r"D:\data\players.csv:Xuan",
            r"D:\data\players.csv",
            "Xuan",
        ),
        (
            r"D:\data\players.csv",
            r"D:\data\players.csv",
            "players",
        ),
        (
            "/home/data/players.csv:Xuan",
            "/home/data/players.csv",
            "Xuan",
        ),
        ("players.csv", "players.csv", "players"),
        (
            "/home/data/players.csv",
            "/home/data/players.csv",
            "players",
        ),
    ],
)
def test_parse_input_paths(value, expected_path, expected_label):
    assert parse_inputs([value]) == [
        (expected_path, expected_label)
    ]
