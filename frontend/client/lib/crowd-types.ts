
export interface CrowdSummary {
  total_frames_processed: number | null;
  peak_person_count: number | null;
  crowd_state: string | null;
  highest_density_zone: string | null;
  highest_risk_zone: string | null;
}

export interface CrowdDensityZone {
  zone_id: string | null;
  person_count: number | null;
  density: number | null;
  risk_level: string | null;
  flagged: boolean | null;
}

export interface CrowdVisual {
  image_path: string | null;
}

export interface CrowdResult {
  video_id: string | null;
  summary: CrowdSummary | null;
  peak_crowd_frame: unknown | null;
  anomaly_visual: CrowdVisual | null;
  heatmap: unknown | null;
  time_series_chart: unknown | null;
  density_extremes: unknown | null;
}

export interface CrowdResponse {
  job_id: string;
  status: string;
  created_at: string;
  updated_at: string;
  crowd: CrowdResult | null;
}
