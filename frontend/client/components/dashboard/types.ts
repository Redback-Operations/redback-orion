import type {
  ComponentStatus,
  JobComponent,
  JobErrors,
} from "@shared/api";
import type { Stat } from "@/lib/players";

export type DashboardPlayer = {
  id: number;
  name: string;
  team: string;
  position: string;
  number: number;
  fieldX: number;
  fieldY: number;
  // null = not measured. Show with formatStat() from lib/players.
  kicks: Stat;
  handballs: Stat;
  marks: Stat;
  tackles: Stat;
  goals: Stat;
  efficiency: Stat;
};

export type QueueItemStatus =
  | "uploading"
  | "queued"
  | "processing"
  | "analyzing"
  | "completed"
  /** One of player tracking / crowd monitoring failed; the other has results. */
  | "partial"
  | "failed";

export type ProcessingQueueItem = {
  /** The backend job id once the upload has been accepted, else a local id. */
  id: string;
  /** Set once the upload has been accepted. Null for uploads that failed. */
  jobId: string | null;
  /** Each service's status, from GET /status. */
  componentStatus: Partial<Record<JobComponent, ComponentStatus>>;
  /** Each service's error message, from GET /jobs/{id} once the job has finished. */
  errors: JobErrors | null;
  /** Why the whole job failed, or why the upload failed. */
  failureReason: string | null;
  /** Set when the status couldn't be checked; the job may still be running. */
  pollError: string | null;
  /** True while a retry request is in flight. */
  isRetrying: boolean;
  name: string;
  analysisType: string;
  status: QueueItemStatus;
  progress: number;
  duration: string;
  size: string;
  uploadTime: string;
  completedTime: string | null;
  estimatedCompletion: string | null;
  priority: "low" | "medium" | "high";
  userId: string;
  processingStage: string;
  errorCount: number;
  retryCount: number;
};
