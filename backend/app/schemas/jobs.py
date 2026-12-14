from datetime import datetime
from typing import Dict, List, Optional
from uuid import UUID

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    field_serializer
)

from app.schemas.player_results import PlayerAnalysisResults


class UploadResponse(BaseModel):
    job_id: UUID
    status: str
    created_at: datetime

    @field_serializer("job_id")
    def serialize_uuid(
        self,
        value: UUID
    ) -> str:
        return str(value)


class JobSummary(BaseModel):
    model_config = ConfigDict(
        from_attributes=True
    )

    job_id: UUID
    status: str

    retry_count: int = 0
    progress: int = 0

    created_at: datetime
    updated_at: datetime

    @field_serializer("job_id")
    def serialize_uuid(
        self,
        value: UUID
    ) -> str:
        return str(value)


class CrowdSummary(BaseModel):
    total_frames_processed: Optional[int] = None
    peak_person_count: Optional[int] = None
    crowd_state: Optional[str] = None
    highest_density_zone: Optional[str] = None
    highest_risk_zone: Optional[str] = None


class CrowdPeakFrame(BaseModel):
    frame_id: Optional[int] = None
    timestamp: Optional[float] = None
    person_count: Optional[int] = None
    people_annotated_frame_path: Optional[str] = None
    annotated_frame_path: Optional[str] = None


class CrowdVisual(BaseModel):
    image_path: Optional[str] = None


class CrowdAnomalyVisual(BaseModel):
    event_type: Optional[str] = None
    image_path: Optional[str] = None


class CrowdDensityZone(BaseModel):
    zone_id: Optional[str] = None
    person_count: Optional[int] = None
    density: Optional[float] = None
    risk_level: Optional[str] = None
    flagged: Optional[bool] = None


class CrowdDensityExtremes(BaseModel):
    highest_density_zone: Optional[CrowdDensityZone] = None
    lowest_density_zone: Optional[CrowdDensityZone] = None


class CrowdResult(BaseModel):
    video_id: Optional[str] = None
    summary: Optional[CrowdSummary] = None
    peak_crowd_frame: Optional[CrowdPeakFrame] = None
    anomaly_visual: Optional[CrowdAnomalyVisual] = None
    heatmap: Optional[CrowdVisual] = None
    time_series_chart: Optional[CrowdVisual] = None
    density_extremes: Optional[CrowdDensityExtremes] = None


class JobResults(BaseModel):
    player: Optional[PlayerAnalysisResults] = None
    crowd: Optional[CrowdResult] = None


class JobErrors(BaseModel):
    player: Optional[str] = None
    crowd: Optional[str] = None


class JobStatusResponse(BaseModel):
    job_id: UUID
    status: str

    health: str

    progress: int = 0
    retry_count: int = 0

    failed_components: List[str] = Field(
        default_factory=list
    )

    component_status: Dict[str, str] = Field(
        default_factory=dict
    )

    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None

    processing_time: Optional[float] = None
    failure_reason: Optional[str] = None

    results: Optional[JobResults] = None
    error: Optional[str] = None

    @field_serializer("job_id")
    def serialize_uuid(
        self,
        value: UUID
    ) -> str:
        return str(value)


class JobRecoveryResponse(BaseModel):
    job_id: UUID
    status: str
    health: str
    retry_count: int

    @field_serializer("job_id")
    def serialize_uuid(
        self,
        value: UUID
    ) -> str:
        return str(value)


class JobDetail(BaseModel):
    model_config = ConfigDict(
        from_attributes=True
    )

    job_id: UUID
    status: str

    retry_count: int = 0
    progress: int = 0

    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None

    processing_time: Optional[float] = None
    failure_reason: Optional[str] = None

    health: Optional[str] = None

    failed_components: List[str] = Field(
        default_factory=list
    )

    component_status: Dict[str, str] = Field(
        default_factory=dict
    )

    created_at: datetime
    updated_at: datetime

    results: Optional[JobResults] = None
    errors: Optional[JobErrors] = None

    @field_serializer("job_id")
    def serialize_uuid(
        self,
        value: UUID
    ) -> str:
        return str(value)


class JobListResponse(BaseModel):
    total: int
    page: int
    limit: int
    jobs: List[JobSummary]
    

class CrowdResponse(BaseModel):
    job_id: UUID
    status: str
    created_at: datetime
    updated_at: datetime
    crowd: CrowdResult

    @field_serializer("job_id")
    def serialize_uuid(
        self,
        value: UUID
    ) -> str:
        return str(value)
