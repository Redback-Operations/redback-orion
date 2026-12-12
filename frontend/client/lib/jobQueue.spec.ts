import { describe, expect, it } from "vitest";
import type { JobDetail, JobStatusResponse } from "@shared/api";
import type { ProcessingQueueItem } from "@/components/dashboard/types";
import {
  applyJobDetail,
  applyJobStatus,
  canRetry,
  failedComponents,
  queueStatusFor,
} from "./jobQueue";

const item = (over: Partial<ProcessingQueueItem> = {}): ProcessingQueueItem => ({
  id: "job-1",
  jobId: "job-1",
  name: "match.mp4",
  analysisType: "Highlight Generation",
  status: "analyzing",
  progress: 0,
  duration: "--",
  size: "10.0 MB",
  uploadTime: "2026-12-12T00:00:00Z",
  completedTime: null,
  estimatedCompletion: null,
  priority: "medium",
  userId: "current_user",
  processingStage: "video_analysis",
  errorCount: 0,
  retryCount: 0,
  componentStatus: {},
  errors: null,
  failureReason: null,
  pollError: null,
  isRetrying: false,
  ...over,
});

const status = (over: Partial<JobStatusResponse> = {}): JobStatusResponse => ({
  job_id: "job-1",
  status: "processing",
  health: "processing",
  progress: 40,
  retry_count: 0,
  failed_components: [],
  component_status: { player: "processing", crowd: "done" },
  ...over,
});

describe("queueStatusFor", () => {
  it("maps each job status to a queue status", () => {
    expect(queueStatusFor("processing")).toBe("analyzing");
    expect(queueStatusFor("done")).toBe("completed");
    expect(queueStatusFor("partial")).toBe("partial");
    expect(queueStatusFor("failed")).toBe("failed");
  });
});

describe("applyJobStatus", () => {
  it("uses the backend's progress while processing", () => {
    const next = applyJobStatus(item(), status({ progress: 40 }));
    expect(next.status).toBe("analyzing");
    expect(next.progress).toBe(40);
    expect(next.componentStatus).toEqual({ player: "processing", crowd: "done" });
    expect(next.completedTime).toBeNull();
  });

  it("keeps partial jobs partial, not completed", () => {
    const next = applyJobStatus(
      item(),
      status({
        status: "partial",
        progress: 100,
        component_status: { player: "failed", crowd: "done" },
        completed_at: "2026-12-12T01:00:00Z",
      }),
    );
    expect(next.status).toBe("partial");
    expect(next.progress).toBe(100);
    expect(next.completedTime).toBe("2026-12-12T01:00:00Z");
  });

  it("drops old service errors once a retried job is done", () => {
    const next = applyJobStatus(
      item({ status: "analyzing", errors: { player: "crashed" } }),
      status({ status: "done", progress: 100, component_status: { player: "done", crowd: "done" } }),
    );
    expect(next.status).toBe("completed");
    expect(next.errors).toBeNull();
  });

  it("clears an earlier status-check error", () => {
    const next = applyJobStatus(item({ pollError: "offline" }), status());
    expect(next.pollError).toBeNull();
  });
});

describe("applyJobDetail", () => {
  it("adds each service's error message", () => {
    const job = {
      job_id: "job-1",
      status: "partial",
      retry_count: 1,
      progress: 100,
      failed_components: ["player"],
      component_status: { player: "failed", crowd: "done" },
      created_at: "",
      updated_at: "",
      errors: { player: "CUDA out of memory", crowd: null },
    } as JobDetail;
    const next = applyJobDetail(item(), job);
    expect(next.errors?.player).toBe("CUDA out of memory");
    expect(next.retryCount).toBe(1);
  });
});

describe("failedComponents", () => {
  it("lists the failed services with their reasons", () => {
    const failed = failedComponents(
      item({
        componentStatus: { player: "failed", crowd: "done" },
        errors: { player: "Model crashed" },
      }),
    );
    expect(failed).toEqual([
      { name: "player", label: "Player tracking", error: "Model crashed" },
    ]);
  });
});

describe("canRetry", () => {
  it("only allows partial jobs that reached the backend", () => {
    expect(canRetry(item({ status: "partial" }))).toBe(true);
    expect(canRetry(item({ status: "failed" }))).toBe(false);
    expect(canRetry(item({ status: "completed" }))).toBe(false);
    expect(canRetry(item({ status: "partial", jobId: null }))).toBe(false);
    expect(canRetry(item({ status: "partial", isRetrying: true }))).toBe(false);
  });
});
