from app.main import app
from datetime import datetime, timezone
from app.auth.dependencies import get_current_user
from app.routes.upload import get_video_metadata
import cv2


def override_get_current_user():
    return {"sub": "test_user", "role": "admin"}


async def fake_process_video(job_id, file_path):
    return "11111111-1111-1111-1111-111111111111"


def test_upload_valid_file(client, monkeypatch, mock_db):
    app.dependency_overrides[get_current_user] = override_get_current_user
    monkeypatch.setattr("app.routes.upload.process_video", fake_process_video)

    def fake_get_video_metadata(file_path):
        return {
            "width": 1920,
            "height": 1080,
            "resolution": "1920x1080",
            "fps": 30.0,
            "duration": 10.0,
        }

    monkeypatch.setattr("app.routes.upload.get_video_metadata", fake_get_video_metadata)

    def fake_refresh(job):
        job.job_id = "11111111-1111-1111-1111-111111111111"
        job.created_at = datetime.now(timezone.utc)

    mock_db.refresh.side_effect = fake_refresh

    valid_mp4_header = b"\x00\x00\x00\x18ftypisom"

    response = client.post(
        "/upload",
        files={"file": ("test.mp4", valid_mp4_header, "video/mp4")}
    )

    assert response.status_code == 200
    assert response.json()["job_id"] == "11111111-1111-1111-1111-111111111111"
    assert response.json()["status"] == "processing"


def test_upload_too_large(client, monkeypatch):
    app.dependency_overrides[get_current_user] = override_get_current_user
    monkeypatch.setattr("app.routes.upload.MAX_UPLOAD_SIZE_BYTES", 16)

    response = client.post(
        "/upload",
        files={"file": ("test.mp4", b"\x00\x00\x00\x18ftypisom" + b"0" * 32, "video/mp4")}
    )

    assert response.status_code == 413


def test_upload_invalid_file_header(client):
    app.dependency_overrides[get_current_user] = override_get_current_user

    response = client.post(
        "/upload",
        files={"file": ("test.mp4", b"not a real mp4 file", "video/mp4")}
    )

    assert response.status_code == 400
    assert "invalid .mp4 file header" in response.json()["detail"].lower()


def test_upload_invalid_avi_header(client):
    app.dependency_overrides[get_current_user] = override_get_current_user

    response = client.post(
        "/upload",
        files={"file": ("test.avi", b"not a real avi file", "video/x-msvideo")}
    )

    assert response.status_code == 400
    assert "invalid .avi file header" in response.json()["detail"].lower()


def test_upload_invalid_mov_header(client):
    app.dependency_overrides[get_current_user] = override_get_current_user

    response = client.post(
        "/upload",
        files={"file": ("test.mov", b"not a real mov file", "video/quicktime")}
    )

    assert response.status_code == 400
    assert "invalid .mov file header" in response.json()["detail"].lower()


def test_upload_invalid_file_type(client):
    app.dependency_overrides[get_current_user] = override_get_current_user

    response = client.post(
        "/upload",
        files={"file": ("text.txt", b"dummy,data", "text/plain")}
    )

    assert response.status_code == 400
    assert "invalid" in str(response.json()).lower()


def test_missing_file(client):
    app.dependency_overrides[get_current_user] = override_get_current_user

    response = client.post("/upload", files={})

    assert response.status_code == 422
    assert "file" in str(response.json())


def test_upload_invalid_mime_type(client):
    app.dependency_overrides[get_current_user] = override_get_current_user

    response = client.post(
        "/upload",
        files={"file": ("test.mp4", b"fake video content", "text/plain")}
    )

    assert response.status_code == 400
    assert "Invalid video format" in response.json()["detail"]


def test_get_video_metadata(monkeypatch):
    class FakeVideo:
        def isOpened(self):
            return True

        def get(self, property_id):
            values = {
                cv2.CAP_PROP_FRAME_WIDTH: 1920,
                cv2.CAP_PROP_FRAME_HEIGHT: 1080,
                cv2.CAP_PROP_FPS: 30,
                cv2.CAP_PROP_FRAME_COUNT: 300,
            }
            return values.get(property_id, 0)

        def release(self):
            pass

    monkeypatch.setattr(
        "app.routes.upload.cv2.VideoCapture",
        lambda file_path: FakeVideo(),
    )

    metadata = get_video_metadata("test.mp4")

    assert metadata["width"] == 1920
    assert metadata["height"] == 1080
    assert metadata["resolution"] == "1920x1080"
    assert metadata["fps"] == 30
    assert metadata["duration"] == 10


def test_job_model_has_lifecycle_fields():
    # upload.py creates jobs with these fields; if a column goes missing
    # every real upload fails with a 500.
    from app.models import Job

    job = Job(
        status="processing",
        progress=25,
        retry_count=0,
        started_at=datetime.now(timezone.utc),
        completed_at=None,
        failure_reason=None,
    )

    assert job.progress == 25
