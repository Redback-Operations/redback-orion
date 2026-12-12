// Shared data layer for analysis job results, used by the Analytics page and
// the dashboard's Analytics tab (the same way lib/players.ts serves both
// player screens). Loading lives here; the rest are small pure helpers kept
// out of the components so they can be unit tested.

import type {
  AnalyticsResponse,
  JobDetail,
  JobStatus,
  JobSummary,
} from "@shared/api";
import { backendApi, isApiError } from "@/lib/backendApi";
import { getFriendlyThrownMessage } from "@/lib/errors";

/** How many jobs the pickers list (newest first). */
export const JOB_LIST_LIMIT = 50;

/** Everything needed to show one job's results. */
export interface JobResultsData {
  job: JobDetail;
  /** Summary figures; null when the job has no results yet or they failed to load. */
  analytics: AnalyticsResponse | null;
  /** Why `analytics` is null for a job that should have results. */
  analyticsError: string | null;
}

/** The user's jobs, newest first. */
export const loadJobs = async (limit = JOB_LIST_LIMIT) =>
  (await backendApi.listJobs({ limit })).jobs;

/**
 * Loads one job and, if it has results, its summary figures. A failure of
 * the summary alone doesn't fail the whole load: the job and its media can
 * still be shown. Throws with a readable message if the job can't be loaded.
 */
export const loadJobResults = async (jobId: string): Promise<JobResultsData> => {
  let job: JobDetail;
  try {
    job = await backendApi.getJob(jobId);
  } catch (error) {
    throw new Error(
      isApiError(error) && error.status === 404
        ? "This job doesn't exist, or you don't have access to it."
        : getFriendlyThrownMessage(error),
    );
  }

  if (!hasResults(job.status)) {
    return { job, analytics: null, analyticsError: null };
  }
  try {
    const analytics = await backendApi.getAnalytics(jobId);
    return { job, analytics, analyticsError: null };
  } catch (error) {
    return { job, analytics: null, analyticsError: getFriendlyThrownMessage(error) };
  }
};

/** Jobs whose results can be shown (fully or in part). */
export const hasResults = (status: JobStatus | null | undefined) =>
  status === "done" || status === "partial";

/**
 * The job the page opens on when no ?jobId= is given: the newest job with
 * results, or else the newest job of any status. Assumes `jobs` is newest
 * first, which is how GET /jobs returns them.
 */
export const pickDefaultJob = (jobs: JobSummary[]): JobSummary | null =>
  jobs.find((job) => hasResults(job.status)) ?? jobs[0] ?? null;

/** "2:05" for 125 seconds, "1:02:05" past an hour, "--" when unknown. */
export const formatSeconds = (seconds: number | null | undefined) => {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds))
    return "--";
  const total = Math.max(0, Math.round(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
};

/** "12 Mar 2026, 3:04 pm" in the user's locale settings for Australia. */
export const formatJobDate = (value: string | null | undefined) => {
  if (!value) return "--";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "--";
  return date.toLocaleString("en-AU", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
};

/** "increasing_density" -> "Increasing density". */
export const humanize = (value: string | null | undefined) => {
  if (!value) return "--";
  const text = value.replace(/_/g, " ").trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/** 0.873 -> "87%". */
export const formatPercent = (ratio: number | null | undefined) =>
  ratio === null || ratio === undefined || !Number.isFinite(ratio)
    ? "--"
    : `${Math.round(ratio * 100)}%`;

/** A number with thousands separators, or "--". */
export const formatCount = (value: number | null | undefined, digits = 0) =>
  value === null || value === undefined || !Number.isFinite(value)
    ? "--"
    : value.toLocaleString("en-AU", { maximumFractionDigits: digits });

export const STATUS_LABEL: Record<JobStatus, string> = {
  processing: "Processing",
  done: "Complete",
  partial: "Partly complete",
  failed: "Failed",
};

/** Badge colours for each job status. */
export const STATUS_CLASS: Record<JobStatus, string> = {
  processing: "bg-blue-100 text-blue-800 border-blue-200",
  done: "bg-green-100 text-green-800 border-green-200",
  partial: "bg-amber-100 text-amber-800 border-amber-200",
  failed: "bg-red-100 text-red-800 border-red-200",
};

/** Label for a job in the picker: date, then status. */
export const jobOptionLabel = (job: JobSummary) =>
  `${formatJobDate(job.created_at)} · ${STATUS_LABEL[job.status] ?? job.status}`;

/**
 * Team detection counts as rows sorted largest first, with each row's share
 * of all detections (0-100).
 */
export const teamShares = (counts: Record<string, number> | null | undefined) => {
  const entries = Object.entries(counts ?? {}).filter(
    ([, n]) => typeof n === "number" && n > 0,
  );
  const total = entries.reduce((sum, [, n]) => sum + n, 0);
  return entries
    .sort((a, b) => b[1] - a[1])
    .map(([team, count]) => ({
      team,
      count,
      share: total > 0 ? (count / total) * 100 : 0,
    }));
};
