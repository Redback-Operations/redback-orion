"""HTTP and OpenAPI regression checks using the app's mocked database fixture."""

from datetime import datetime, timezone
from types import SimpleNamespace
from uuid import UUID

import pytest
from pydantic import ValidationError

from app.auth.dependencies import get_current_user
from app.main import app
from app.schemas.player_results import PlayerAnalysisResults


JOB_ID = "11111111-1111-1111-1111-111111111111"
USER_ID = "22222222-2222-2222-2222-222222222222"
ENDPOINTS = ("analysis", "analytics", "crowd", "player-tracking")
UNAVAILABLE = {
    "analysis": "Analysis is not available for this job",
    "analytics": "Analysis is not available for this job",
    "crowd": "Crowd analysis is not available for this job",
    "player-tracking": "Player tracking result is not available for this job",
}


@pytest.fixture
def job_client(client, mock_db):
    app.dependency_overrides[get_current_user] = lambda: {
        "sub": USER_ID, "role": "user",
    }
    query = mock_db.query.return_value
    query.filter.return_value = query
    now = datetime.now(timezone.utc)
    job = SimpleNamespace(
        job_id=UUID(JOB_ID), user_id=UUID(USER_ID), status="done",
        created_at=now, updated_at=now, error=None,
        player_result={"tracking": {"tracking_results": []}},
        crowd_result={"summary": {"peak_person_count": 0}},
    )
    query.first.return_value = job
    return client, job, query


@pytest.mark.parametrize("endpoint", ENDPOINTS)
@pytest.mark.parametrize("status", ["queued", "processing", "failed"])
@pytest.mark.parametrize("with_results", [False, True])
def test_unfinished_status_precedes_result_availability(job_client, endpoint, status, with_results):
    client, job, _ = job_client
    job.status = status
    if not with_results:
        job.player_result = job.crowd_result = None
    response = client.get(f"/api/{endpoint}/{JOB_ID}")
    assert response.status_code == 409
    assert response.json() == {"detail": "Analysis is not complete"}


@pytest.mark.parametrize("endpoint", ENDPOINTS)
@pytest.mark.parametrize("role", ["user", "admin"])
def test_missing_job_and_ownership_query(job_client, endpoint, role):
    client, _, query = job_client
    app.dependency_overrides[get_current_user] = lambda: {"sub": USER_ID, "role": role}
    query.first.return_value = None
    response = client.get(f"/api/{endpoint}/{JOB_ID}")
    assert response.status_code == 404
    assert response.json() == {"detail": "Job not found"}
    filters = [call.args[0] for call in query.filter.call_args_list]
    assert filters[0].left.name == "job_id"
    assert filters[0].right.value == JOB_ID
    if role == "user":
        assert len(filters) == 2
        assert filters[1].left.name == "user_id"
        assert filters[1].right.value == USER_ID
    else:
        assert len(filters) == 1


@pytest.mark.parametrize("endpoint", ENDPOINTS)
@pytest.mark.parametrize("status", ["done", "partial"])
@pytest.mark.parametrize("missing", [None, {}])
def test_missing_results(job_client, endpoint, status, missing):
    client, job, _ = job_client
    job.status = status
    job.player_result = job.crowd_result = missing
    response = client.get(f"/api/{endpoint}/{JOB_ID}")
    assert response.status_code == 404
    assert response.json() == {"detail": UNAVAILABLE[endpoint]}


@pytest.mark.parametrize("endpoint", ENDPOINTS)
@pytest.mark.parametrize("status", ["done", "partial"])
def test_success_including_zero_detections(job_client, endpoint, status):
    client, job, _ = job_client
    job.status = status
    response = client.get(f"/api/{endpoint}/{JOB_ID}")
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["job_id"] == JOB_ID
    assert body["status"] == status
    assert body["created_at"] and body["updated_at"]
    if endpoint == "analytics":
        assert body["player"]["tracking"]["unique_track_ids"] == 0
        assert "unique_player_ids" not in body["player"]["tracking"]
    if endpoint == "player-tracking":
        assert body["player"] == {"tracking_results": []}


@pytest.mark.parametrize("endpoint", ["analysis", "analytics"])
@pytest.mark.parametrize("missing_component", ["player", "crowd"])
def test_partial_job_preserves_available_component(job_client, endpoint, missing_component):
    client, job, _ = job_client
    job.status = "partial"
    job.error = "One component failed"
    setattr(job, f"{missing_component}_result", None)
    response = client.get(f"/api/{endpoint}/{JOB_ID}")
    assert response.status_code == 200, response.text
    body = response.json()
    assert body[missing_component] is None
    available = "crowd" if missing_component == "player" else "player"
    assert body[available] is not None
    assert body["error"] == job.error


@pytest.mark.parametrize("player_result", [None, {}, {"tracking": {}}, {"movement": {"metric_mode": "pixel"}}])
def test_other_results_do_not_satisfy_tracking(job_client, player_result):
    client, job, _ = job_client
    job.player_result = player_result
    response = client.get(f"/api/player-tracking/{JOB_ID}")
    assert response.status_code == 404
    assert response.json() == {"detail": UNAVAILABLE["player-tracking"]}


def test_player_results_do_not_satisfy_crowd(job_client):
    client, job, _ = job_client
    job.crowd_result = None
    response = client.get(f"/api/crowd/{JOB_ID}")
    assert response.status_code == 404
    assert response.json() == {"detail": UNAVAILABLE["crowd"]}


def test_tracking_summary_aggregates_repeated_tracks(job_client):
    client, job, _ = job_client
    job.player_result = {"tracking": {"tracking_results": [
        {"players": [{"player_id": 1, "team_name": "A", "confidence": 0.8}]},
        {"players": [
            {"player_id": 1, "team_name": "A", "confidence": 0.6},
            {"player_id": 2, "team_name": "B"},
        ]},
    ]}}
    response = client.get(f"/api/analytics/{JOB_ID}")
    assert response.status_code == 200, response.text
    assert response.json()["player"]["tracking"] == {
        "frames_with_tracking": 2, "unique_track_ids": 2,
        "total_player_detections": 3, "average_players_per_frame": 1.5,
        "peak_players_in_frame": 2, "average_detection_confidence": 0.7,
        "team_detection_counts": {"A": 2, "B": 1},
    }


@pytest.mark.parametrize("endpoint", ENDPOINTS)
def test_real_auth_dependency_rejects_missing_credentials(client, endpoint):
    response = client.get(f"/api/{endpoint}/{JOB_ID}")
    assert response.status_code in (401, 403)


@pytest.mark.parametrize("endpoint,model", [
    ("analysis", "AnalysisResponse"), ("analytics", "AnalyticsResponse"),
    ("crowd", "CrowdResponse"), ("player-tracking", "PlayerTrackingResponse"),
])
def test_generated_openapi_response_contract(client, endpoint, model):
    response = client.get("/openapi.json")
    assert response.status_code == 200
    document = response.json()
    operation = document["paths"][f"/api/{endpoint}/{{job_id}}"]["get"]
    assert operation["summary"] and operation["description"]
    assert operation["security"]
    success = operation["responses"]["200"]["content"]["application/json"]
    assert success["schema"]["$ref"] == f"#/components/schemas/{model}"
    for status, detail in [("404", "Job not found"), ("409", "Analysis is not complete")]:
        error = operation["responses"][status]
        media = error["content"]["application/json"]
        assert media["schema"]["$ref"] == "#/components/schemas/AnalysisErrorResponse"
        assert media["example"] == {"detail": detail}
        assert error["description"]
    schema = document["components"]["schemas"]["AnalysisErrorResponse"]
    assert schema["required"] == ["detail"]
    assert schema["properties"]["detail"]["type"] == "string"


def test_swagger_ui_is_available(client):
    response = client.get("/docs")
    assert response.status_code == 200
    assert "/openapi.json" in response.text


@pytest.fixture
def service_player():
    """Representative values in the service e8ef6df output shapes (not ML inference)."""
    return {
        "tracking": {
            "video_info": {"duration": 2.0, "fps": 25, "total_frames": 50,
                           "resolution": [1920, 1080]},
            "tracking_results": [{
                "frame_number": 1, "timestamp": 0.0,
                "players": [{
                    "player_id": 7, "team_id": 0, "team_name": "PLAYER",
                    "bbox": {"x1": 10, "y1": 20, "x2": 30, "y2": 60},
                    "center": {"x": 20, "y": 40}, "confidence": 0.85,
                    "width": 20, "height": 40, "future_detection": {"ok": True},
                }],
            }, {"frame_number": 2, "timestamp": 0.04, "players": []}],
            "video_url": "/outputs/tracking.mp4",
        },
        "jersey_color": {
            "status": "success", "players_by_cluster": {"7": "Cluster_1"},
            "video_url": "/outputs/jersey.mp4", "csv_url": "/outputs/jersey.csv",
        },
        "formation": {"status": "success", "video_url": "/outputs/formation.mp4"},
        "tackle": {"status": "success", "events": [{
            "event_id": 1, "event_type": "multi_player_tackle",
            "start_frame": 1, "end_frame": 2, "start_time_s": 0.0,
            "end_time_s": 0.04, "duration_frames": 2, "players_involved": 3,
            "cluster_score": 6.0, "confidence": 0.4,
            "bounding_box": {"x_min": 10, "y_min": 20, "x_max": 60, "y_max": 80},
        }], "csv_url": "/outputs/tackles.csv"},
        "movement": {
            "status": "success", "metric_mode": "pixel_estimate",
            "calibration_available": False,
            "movement_metrics": {"metric_mode": "pixel_estimate",
                                 "calibration_available": False, "exported_tracks": 1},
            "metrics_csv_url": "/outputs/metrics.csv", "video_url": "/outputs/movement.mp4",
        },
        "status": "done", "video_id": "a" * 64, "processing_seconds": 2.5,
        "players": [{
            "track_id": 7, "role": "PLAYER", "team": "Cluster_1",
            "player_uid": None, "jumper_number": None, "first_seen_s": 0.0,
            "last_seen_s": 0.04, "distance_m": 0.0, "avg_speed_kmh": 0.0,
            "max_speed_kmh": None, "max_accel_mps2": None, "workload_score": 0.0,
            "fatigue_risk": "Low", "zone": None, "reviewed": False,
        }],
        "workload": {"status": "success", "heatmaps_url": None},
        "errors": {}, "future_component": {"value": 42},
    }


@pytest.mark.parametrize("path", ["api/analysis", "jobs", "status"])
@pytest.mark.parametrize("track_fields", [
    pytest.param({}, id="null-track-fields"),
    pytest.param({
        "player_uid": "player-42", "jumper_number": 17,
        "max_accel_mps2": 3.75, "zone": "forward_50",
    }, id="populated-track-fields"),
])
def test_nested_service_results_survive_public_responses(
    job_client, service_player, path, track_fields
):
    client, job, _ = job_client
    service_player["players"][0].update(track_fields)
    job.player_result = service_player
    response = client.get(f"/{path}/{JOB_ID}")
    assert response.status_code == 200, response.text
    body = response.json()
    player = body["player"] if path == "api/analysis" else body["results"]["player"]
    assert player["video_id"] == "a" * 64
    assert player["future_component"] == {"value": 42}
    assert player["players"] == service_player["players"]
    detection = player["tracking"]["tracking_results"][0]["players"][0]
    assert detection["bbox"] == {"x1": 10, "y1": 20, "x2": 30, "y2": 60}
    assert detection["future_detection"] == {"ok": True}
    assert player["movement"]["calibration_available"] is False
    assert player["movement"]["movement_metrics"]["exported_tracks"] == 1
    assert player["tackle"]["events"] == service_player["tackle"]["events"]
    assert player["tracking"]["video_url"].startswith("http")


def test_tracking_response_preserves_sparse_payload_and_relative_url(job_client, service_player):
    client, job, _ = job_client
    job.player_result = service_player
    response = client.get(f"/api/player-tracking/{JOB_ID}")
    assert response.status_code == 200, response.text
    assert response.json()["player"] == service_player["tracking"]


def test_typed_analytics_preserves_events_and_calibration(job_client, service_player):
    client, job, _ = job_client
    job.player_result = service_player
    response = client.get(f"/api/analytics/{JOB_ID}")
    assert response.status_code == 200, response.text
    player = response.json()["player"]
    assert player["video"] == service_player["tracking"]["video_info"]
    assert player["tracking"]["unique_track_ids"] == 1
    assert player["formation"] == {"count": 0, "data": []}
    assert player["tackles"] == {"count": 1, "data": service_player["tackle"]["events"]}
    assert player["movement"] == {"metric_mode": "pixel_estimate",
                                  "calibration_available": False, "exported_tracks": 1}


@pytest.mark.parametrize("events,expected", [(None, 1), ([], 0)])
def test_tackle_legacy_fallback_does_not_override_explicit_empty_events(job_client, events, expected):
    client, job, _ = job_client
    job.player_result = {"tackle": {"events": events, "tackles": [{"event_id": 9}]}}
    response = client.get(f"/api/analytics/{JOB_ID}")
    assert response.status_code == 200, response.text
    assert response.json()["player"]["tackles"]["count"] == expected


@pytest.mark.parametrize("tracking", [{"tracking_results": None}, {"video_info": {}}])
def test_tracking_accepts_missing_or_null_nested_results(job_client, tracking):
    client, job, _ = job_client
    job.player_result = {"tracking": tracking}
    response = client.get(f"/api/player-tracking/{JOB_ID}")
    assert response.status_code == 200, response.text
    assert response.json()["player"] == tracking


def test_partial_components_do_not_become_zero_or_empty_lists(job_client):
    client, job, _ = job_client
    job.status = "partial"
    job.player_result = {"movement": None, "players": [{"track_id": 7}],
                         "errors": {"movement": "stage failed"}}
    response = client.get(f"/api/analysis/{JOB_ID}")
    assert response.status_code == 200, response.text
    player = response.json()["player"]
    assert player["movement"] is None
    assert player["players"] == [{"track_id": 7}]
    assert player["errors"] == {"movement": "stage failed"}
    assert "tracking" not in player


def test_legacy_movement_and_jersey_shapes_round_trip():
    payload = {
        "movement": {
            "fps": 25.0, "resolution": {"width": 1920, "height": 1080},
            "player_classes": [0], "jersey_clustering": {
                "enabled": True, "status": "ok", "requested_clusters": 3,
                "actual_clusters": 1, "eligible_tracks": 1, "cluster_counts": {"0": 1},
                "feature_names": ["median_hue"],
            },
            "tracks": {"7": {"track_id": 7, "representative_jersey_feature": [0.2],
                             "frames": [{"frame_index": 0, "time_sec": 0.0,
                                         "bbox": [1, 2, 3, 4], "center": [2, 3],
                                         "ground_point": None, "cluster_id": None}]}},
        },
        "jersey_color": {"tracking_results": [{"frame_number": 1, "players": [
            {"player_id": 7, "cluster_id": 0, "cluster_label": "Cluster_0",
             "center": {"x": 2, "y": 4}, "bbox": {"x1": 1, "y1": 2, "x2": 3, "y2": 4}}
        ]}]},
        "formation": {"formations": [{"legacy": [1, "unknown shape"]}]},
    }
    model = PlayerAnalysisResults.model_validate(payload)
    assert model.model_dump(mode="json", exclude_unset=True) == payload


@pytest.mark.parametrize("payload", [
    {"tracking": {"tracking_results": [{"players": [{"bbox": "not a box"}]}]}},
    {"movement": {"movement_metrics": {"exported_tracks": "not a count"}}},
    {"tackle": {"events": [{"bounding_box": {"x_min": "not a number"}}]}},
    {"players": [{"track_id": 7, "avg_speed_kmh": "not a speed"}]},
])
def test_known_nested_fields_are_validated(payload):
    with pytest.raises(ValidationError):
        PlayerAnalysisResults.model_validate(payload)


def test_openapi_exposes_shared_nested_models(client):
    schemas = client.get("/openapi.json").json()["components"]["schemas"]

    def non_null(field):
        return next(item for item in field["anyOf"] if item.get("type") != "null")

    for name in ("AnalysisResponse", "JobResults"):
        assert non_null(schemas[name]["properties"]["player"])["$ref"].endswith("/PlayerAnalysisResults")
    assert schemas["PlayerTrackingResponse"]["properties"]["player"]["$ref"].endswith("/TrackingResult")
    assert non_null(schemas["TrackingResult"]["properties"]["tracking_results"])["items"]["$ref"].endswith("/TrackingFrame")
    assert non_null(schemas["TrackingFrame"]["properties"]["players"])["items"]["$ref"].endswith("/PlayerDetection")
    assert schemas["TackleSummary"]["properties"]["data"]["items"]["$ref"].endswith("/TackleEvent")
    assert non_null(schemas["MovementMetrics"]["properties"]["exported_tracks"])["type"] == "integer"
    assert schemas["PlayerAnalyticsSummary"]["properties"]["video"]["$ref"].endswith("/VideoInfo")
    assert non_null(schemas["AnalysisResponse"]["properties"]["crowd"])["$ref"].endswith("/CrowdResult")
    assert schemas["PlayerAnalysisResults"]["additionalProperties"] is True
    for name in ("AnalysisResponse", "AnalyticsResponse"):
        assert {"player", "crowd", "error"} <= set(schemas[name]["required"])
        assert schemas[name]["properties"]["status"]["enum"] == ["done", "partial"]
