"""Shared player-service payloads, based on service commit e8ef6df.

Optional fields support partial and older stored results. Video tracks are
not database player identities; /api/players has a separate contract.
"""

from pydantic import BaseModel, ConfigDict, Field, JsonValue


class ServicePayload(BaseModel):
    # Preserve additions from the independently deployed player service.
    model_config = ConfigDict(extra="allow")


class VideoInfo(ServicePayload):
    duration: float | None = Field(default=None, description="Duration in seconds.")
    fps: float | None = None
    total_frames: int | None = None
    resolution: tuple[int, int] | None = Field(
        default=None, description="[width, height] in pixels."
    )


class Point(ServicePayload):
    x: float | None = None
    y: float | None = None


class BoundingBox(ServicePayload):
    """Image coordinates in pixels, not calibrated field coordinates."""

    x1: float | None = None
    y1: float | None = None
    x2: float | None = None
    y2: float | None = None


class PlayerDetection(ServicePayload):
    player_id: int | None = Field(
        default=None, description="Video track ID; not the database player ID."
    )
    team_id: int | None = None
    team_name: str | None = Field(
        default=None, description="Service detection label; not a verified club identity."
    )
    bbox: BoundingBox | None = None
    center: Point | None = None
    confidence: float | None = None
    width: int | None = None
    height: int | None = None
    # The legacy jersey endpoint adds colour-cluster labels.
    cluster_id: int | None = None
    cluster_label: str | None = None


class TrackingFrame(ServicePayload):
    frame_number: int | None = Field(default=None, description="One-based frame number.")
    timestamp: float | None = Field(default=None, description="Seconds into the video.")
    players: list[PlayerDetection] | None = None


class TrackingResult(ServicePayload):
    status: str | None = None
    video_info: VideoInfo | None = None
    tracking_results: list[TrackingFrame] | None = None
    video_url: str | None = None


class JerseyColorResult(TrackingResult):
    csv_url: str | None = None
    # /analyse supplies this map instead of per-frame jersey detections.
    players_by_cluster: dict[str, str] | None = None


class FormationResult(ServicePayload):
    status: str | None = None
    video_url: str | None = None
    formations: list[JsonValue] | None = Field(
        default=None,
        description="Legacy records only; current service emits an overlay, not events.",
    )


class EventBoundingBox(ServicePayload):
    x_min: float | None = None
    y_min: float | None = None
    x_max: float | None = None
    y_max: float | None = None


class TackleEvent(ServicePayload):
    """Unvalidated candidate, not a confirmed per-player tackle statistic."""

    event_id: int | None = None
    event_type: str | None = None
    start_frame: int | None = None
    end_frame: int | None = None
    start_time_s: float | None = None
    end_time_s: float | None = None
    duration_frames: int | None = None
    players_involved: int | None = None
    cluster_score: float | None = None
    confidence: float | None = None
    bounding_box: EventBoundingBox | None = None


class TackleResult(ServicePayload):
    status: str | None = None
    video_id: str | None = None
    events: list[TackleEvent] | None = None
    csv_url: str | None = None


class MovementMetrics(ServicePayload):
    metric_mode: str | None = Field(
        default=None, description="Currently pixel_estimate or field_calibrated."
    )
    calibration_available: bool | None = None
    exported_tracks: int | None = None
    metrics_csv_path: str | None = None


class MovementFrame(ServicePayload):
    frame_index: int | None = Field(default=None, description="Zero-based frame index.")
    time_sec: float | None = None
    bbox: tuple[float, float, float, float] | None = None
    center: tuple[float, float] | None = None
    ground_point: tuple[float, float] | None = None
    confidence: float | None = None
    detected_class_id: int | None = None
    detected_class_name: str | None = None
    fixed_initial_class_id: int | None = None
    fixed_initial_class_name: str | None = None
    cluster_id: int | None = None
    cluster_team: str | None = None


class MovementTrack(ServicePayload):
    track_id: int | None = None
    initial_class_id: int | None = None
    initial_class_name: str | None = None
    cluster_id: int | None = None
    cluster_team: str | None = None
    jersey_sample_count: int | None = None
    representative_jersey_feature: list[float] | None = None
    frames: list[MovementFrame] | None = None
    num_observed_frames: int | None = None


class VideoResolution(ServicePayload):
    width: int | None = None
    height: int | None = None


class JerseyClustering(ServicePayload):
    enabled: bool | None = None
    status: str | None = None
    requested_clusters: int | None = None
    actual_clusters: int | None = None
    eligible_tracks: int | None = None
    cluster_counts: dict[str, int] | None = None
    feature_names: list[str] | None = None


class MovementResult(ServicePayload):
    status: str | None = None
    metric_mode: str | None = None
    calibration_available: bool | None = None
    movement_metrics: MovementMetrics | None = None
    video_url: str | None = None
    metrics_csv_url: str | None = None
    # Additional fields from the existing /path_trajectory endpoint.
    fps: float | None = None
    total_frames: int | None = None
    processed_frames: int | None = None
    process_seconds: int | None = None
    resolution: VideoResolution | None = None
    player_classes: list[int] | None = None
    jersey_clustering: JerseyClustering | None = None
    tracks: dict[str, MovementTrack] | None = None


class PlayerTrackMetrics(ServicePayload):
    """Raw per-track estimates; interpret alongside movement calibration metadata."""

    track_id: int
    role: str | None = None
    team: str | None = Field(default=None, description="Colour cluster, not club name.")
    # The current producer emits only null for these unfinished fields.
    player_uid: None = None
    jumper_number: None = None
    max_accel_mps2: None = None
    zone: None = None
    first_seen_s: float | None = None
    last_seen_s: float | None = None
    distance_m: float | None = None
    avg_speed_kmh: float | None = None
    max_speed_kmh: float | None = None
    workload_score: float | None = None
    fatigue_risk: str | None = None
    reviewed: bool = False


class WorkloadResult(ServicePayload):
    status: str | None = None
    heatmaps_url: str | None = Field(
        default=None, description="Service folder path, not a directly viewable image."
    )


class PlayerAnalysisResults(ServicePayload):
    tracking: TrackingResult | None = None
    movement: MovementResult | None = None
    jersey_color: JerseyColorResult | None = None
    formation: FormationResult | None = None
    tackle: TackleResult | None = None
    # /analyse additions, absent from the backend's current five-call flow.
    status: str | None = None
    video_id: str | None = Field(
        default=None, description="Player-service video identifier, not the backend UUID."
    )
    processing_seconds: float | None = None
    workload: WorkloadResult | None = None
    players: list[PlayerTrackMetrics] | None = None
    errors: dict[str, str] | None = None
