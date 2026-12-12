import type { ReactNode } from "react";
import type {
  AnalyticsResponse,
  ComponentStatus,
  CrowdDensityZone,
  JobComponent,
  JobDetail,
} from "@shared/api";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Activity,
  AlertTriangle,
  CheckCircle,
  Clock,
  Film,
  Image as ImageIcon,
  Loader,
  Users,
  XCircle,
} from "lucide-react";
import {
  STATUS_CLASS,
  STATUS_LABEL,
  formatCount,
  formatJobDate,
  formatPercent,
  formatSeconds,
  humanize,
  teamShares,
} from "@/lib/jobResults";
import JobHeatmap from "./JobHeatmap";

function StatTile({
  label,
  value,
  hint,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
}) {
  return (
    <div className="rounded-lg border bg-white p-3">
      <div className="text-xs font-medium uppercase tracking-wide text-gray-500">
        {label}
      </div>
      <div className="mt-1 text-2xl font-semibold text-gray-900">{value}</div>
      {hint && <div className="mt-0.5 text-xs text-gray-500">{hint}</div>}
    </div>
  );
}

const COMPONENT_LABEL: Record<JobComponent, string> = {
  player: "Player tracking",
  crowd: "Crowd monitoring",
};

function ComponentRow({
  name,
  status,
  error,
}: {
  name: JobComponent;
  status: ComponentStatus | undefined;
  error: string | null | undefined;
}) {
  const icon =
    status === "done" ? (
      <CheckCircle className="h-4 w-4 text-green-600" />
    ) : status === "failed" ? (
      <XCircle className="h-4 w-4 text-red-600" />
    ) : status === "processing" ? (
      <Loader className="h-4 w-4 animate-spin text-blue-600" />
    ) : (
      <Clock className="h-4 w-4 text-gray-400" />
    );
  return (
    <div className="flex items-start gap-2 text-sm">
      <span className="mt-0.5">{icon}</span>
      <div className="min-w-0">
        <div className="font-medium text-gray-900">
          {COMPONENT_LABEL[name]}{" "}
          <span className="font-normal text-gray-500">
            · {status ? humanize(status) : "Not run"}
          </span>
        </div>
        {error && <div className="break-words text-red-600">{error}</div>}
      </div>
    </div>
  );
}

function ZoneLine({ label, zone }: { label: string; zone: CrowdDensityZone | null | undefined }) {
  if (!zone) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-gray-50 px-3 py-2 text-sm">
      <span className="text-gray-600">{label}</span>
      <span className="font-medium text-gray-900">
        Zone {zone.zone_id ?? "--"} · {formatCount(zone.person_count)} people ·{" "}
        {formatPercent(zone.density)} density
        {zone.risk_level && (
          <Badge variant="outline" className="ml-2 capitalize">
            {humanize(zone.risk_level)} risk
          </Badge>
        )}
      </span>
    </div>
  );
}

function Media({ title, src, kind }: { title: string; src: string | null | undefined; kind: "img" | "video" }) {
  if (!src) return null;
  return (
    <figure className="space-y-2">
      {kind === "video" ? (
        <video src={src} controls preload="metadata" className="w-full rounded-lg border bg-black" />
      ) : (
        <img src={src} alt={title} loading="lazy" className="w-full rounded-lg border bg-gray-50 object-contain" />
      )}
      <figcaption className="text-sm text-gray-600">{title}</figcaption>
    </figure>
  );
}

interface JobResultsProps {
  job: JobDetail;
  analytics: AnalyticsResponse | null;
  /** Shown above the results when analytics failed to load. */
  analyticsError?: string | null;
}

/** Everything the backend knows about one finished (or partly finished) job. */
export default function JobResults({ job, analytics, analyticsError }: JobResultsProps) {
  const player = analytics?.player ?? null;
  const crowd = analytics?.crowd ?? null;
  const rawPlayer = job.results?.player ?? null;
  const rawCrowd = job.results?.crowd ?? null;
  const video = player?.video ?? rawPlayer?.tracking?.video_info ?? null;
  const teams = teamShares(player?.tracking.team_detection_counts);

  const media = [
    { title: "Player tracking video", src: rawPlayer?.tracking?.video_url, kind: "video" as const },
    { title: "Jersey colour video", src: rawPlayer?.jersey_color?.video_url, kind: "video" as const },
    { title: "Formation video", src: rawPlayer?.formation?.video_url, kind: "video" as const },
    { title: "Peak crowd frame", src: rawCrowd?.peak_crowd_frame?.annotated_frame_path, kind: "img" as const },
    { title: "Crowd over time", src: rawCrowd?.time_series_chart?.image_path, kind: "img" as const },
    {
      title: rawCrowd?.anomaly_visual?.event_type
        ? `Anomaly: ${humanize(rawCrowd.anomaly_visual.event_type)}`
        : "Anomaly",
      src: rawCrowd?.anomaly_visual?.image_path,
      kind: "img" as const,
    },
  ].filter((m) => m.src);
  const showCrowdHeatmap = Boolean(rawCrowd?.heatmap?.image_path);

  return (
    <div className="space-y-4">
      {/* Overview */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-lg">Job overview</CardTitle>
            <Badge variant="outline" className={STATUS_CLASS[job.status]}>
              {STATUS_LABEL[job.status] ?? job.status}
            </Badge>
          </div>
          <CardDescription className="break-all font-mono text-xs">{job.job_id}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatTile label="Uploaded" value={<span className="text-base">{formatJobDate(job.created_at)}</span>} />
            <StatTile label="Processing time" value={formatSeconds(job.processing_time)} />
            <StatTile
              label="Video length"
              value={formatSeconds(video?.duration)}
              hint={video?.fps ? `${formatCount(video.fps, 1)} fps` : undefined}
            />
            <StatTile
              label="Resolution"
              value={<span className="text-base">{video?.resolution ? `${video.resolution[0]}×${video.resolution[1]}` : "--"}</span>}
              hint={video?.total_frames ? `${formatCount(video.total_frames)} frames` : undefined}
            />
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {(["player", "crowd"] as JobComponent[]).map((name) => (
              <ComponentRow
                key={name}
                name={name}
                status={job.component_status?.[name]}
                error={job.errors?.[name]}
              />
            ))}
          </div>
          {analyticsError && (
            <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>Summary figures couldn't be loaded: {analyticsError}</span>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        {/* Player tracking */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-lg">
              <Activity className="h-5 w-5" /> Player tracking
            </CardTitle>
            <CardDescription>Detections from the player tracking model</CardDescription>
          </CardHeader>
          <CardContent>
            {player ? (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
                  <StatTile label="Players tracked" value={formatCount(player.tracking.unique_player_ids)} hint="unique track IDs" />
                  <StatTile label="Avg per frame" value={formatCount(player.tracking.average_players_per_frame, 1)} />
                  <StatTile label="Peak in frame" value={formatCount(player.tracking.peak_players_in_frame)} />
                  <StatTile label="Confidence" value={formatPercent(player.tracking.average_detection_confidence)} hint="average detection" />
                  <StatTile label="Frames tracked" value={formatCount(player.tracking.frames_with_tracking)} />
                  <StatTile label="Detections" value={formatCount(player.tracking.total_player_detections)} />
                </div>

                {teams.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-sm font-medium text-gray-900">Detections by team</h4>
                    {teams.map((t) => (
                      <div key={t.team} className="space-y-1">
                        <div className="flex justify-between text-sm">
                          <span className="text-gray-700">{t.team}</span>
                          <span className="tabular-nums text-gray-600">
                            {formatCount(t.count)} · {Math.round(t.share)}%
                          </span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-gray-100">
                          <div className="h-full rounded-full bg-blue-600" style={{ width: `${t.share}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
                  <StatTile label="Formations" value={formatCount(player.formation.count)} />
                  <StatTile label="Tackles" value={formatCount(player.tackles.count)} />
                  <StatTile
                    label="Movement"
                    value={<span className="text-base">{humanize(player.movement.metric_mode)}</span>}
                    hint={
                      player.movement.calibration_available === null
                        ? undefined
                        : player.movement.calibration_available
                          ? "calibrated"
                          : "not calibrated"
                    }
                  />
                </div>
              </div>
            ) : (
              <p className="text-sm text-gray-600">
                {job.component_status?.player === "failed"
                  ? "Player tracking failed for this video."
                  : "No player tracking results for this job."}
              </p>
            )}
          </CardContent>
        </Card>

        {/* Crowd */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-lg">
              <Users className="h-5 w-5" /> Crowd monitoring
            </CardTitle>
            <CardDescription>Crowd counts and density from the crowd model</CardDescription>
          </CardHeader>
          <CardContent>
            {crowd ? (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
                  <StatTile
                    label="Peak crowd"
                    value={formatCount(crowd.peak_crowd_frame?.person_count ?? crowd.peak_person_count)}
                    hint={
                      crowd.peak_crowd_frame?.timestamp != null
                        ? `at ${formatSeconds(crowd.peak_crowd_frame.timestamp)}`
                        : undefined
                    }
                  />
                  <StatTile label="Crowd trend" value={<span className="text-base">{humanize(crowd.crowd_state)}</span>} />
                  <StatTile label="Frames processed" value={formatCount(crowd.total_frames_processed)} />
                  <StatTile label="Densest zone" value={crowd.highest_density_zone ?? "--"} />
                  <StatTile label="Highest risk zone" value={crowd.highest_risk_zone ?? "--"} />
                </div>
                <div className="space-y-2">
                  <ZoneLine label="Highest density" zone={crowd.density_extremes?.highest_density_zone} />
                  <ZoneLine label="Lowest density" zone={crowd.density_extremes?.lowest_density_zone} />
                </div>
              </div>
            ) : (
              <p className="text-sm text-gray-600">
                {job.component_status?.crowd === "failed"
                  ? "Crowd monitoring failed for this video."
                  : "No crowd results for this job."}
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Visuals */}
      {(media.length > 0 || showCrowdHeatmap) && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-lg">
              <Film className="h-5 w-5" /> Videos and images
            </CardTitle>
            <CardDescription className="flex items-center gap-1">
              <ImageIcon className="h-3.5 w-3.5" /> Output files produced for this job
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 lg:grid-cols-2">
              {showCrowdHeatmap && <JobHeatmap jobId={job.job_id} />}
              {media.map((m) => (
                <Media key={m.title} title={m.title} src={m.src} kind={m.kind} />
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
