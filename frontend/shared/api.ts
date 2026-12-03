/**
 * Shared API types: what the Orion backend gateway (FastAPI, port 8000)
 * sends and expects.
 *
 * Field names are kept exactly as they appear on the wire (snake_case), so
 * these types can be checked against the backend at a glance. Each section
 * says which Pydantic schema or route it mirrors. Sources of truth, in order:
 *   1. backend/app/schemas/*.py and backend/app/routes/*.py (what really runs)
 *   2. backend/API_CONTRACT.md (the documented contract)
 * Where the two disagree, these types follow the code and say so in a comment.
 *
 * The typed client that calls these endpoints is client/lib/backendApi.ts.
 *
 * Notes for readers:
 * - All ids for users and jobs are UUID strings.
 * - All timestamps are ISO 8601 strings.
 * - tsconfig has strictNullChecks off, so `| null` is documentation only:
 *   check for null yourself before using a field marked that way.
 */

// ===========================================================================
// Common
// ===========================================================================

/** A UUID string, e.g. "3fa85f64-5717-4562-b3fc-2c963f66afa6". */
export type Uuid = string;

/** An ISO 8601 date-time string, e.g. "2026-04-06T10:00:00Z". */
export type IsoDateTime = string;

/**
 * One item of a FastAPI validation error (HTTP 422). FastAPI sends a list of
 * these as `detail` when a request body or query parameter is the wrong shape.
 */
export interface ValidationErrorItem {
  loc: (string | number)[];
  msg: string;
  type: string;
}

/**
 * Every error the backend sends has this shape. `detail` is a sentence for
 * most errors, or a list of field problems for validation errors (422).
 */
export interface ApiErrorBody {
  detail: string | ValidationErrorItem[];
}

/** Responses that only confirm something happened. */
export interface MessageResponse {
  message: string;
}

// ===========================================================================
// 1. Health — backend/app/routes/health.py
// ===========================================================================

export type ServiceHealth = "ok" | "pending" | "error";

/** GET /health. No login needed. */
export interface HealthResponse {
  gateway: string;
  player_service: ServiceHealth;
  crowd_service: ServiceHealth;
}

// ===========================================================================
// 2. Auth — backend/app/schemas/auth.py, backend/app/routes/auth.py
// ===========================================================================

export type UserRole = "user" | "admin" | "player" | "coach";

/** Roles an admin can create with POST /auth/admin/users. */
export type AdminCreatableRole = "player" | "coach";

/** UserResponse. Returned by /auth/me and inside every AuthResponse. */
export interface UserResponse {
  user_id: Uuid;
  username: string;
  email: string;
  role: UserRole;
  /** Set when a "player" account is linked to a row in the players table. */
  player_id?: number | null;
  created_at: IsoDateTime;
}

/** POST /auth/register */
export interface RegisterRequest {
  username: string;
  email: string;
  password: string;
  role?: UserRole;
}

/** POST /auth/login */
export interface LoginRequest {
  email: string;
  password: string;
}

/** POST /auth/microsoft. `id_token` comes from MSAL in the browser. */
export interface MicrosoftLoginRequest {
  id_token: string;
}

/** POST /auth/refresh */
export interface RefreshRequest {
  refresh_token: string;
}

/** POST /auth/logout */
export interface LogoutRequest {
  refresh_token: string;
}

/**
 * AuthResponse. Returned by register, login, microsoft and refresh.
 *
 * `refresh_token`: the contract says it's always sent, but the backend's
 * AuthResponse schema doesn't list it, so FastAPI currently strips it from
 * the response. Treat it as optional until the backend schema includes it.
 */
export interface AuthResponse {
  access_token: string;
  refresh_token?: string;
  token_type: "bearer" | string;
  /** Seconds until access_token expires (3600 by default). */
  expires_in: number;
  user?: UserResponse | null;
}

/** POST /auth/forgot-password */
export interface ForgotPasswordRequest {
  email: string;
}

/** POST /auth/reset-password. `token` comes from the reset email link. */
export interface ResetPasswordRequest {
  token: string;
  new_password: string;
}

/** GET /auth/users (admin only). */
export interface UserListResponse {
  users: UserResponse[];
  total: number;
}

/** PUT /auth/users/{user_id}/role (admin only). Returns UserResponse. */
export interface UpdateRoleRequest {
  role: UserRole;
}

/** POST /auth/admin/users (admin only). Returns UserResponse. */
export interface AdminCreateUserRequest {
  username: string;
  email: string;
  password: string;
  role: AdminCreatableRole;
  /** Required when role is "player". */
  player_id?: number | null;
}

/** PUT /auth/admin/users/{user_id}/reset-password (admin only). */
export interface AdminResetPasswordRequest {
  new_password: string;
}

export interface AdminResetPasswordResponse extends MessageResponse {
  user_id: Uuid;
}

/** PUT /auth/admin/users/{user_id}/player-link (admin only). Returns UserResponse. */
export interface UpdatePlayerLinkRequest {
  /** null unlinks the account. */
  player_id: number | null;
}

// ===========================================================================
// 3 & 4. Upload, jobs and job results — backend/app/schemas/jobs.py
// ===========================================================================

/**
 * Overall job status.
 * - processing: still running, keep polling
 * - done: both services succeeded
 * - partial: one service failed; show results and a retry button
 * - failed: both services failed
 */
export type JobStatus = "processing" | "done" | "partial" | "failed";

/** Job statuses that mean polling can stop. */
export const FINAL_JOB_STATUSES: readonly JobStatus[] = [
  "done",
  "partial",
  "failed",
];

/** Health label the backend derives from a job (services/job_manager.py). */
export type JobHealth =
  | "processing"
  | "healthy"
  | "needs_retry"
  | "failed"
  | "stuck"
  | "unknown";

/** The two analysis services a job runs. */
export type JobComponent = "player" | "crowd";

export type ComponentStatus = "processing" | "done" | "failed";

/** POST /upload (multipart, field "file": .mp4, .avi or .mov). */
export interface UploadResponse {
  job_id: Uuid;
  status: JobStatus;
  created_at: IsoDateTime;
}

// ---- Player tracking result -----------------------------------------------

export interface BoundingBox {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface Point {
  x: number;
  y: number;
}

export interface VideoInfo {
  /** Seconds. */
  duration: number;
  fps: number;
  total_frames: number;
  /** [width, height] in pixels. */
  resolution: [number, number];
}

export interface TrackedPlayer {
  player_id: number;
  team_id: number;
  team_name?: string | null;
  bbox: BoundingBox;
  center: Point;
  /** 0–1. */
  confidence: number;
}

export interface TrackingFrame {
  frame_number: number;
  /** Seconds from the start of the video. */
  timestamp: number;
  players: TrackedPlayer[];
}

/** Status of one player-service step ("success" when it worked). */
export type PlayerStepStatus = "success" | string;

export interface PlayerTrackingStep {
  status: PlayerStepStatus;
  video_info?: VideoInfo;
  tracking_results?: TrackingFrame[];
  /** Full URL; use directly in <video src>. */
  video_url?: string | null;
}

export interface JerseyColorStep {
  status: PlayerStepStatus;
  video_url?: string | null;
  csv_url?: string | null;
}

export interface FormationStep {
  status: PlayerStepStatus;
  video_url?: string | null;
  formations?: unknown[];
}

export interface TackleStep {
  status: PlayerStepStatus;
  csv_url?: string | null;
  tackles?: unknown[];
}

export interface MovementStep {
  metric_mode?: string | null;
  calibration_available?: boolean | null;
  movement_metrics?: Record<string, unknown>;
}

/**
 * results.player. The backend schema types this as `Any`, so every step is
 * optional and extra fields may appear.
 */
export interface PlayerResult {
  tracking?: PlayerTrackingStep | null;
  jersey_color?: JerseyColorStep | null;
  formation?: FormationStep | null;
  tackle?: TackleStep | null;
  movement?: MovementStep | null;
  [step: string]: unknown;
}

// ---- Crowd monitoring result -----------------------------------------------

export type CrowdState =
  | "increasing_density"
  | "stable"
  | "decreasing_density";

export type RiskLevel = "very_low" | "low" | "medium" | "high" | "critical";

/** CrowdSummary. Every field may be null if the crowd service didn't report it. */
export interface CrowdSummary {
  total_frames_processed?: number | null;
  peak_person_count?: number | null;
  crowd_state?: CrowdState | null;
  highest_density_zone?: string | null;
  highest_risk_zone?: string | null;
}

/** CrowdPeakFrame */
export interface CrowdPeakFrame {
  frame_id?: number | null;
  timestamp?: number | null;
  person_count?: number | null;
  people_annotated_frame_path?: string | null;
  /** Full URL; use directly in <img src>. */
  annotated_frame_path?: string | null;
}

/** CrowdVisual */
export interface CrowdVisual {
  /** Full URL; use directly in <img src>. */
  image_path?: string | null;
}

/** CrowdAnomalyVisual */
export interface CrowdAnomalyVisual extends CrowdVisual {
  event_type?: string | null;
}

/** CrowdDensityZone */
export interface CrowdDensityZone {
  zone_id?: string | null;
  person_count?: number | null;
  /** 0–1. */
  density?: number | null;
  risk_level?: RiskLevel | null;
  flagged?: boolean | null;
}

/** CrowdDensityExtremes */
export interface CrowdDensityExtremes {
  highest_density_zone?: CrowdDensityZone | null;
  lowest_density_zone?: CrowdDensityZone | null;
}

/** CrowdResult (results.crowd). */
export interface CrowdResult {
  video_id?: string | null;
  summary?: CrowdSummary | null;
  peak_crowd_frame?: CrowdPeakFrame | null;
  anomaly_visual?: CrowdAnomalyVisual | null;
  heatmap?: CrowdVisual | null;
  time_series_chart?: CrowdVisual | null;
  density_extremes?: CrowdDensityExtremes | null;
}

// ---- Jobs --------------------------------------------------------------------

/** JobResults. A service that failed or hasn't finished is null. */
export interface JobResults {
  player?: PlayerResult | null;
  crowd?: CrowdResult | null;
}

/** JobErrors. The error message from each service, or null. */
export interface JobErrors {
  player?: string | null;
  crowd?: string | null;
}

/** GET /status/{job_id}. Poll every 4 seconds until status isn't "processing". */
export interface JobStatusResponse {
  job_id: Uuid;
  status: JobStatus;
  health: JobHealth;
  /** 0–100. */
  progress: number;
  retry_count: number;
  failed_components: JobComponent[];
  component_status: Partial<Record<JobComponent, ComponentStatus>>;
  started_at?: IsoDateTime | null;
  completed_at?: IsoDateTime | null;
  /** Seconds. */
  processing_time?: number | null;
  failure_reason?: string | null;
  /** Present once at least one service has finished. */
  results?: JobResults | null;
  /** Set for "partial" and "failed" jobs. */
  error?: string | null;
}

/** One row of GET /jobs (JobSummary). */
export interface JobSummary {
  job_id: Uuid;
  status: JobStatus;
  retry_count: number;
  progress: number;
  created_at: IsoDateTime;
  updated_at: IsoDateTime;
}

/** Query parameters for GET /jobs. */
export interface ListJobsParams {
  /** 1-based. Default 1. */
  page?: number;
  /** Default 10. */
  limit?: number;
}

/** GET /jobs. Total pages = Math.ceil(total / limit). */
export interface JobListResponse {
  total: number;
  page: number;
  limit: number;
  jobs: JobSummary[];
}

/** GET /jobs/{job_id} (JobDetail). */
export interface JobDetail {
  job_id: Uuid;
  status: JobStatus;
  retry_count: number;
  progress: number;
  started_at?: IsoDateTime | null;
  completed_at?: IsoDateTime | null;
  processing_time?: number | null;
  failure_reason?: string | null;
  health?: JobHealth | null;
  failed_components: JobComponent[];
  component_status: Partial<Record<JobComponent, ComponentStatus>>;
  created_at: IsoDateTime;
  updated_at: IsoDateTime;
  results?: JobResults | null;
  errors?: JobErrors | null;
}

/** POST /jobs/{job_id}/retry. Only works for "partial" jobs. */
export interface RetryJobResponse {
  job_id: Uuid;
  status: "processing";
  retry_count: number;
}

/** POST /jobs/{job_id}/recover (JobRecoveryResponse). */
export interface JobRecoveryResponse {
  job_id: Uuid;
  status: JobStatus;
  health: JobHealth;
  retry_count: number;
}

// ===========================================================================
// 6. Result APIs — backend/app/routes/analytics.py
// ===========================================================================

/** Fields every /api/... result response starts with. */
export interface JobResultBase {
  job_id: Uuid;
  status: JobStatus;
  created_at: IsoDateTime;
  updated_at: IsoDateTime;
}

/** GET /api/analysis/{job_id}. 409 if the job isn't done or partial yet. */
export interface AnalysisResponse extends JobResultBase {
  player: PlayerResult | null;
  crowd: CrowdResult | null;
  error: string | null;
}

/** analytics.player: built by _player_summary(). */
export interface PlayerAnalyticsSummary {
  video: Partial<VideoInfo>;
  tracking: {
    frames_with_tracking: number;
    /**
     * Distinct tracker IDs, not distinct people: a player gets a new ID each
     * time the tracker loses them (camera cuts, leaving the frame, overlaps),
     * so this is usually far higher than the number of players.
     */
    unique_track_ids: number;
    total_player_detections: number;
    average_players_per_frame: number;
    peak_players_in_frame: number;
    /** 0–1, or null when there were no detections. */
    average_detection_confidence: number | null;
    /** Detections per team name (or team id when there's no name). */
    team_detection_counts: Record<string, number>;
  };
  formation: { count: number; data: unknown[] };
  tackles: { count: number; data: unknown[] };
  movement: {
    metric_mode: string | null;
    calibration_available: boolean | null;
    exported_tracks: unknown;
  };
}

/** analytics.crowd: built by _crowd_summary(). */
export interface CrowdAnalyticsSummary extends CrowdSummary {
  peak_crowd_frame: {
    frame_id: number | null;
    timestamp: number | null;
    person_count: number | null;
  };
  density_extremes: CrowdDensityExtremes;
}

/** GET /api/analytics/{job_id} */
export interface AnalyticsResponse extends JobResultBase {
  player: PlayerAnalyticsSummary | null;
  crowd: CrowdAnalyticsSummary | null;
  error: string | null;
}

/** GET /api/player-tracking/{job_id}. 404 if there's no tracking result. */
export interface PlayerTrackingResponse extends JobResultBase {
  player: PlayerTrackingStep;
}

/** GET /api/crowd/{job_id} (CrowdResponse). 409 if not complete, 404 if no crowd result. */
export interface CrowdResponse extends JobResultBase {
  crowd: CrowdResult;
}

// ===========================================================================
// Players — backend/app/schemas/player.py, backend/app/routes/players.py
// ===========================================================================

/**
 * One player row (PlayerResponse). Returned by GET /api/players and
 * GET /api/player/{id}. client/lib/players.ts turns this into the Player
 * shape the pages use.
 */
export interface PlayerResponse {
  id: number;
  name: string;
  team: string;
  position: string;
  photo?: string | null;
  kicks: number;
  handballs: number;
  marks: number;
  tackles: number;
  goals: number;
  efficiency: number;
  age: number;
  height?: string | null;
  weight?: string | null;
  jersey_number: number;
  inside50s: number;
  disposals: number;
  team_logo?: string | null;
  notes?: string | null;
}

/**
 * POST /api/player. Sent as multipart form fields, not JSON. Note the
 * camelCase `jerseyNumber` and `teamLogo`: those are the form field names
 * the backend reads.
 */
export interface CreatePlayerRequest {
  name: string;
  team: string;
  position: string;
  photo?: File | Blob | null;
  kicks?: number;
  handballs?: number;
  marks?: number;
  tackles?: number;
  goals?: number;
  efficiency?: number;
  age?: number;
  height?: string | null;
  weight?: string | null;
  jerseyNumber?: number;
  inside50s?: number;
  disposals?: number;
  teamLogo?: string | null;
  notes?: string | null;
}

export interface CreatePlayerResponse extends MessageResponse {
  player: PlayerResponse;
}

/** One player created by an Excel import. */
export interface ImportedPlayer {
  excel_row: number;
  id: number;
  name: string;
  team: string;
  position: string;
}

/** POST /api/players/upload-excel (multipart, field "file"). */
export interface UploadPlayersExcelResponse extends MessageResponse {
  players_imported: number;
  players: ImportedPlayer[];
}

// ===========================================================================
// 7. Direct processing — backend/app/routes/players.py, crowd.py
// These skip the job system: they send a video straight to one service and
// wait for its answer. Most screens should use POST /upload instead.
// ===========================================================================

/** POST /api/players (run player tracking only). */
export interface DirectPlayerTrackingResponse {
  status: "success" | string;
  data: PlayerResult;
}

/** POST /api/crowd (run crowd detection only). The crowd service's raw reply. */
export type DirectCrowdResponse = Record<string, unknown>;

// ===========================================================================
// Starter template example — used by server/routes/demo.ts
// ===========================================================================

/** Example response type for the local Express /api/demo route. */
export interface DemoResponse {
  message: string;
}
