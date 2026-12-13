// Turns backend job state into the dashboard's processing queue items. Kept
// out of useVideoAnalysis so it can be unit tested.

import type {
  JobComponent,
  JobDetail,
  JobStatus,
  JobStatusResponse,
} from "@shared/api";
import type {
  ProcessingQueueItem,
  QueueItemStatus,
} from "@/components/dashboard/types";

export const queueStatusFor = (status: JobStatus): QueueItemStatus =>
  status === "processing"
    ? "analyzing"
    : status === "done"
      ? "completed"
      : status; // "partial" | "failed"

/** Applies one GET /status response to a queue item. */
export const applyJobStatus = (
  item: ProcessingQueueItem,
  status: JobStatusResponse,
): ProcessingQueueItem => {
  const finished = status.status !== "processing";
  return {
    ...item,
    status: queueStatusFor(status.status),
    progress: finished ? 100 : status.progress,
    componentStatus: status.component_status ?? item.componentStatus,
    retryCount: status.retry_count ?? item.retryCount,
    // A job that finished cleanly (e.g. after a retry) has no errors left.
    errors: status.status === "done" ? null : item.errors,
    failureReason: status.failure_reason ?? (finished ? item.failureReason : null),
    pollError: null,
    processingStage: finished ? "analysis_complete" : "video_analysis",
    completedTime: finished
      ? (status.completed_at ?? new Date().toISOString())
      : null,
  };
};

/** Adds what only GET /jobs/{id} has: each service's error message. */
export const applyJobDetail = (
  item: ProcessingQueueItem,
  job: JobDetail,
): ProcessingQueueItem => ({
  ...item,
  status: queueStatusFor(job.status),
  componentStatus: job.component_status ?? item.componentStatus,
  errors: job.errors ?? null,
  failureReason: job.failure_reason ?? item.failureReason,
  retryCount: job.retry_count ?? item.retryCount,
});

const COMPONENTS: JobComponent[] = ["player", "crowd"];

export const COMPONENT_LABEL: Record<JobComponent, string> = {
  player: "Player tracking",
  crowd: "Crowd monitoring",
};

/** The services that failed for this item, with the backend's reason if any. */
export const failedComponents = (item: ProcessingQueueItem) =>
  COMPONENTS.filter(
    (name) =>
      item.componentStatus[name] === "failed" || Boolean(item.errors?.[name]),
  ).map((name) => ({
    name,
    label: COMPONENT_LABEL[name],
    error: item.errors?.[name] ?? null,
  }));

/** Only partial jobs can be retried: the backend re-runs the failed service. */
export const canRetry = (item: ProcessingQueueItem) =>
  item.status === "partial" && Boolean(item.jobId) && !item.isRetrying;
