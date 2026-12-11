from datetime import datetime
from types import SimpleNamespace
from unittest.mock import MagicMock

from app.main import app
from app.auth.dependencies import get_current_user
from app.services.job_manager import (
    INTERRUPTED_REASON,
    MAX_RETRIES,
    recover_interrupted_jobs,
    video_file_exists,
)


JOB_ID = "11111111-1111-1111-1111-111111111111"


def override_get_current_user():
    return {"sub": "test_user", "role": "admin"}

# Crearte a fake job
def make_job(**overrides):
    now = datetime.utcnow()

    job = SimpleNamespace(
        job_id=JOB_ID,
        user_id="test_user",
        status="processing",
        retry_count=0,
        progress=40,
        video_path="uploads/test.mp4",
        player_result=None,
        crowd_result=None,
        started_at=now,
        completed_at=None,
        failure_reason=None,
        error=None,
        created_at=now,
        updated_at=now,
    )

    for key, value in overrides.items():
        setattr(job, key, value)

    return job


def make_db(jobs):
    db = MagicMock()
    db.query.return_value.filter.return_value.all.return_value = jobs
    return db


# Pretend the video is true or has been deletd 

def test_video_file_exists_true(monkeypatch):
    monkeypatch.setattr("os.path.exists", lambda _: True)
    assert video_file_exists(make_job())


def test_video_file_exists_false_when_file_deleted(monkeypatch):
    monkeypatch.setattr("os.path.exists", lambda _: False)
    assert not video_file_exists(make_job())


def test_video_file_exists_false_when_no_path():
    assert not video_file_exists(make_job(video_path=None))


# Recover-Interuppted-Jobs 

def test_recover_resumes_job_with_video(monkeypatch):
    monkeypatch.setattr("os.path.exists", lambda _: True)
    job = make_job()
    db = make_db([job])

    resumed = recover_interrupted_jobs(db)

    assert resumed == [JOB_ID]
    assert job.status == "processing"
    assert job.retry_count == 1
    assert job.progress == 0
    db.commit.assert_called_once()


def test_recover_fails_job_when_video_missing(monkeypatch):
    monkeypatch.setattr("os.path.exists", lambda _: False)
    job = make_job()
    db = make_db([job])

    resumed = recover_interrupted_jobs(db)

    assert resumed == []
    assert job.status == "failed"
    assert job.failure_reason == INTERRUPTED_REASON
    db.commit.assert_called_once()


def test_recover_fails_job_when_retry_limit_reached(monkeypatch):
    monkeypatch.setattr("os.path.exists", lambda _: True)
    job = make_job(retry_count=MAX_RETRIES)
    db = make_db([job])

    resumed = recover_interrupted_jobs(db)

    assert resumed == []
    assert job.status == "failed"
    assert job.retry_count == MAX_RETRIES


def test_recover_with_no_interrupted_jobs():
    db = make_db([])

    assert recover_interrupted_jobs(db) == []
    db.commit.assert_called_once()


# Routes: Video deleted from disk

def test_retry_returns_409_when_video_deleted(client, mock_db, monkeypatch):
    app.dependency_overrides[get_current_user] = override_get_current_user
    job = make_job(status="partial", crowd_result={"crowd": 50})
    mock_db.query.return_value.filter.return_value.first.return_value = job
    monkeypatch.setattr("os.path.exists", lambda _: False)

    response = client.post(f"/jobs/{JOB_ID}/retry")

    assert response.status_code == 409
    assert job.retry_count == 0


def test_recover_returns_409_when_video_deleted(client, mock_db, monkeypatch):
    app.dependency_overrides[get_current_user] = override_get_current_user
    job = make_job(status="partial", crowd_result={"crowd": 50})
    mock_db.query.return_value.filter.return_value.first.return_value = job
    monkeypatch.setattr("os.path.exists", lambda _: False)

    response = client.post(f"/jobs/{JOB_ID}/recover")

    assert response.status_code == 409
    assert job.retry_count == 0