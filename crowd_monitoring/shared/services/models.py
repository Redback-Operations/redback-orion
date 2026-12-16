"""Pydantic models for FastAPI request and response schemas."""

from pydantic import BaseModel, Field
from typing import Literal, Optional


class BoundingBoxDetection(BaseModel):
    bbox: list[int] = Field(..., examples=[[100, 50, 160, 180]])
    confidence: float = Field(..., examples=[0.93])


class DetectionFrame(BaseModel):
    frame_id: int = Field(..., examples=[1])
    timestamp: float = Field(..., examples=[0.04])
    frame_path: Optional[str] = Field(default=None, examples=["video_processing/output/frames/frame_0001.jpg"])
    annotated_frame_path: Optional[str] = Field(
        default=None,
        examples=["crowd_detection_output/people_detection_results/frame_0001.jpg"],
    )
    face_annotated_frame_path: Optional[str] = Field(
        default=None,
        examples=["crowd_detection_output/face_detection_results/frame_0001.jpg"],
    )
    people_annotated_frame_path: Optional[str] = Field(
        default=None,
        examples=["crowd_detection_output/people_detection_results/frame_0001.jpg"],
    )
    person_count: int = Field(..., examples=[2])
    face_count: Optional[int] = Field(default=None, examples=[1])
    face_detections: list[BoundingBoxDetection] = Field(default_factory=list)
    people_detections: list[BoundingBoxDetection] = Field(default_factory=list)


class BehaviourFrameInput(BaseModel):
    frame_id: int = Field(..., examples=[1])
    timestamp: float = Field(..., examples=[0.04])
    people_annotated_frame_path: str = Field(
        ...,
        examples=["crowd_detection_output/people_detection_results/frame_0001.jpg"],
    )
    face_detections: list[BoundingBoxDetection] = Field(default_factory=list)
    people_detections: list[BoundingBoxDetection] = Field(default_factory=list)


class ZoneDensity(BaseModel):
    zone_id: str = Field(..., examples=["A1"])
    person_count: int = Field(..., examples=[8])
    density: float = Field(..., examples=[0.72])


class HeatmapResult(BaseModel):
    image_path: str = Field(..., examples=["output/heatmap_match_01.png"])


class ChartAsset(BaseModel):
    image_path: str = Field(..., examples=["analytics_output/charts/match_01_crowd_activity_chart.png"])


class SummaryMetrics(BaseModel):
    total_frames_processed: int = Field(..., examples=[65])
    peak_person_count: int = Field(..., examples=[68])
    crowd_state: str = Field(..., examples=["increasing_density"])
    highest_density_zone: Optional[str] = Field(default=None, examples=["A1"])
    highest_risk_zone: Optional[str] = Field(default=None, examples=["A1"])


class PeakCrowdFrame(BaseModel):
    frame_id: int = Field(..., examples=[18])
    timestamp: float = Field(..., examples=[12.4])
    person_count: int = Field(..., examples=[68])
    people_annotated_frame_path: Optional[str] = Field(
        default=None,
        examples=["crowd_detection_output/people_detection_results/frame_0018.jpg"],
    )


class AnomalyVisual(BaseModel):
    event_type: str = Field(..., examples=["sudden_movement"])
    image_path: str = Field(..., examples=["crowd_behaviour_analytics/output/running_frames/motion_frame_0008.jpg"])


class ZoneInsight(BaseModel):
    zone_id: str = Field(..., examples=["A1"])
    person_count: int = Field(..., examples=[20])
    density: float = Field(..., examples=[0.82])
    risk_level: str = Field(..., examples=["high"])
    flagged: bool = Field(..., examples=[True])


class DensityExtremes(BaseModel):
    highest_density_zone: dict | ZoneInsight = Field(default_factory=dict)
    lowest_density_zone: dict | ZoneInsight = Field(default_factory=dict)


class RiskZone(BaseModel):
    zone_id: str = Field(..., examples=["A1"])
    risk_level: str = Field(..., examples=["high"])
    flagged: bool = Field(..., examples=[True])


class TrackSummary(BaseModel):
    track_id: int = Field(..., examples=[1])
    history_length: int = Field(..., examples=[4])
    avg_speed: float = Field(..., examples=[8.4])
    max_speed: float = Field(..., examples=[12.6])
    avg_normalized_speed: float = Field(..., examples=[0.42])
    max_normalized_speed: float = Field(..., examples=[0.88])
    normalized_displacement: float = Field(default=0.0, examples=[1.24])
    normalized_anchor_displacement: float = Field(default=0.0, examples=[0.64])
    height_variation: float = Field(default=0.0, examples=[0.08])
    avg_aspect_ratio: float = Field(default=0.0, examples=[0.42])
    max_aspect_ratio: float = Field(default=0.0, examples=[0.55])
    is_stationary: bool = Field(..., examples=[False])
    is_walking: bool = Field(..., examples=[True])
    is_running: bool = Field(..., examples=[False])
    movement_state: str = Field(..., examples=["walking"])


class TrackingSummary(BaseModel):
    track_count: int = Field(..., examples=[3])
    stationary_track_count: int = Field(..., examples=[1])
    stationary_track_ids: list[int] = Field(default_factory=list, examples=[[3]])
    walking_track_count: int = Field(..., examples=[1])
    walking_track_ids: list[int] = Field(default_factory=list, examples=[[2]])
    running_track_count: int = Field(..., examples=[1])
    running_track_ids: list[int] = Field(default_factory=list, examples=[[1]])
    tracks: list[TrackSummary] = Field(default_factory=list)


class AnomalyTrackScore(BaseModel):
    track_id: int = Field(..., examples=[1])
    history_length: int = Field(..., examples=[4])
    avg_speed: float = Field(..., examples=[8.4])
    avg_normalized_speed: float = Field(..., examples=[0.42])
    max_normalized_speed: float = Field(..., examples=[0.88])
    normalized_displacement: float = Field(..., examples=[1.24])
    anomaly_score: float = Field(..., examples=[0.2174])
    is_anomaly: bool = Field(..., examples=[True])


class AnomalyModelSummary(BaseModel):
    model_enabled: bool = Field(..., examples=[True])
    anomaly_track_ids: list[int] = Field(default_factory=list, examples=[[1]])
    running_track_ids: list[int] = Field(default_factory=list, examples=[[1]])
    anomaly_count: int = Field(..., examples=[1])
    track_scores: list[AnomalyTrackScore] = Field(default_factory=list)


class VisionMetrics(BaseModel):
    vision_enabled: bool = Field(..., examples=[True])
    avg_motion_magnitude: float = Field(..., examples=[0.84])
    peak_motion_magnitude: float = Field(..., examples=[1.27])
    reverse_flow_ratio: float = Field(..., examples=[0.18])
    motion_intensity: float = Field(..., examples=[1.05])
    tracking: TrackingSummary
    anomaly_model: AnomalyModelSummary


class DetectionRequest(BaseModel):
    video_id: str = Field(..., examples=["match_01"])
    video_path: str = Field(
        ...,
        examples=["data/raw/match_01.mp4"]
    )

    stadium_id: Optional[str] = Field(
        default="STADIUM_01",
        examples=["STADIUM_01"]
    )

    camera_id: Optional[str] = Field(
        default="CAM_02",
        examples=["CAM_02"]
    )

    zone_id: Optional[str] = Field(
        default="ZONE_B",
        examples=["ZONE_B"]
    )

class ProcessingErrorResponse(BaseModel):
    detail: str = Field(..., examples=["Internal processing error while running crowd detection pipeline"])
    video_id: Optional[str] = Field(default=None, examples=["match_01"])
    stage: Optional[str] = Field(default=None, examples=["crowd_pipeline"])


class DetectionResponse(BaseModel):
    video_id: str = Field(..., examples=["match_01"])
    frames: list[DetectionFrame]


class AnalyticsRequest(BaseModel):
    video_id: str = Field(..., examples=["match_01"])
    frames: list[DetectionFrame]


class AnalyticsResponse(BaseModel):
    video_id: str = Field(..., examples=["match_01"])
    zones: list[ZoneDensity]
    heatmap: HeatmapResult


class IntelligenceRequest(BaseModel):
    video_id: str = Field(..., examples=["match_01"])
    zones: list[ZoneDensity]
    heatmap: HeatmapResult
    frames: Optional[list[BehaviourFrameInput]] = None


class IntelligenceResponse(BaseModel):
    video_id: str = Field(..., examples=["match_01"])
    crowd_state: str = Field(..., examples=["increasing_density"])
    zones: list[RiskZone]
    recommendations: list[str] = Field(
        ...,
        examples=[["Monitor zone A1 closely", "Prepare crowd redirection if density increases further"]],
    )
    event_flags: Optional[list[str]] = Field(
        default=None,
        examples=[["overcrowding_spike", "sudden_gathering"]],
    )
    artifact_paths: Optional[list[str]] = Field(
        default=None,
        examples=[["output/heatmap_match_01.png", "crowd_behaviour_analytics/output/running_frames/motion_frame_0008.jpg"]],
    )
    vision_metrics: Optional[VisionMetrics] = Field(
        default=None,
        examples=[{
            "vision_enabled": True,
            "avg_motion_magnitude": 0.84,
            "peak_motion_magnitude": 1.27,
            "reverse_flow_ratio": 0.18,
            "motion_intensity": 1.05,
            "tracking": {
                "track_count": 3,
                "stationary_track_count": 1,
                "stationary_track_ids": [3],
                "walking_track_count": 1,
                "walking_track_ids": [2],
                "running_track_count": 1,
                "running_track_ids": [1],
                "tracks": [
                    {
                        "track_id": 1,
                        "history_length": 4,
                        "avg_speed": 8.4,
                        "max_speed": 12.6,
                        "avg_normalized_speed": 0.42,
                        "max_normalized_speed": 0.88,
                        "is_stationary": False,
                        "is_walking": False,
                        "is_running": True,
                        "movement_state": "running"
                    }
                ]
            },
            "anomaly_model": {
                "model_enabled": True,
                "anomaly_track_ids": [1],
                "running_track_ids": [1],
                "anomaly_count": 1,
                "track_scores": [
                    {
                        "track_id": 1,
                        "history_length": 4,
                        "avg_speed": 8.4,
                        "avg_normalized_speed": 0.42,
                        "max_normalized_speed": 0.88,
                        "normalized_displacement": 1.24,
                        "anomaly_score": 0.2174,
                        "is_anomaly": True
                    }
                ]
            }
        }],
    )


class BehaviourAnalyticsResponse(BaseModel):
    video_id: str = Field(..., examples=["match_01"])
    crowd_state: str = Field(..., examples=["increasing_density"])
    zones: list[ZoneDensity]
    event_flags: Optional[list[str]] = Field(default=None)
    artifact_paths: Optional[list[str]] = Field(default=None)
    vision_metrics: Optional[VisionMetrics] = None


class RiskZoneResponse(BaseModel):
    video_id: str = Field(..., examples=["match_01"])
    zones: list[RiskZone]
    recommendations: list[str]


class SafetyStageStatus(BaseModel):
    fire: Literal["completed"]
    stampede: Literal["completed", "skipped"]


class CrowdPipelineResponse(BaseModel):
    profile: dict = Field(default_factory=dict)
    safety_status: SafetyStageStatus
    video_id: str = Field(..., examples=["match_01"])
    summary: SummaryMetrics
    peak_crowd_frame: dict | PeakCrowdFrame = Field(default_factory=dict)
    anomaly_visual: dict | AnomalyVisual = Field(default_factory=dict)
    heatmap: HeatmapResult
    time_series_chart: dict | ChartAsset = Field(default_factory=dict)
    density_extremes: DensityExtremes
    stage_timings_ms: dict = Field(default_factory=dict, description="Wall time per pipeline stage, milliseconds")

class AggregatedZoneResponse(BaseModel):
    fire: bool = False
    smoke: bool = False
    fire_confidence: Optional[float] = None
    fire_severity: str = "NONE"

    stampede: bool = False
    stampede_confidence: Optional[float] = None
    stampede_severity: str = "NONE"

    crowd_count: Optional[int] = None
    movement_direction: Optional[str] = None
    movement_speed: Optional[float] = None
    abnormal_movement: bool = False

    status: str = "NORMAL"


class AggregatedCrowdResponse(BaseModel):
    summary: SummaryMetrics
    peak_crowd_frame: dict | PeakCrowdFrame = Field(default_factory=dict)
    anomaly_visual: dict | AnomalyVisual = Field(default_factory=dict)
    heatmap: HeatmapResult
    time_series_chart: dict | ChartAsset = Field(default_factory=dict)
    density_extremes: DensityExtremes


class StadiumMonitoringResponse(BaseModel):
    profile: dict = Field(default_factory=dict)
    safety_status: SafetyStageStatus
    stadium_id: str
    video_id: str
    timestamp: str

    crowd: AggregatedCrowdResponse
    zones: dict[str, AggregatedZoneResponse] = Field(default_factory=dict)

    stage_timings_ms: dict = Field(
        default_factory=dict,
        description="Wall time per pipeline stage, milliseconds",
    )
