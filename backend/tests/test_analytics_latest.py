from datetime import datetime, timezone
from types import SimpleNamespace

from app.main import app
from app.auth.dependencies import get_current_user

JOB_ID = "11111111-1111-1111-1111-111111111111"

CROWD_RESULT = {
    "summary": {"peak_person_count": 120, "crowd_state": "busy"},
    "peak_crowd_frame": {"frame_id": 42, "timestamp": 1.4, "person_count": 120},
}


# Admin users skip the per-user filter, so the query chain is
# db.query().filter(status).order_by().first()
def as_admin():
    return {"sub": "test_user", "role": "admin"}


def make_job(crowd_result=None, player_result=None):
    now = datetime.now(timezone.utc)
    return SimpleNamespace(
        job_id=JOB_ID,
        status="done",
        user_id="test_user",
        player_result=player_result,
        crowd_result=crowd_result,
        error=None,
        created_at=now,
        updated_at=now,
    )


def set_latest_job(mock_db, job):
    mock_db.query.return_value.filter.return_value.order_by.return_value.first.return_value = job


def test_latest_analytics_returns_newest_job(client, mock_db):
    app.dependency_overrides[get_current_user] = as_admin
    set_latest_job(mock_db, make_job(crowd_result=CROWD_RESULT))

    response = client.get("/api/analytics/latest")

    assert response.status_code == 200
    data = response.json()
    assert data["job_id"] == JOB_ID
    assert data["crowd"]["peak_person_count"] == 120


def test_latest_analytics_404_when_no_jobs(client, mock_db):
    app.dependency_overrides[get_current_user] = as_admin
    set_latest_job(mock_db, None)

    response = client.get("/api/analytics/latest")

    assert response.status_code == 404


def test_latest_crowd_returns_crowd_result(client, mock_db):
    app.dependency_overrides[get_current_user] = as_admin
    set_latest_job(mock_db, make_job(crowd_result=CROWD_RESULT))

    response = client.get("/api/crowd/latest")

    assert response.status_code == 200
    data = response.json()
    assert data["job_id"] == JOB_ID
    assert data["crowd"]["peak_crowd_frame"]["person_count"] == 120


def test_latest_crowd_404_when_job_has_no_crowd_result(client, mock_db):
    app.dependency_overrides[get_current_user] = as_admin
    set_latest_job(mock_db, make_job(crowd_result=None))

    response = client.get("/api/crowd/latest")

    assert response.status_code == 404