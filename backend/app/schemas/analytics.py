"""Public response models for the job-based analysis endpoints."""

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, JsonValue

from app.schemas.jobs import CrowdDensityExtremes, CrowdResult
from app.schemas.player_results import (
    PlayerAnalysisResults,
    TackleEvent,
    TrackingResult,
    VideoInfo,
)


class AnalysisErrorResponse(BaseModel):
    detail: str


class ResultEnvelope(BaseModel):
    job_id: UUID
    status: Literal["done", "partial"]
    created_at: datetime
    updated_at: datetime


class AnalysisResponse(ResultEnvelope):
    player: PlayerAnalysisResults | None
    crowd: CrowdResult | None
    error: str | None


class TrackingSummary(BaseModel):
    frames_with_tracking: int
    unique_track_ids: int
    total_player_detections: int
    average_players_per_frame: float
    peak_players_in_frame: int
    average_detection_confidence: float | None
    team_detection_counts: dict[str, int]


class FormationSummary(BaseModel):
    count: int
    data: list[JsonValue] = Field(
        description="Legacy passthrough. Current service returns an overlay only; "
        "no structured formation-event contract is defined."
    )


class TackleSummary(BaseModel):
    count: int
    data: list[TackleEvent]


class MovementSummary(BaseModel):
    metric_mode: str | None
    calibration_available: bool | None
    exported_tracks: int | None


class PlayerAnalyticsSummary(BaseModel):
    video: VideoInfo
    tracking: TrackingSummary
    formation: FormationSummary
    tackles: TackleSummary
    movement: MovementSummary


class PeakCrowdFrameSummary(BaseModel):
    frame_id: int | None
    timestamp: float | None
    person_count: int | None


class CrowdAnalyticSummary(BaseModel):
    total_frames_processed: int | None
    peak_person_count: int | None
    crowd_state: str | None
    highest_density_zone: str | None
    highest_risk_zone: str | None
    peak_crowd_frame: PeakCrowdFrameSummary
    density_extremes: CrowdDensityExtremes


class AnalyticsResponse(ResultEnvelope):
    player: PlayerAnalyticsSummary | None
    crowd: CrowdAnalyticSummary | None
    error: str | None


class PlayerTrackingResponse(ResultEnvelope):
    player: TrackingResult
