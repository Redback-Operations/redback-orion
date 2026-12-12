import { beforeEach, describe, expect, it, vi } from "vitest";
import type { JobDetail, JobSummary } from "@shared/api";

const api = vi.hoisted(() => ({
  listJobs: vi.fn(),
  getJob: vi.fn(),
  getAnalytics: vi.fn(),
}));

vi.mock("@/lib/backendApi", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/backendApi")>();
  return { ...actual, backendApi: api };
});

import { ApiError } from "@/lib/backendApi";
import {
  formatCount,
  loadJobResults,
  loadJobs,
  formatPercent,
  formatSeconds,
  hasResults,
  humanize,
  pickDefaultJob,
  teamShares,
} from "./jobResults";

const job = (job_id: string, status: JobSummary["status"]): JobSummary => ({
  job_id,
  status,
  retry_count: 0,
  progress: status === "processing" ? 40 : 100,
  created_at: "2026-11-01T10:00:00Z",
  updated_at: "2026-11-01T10:05:00Z",
});

describe("pickDefaultJob", () => {
  it("prefers the newest job that has results", () => {
    const jobs = [job("a", "processing"), job("b", "failed"), job("c", "partial"), job("d", "done")];
    expect(pickDefaultJob(jobs)?.job_id).toBe("c");
  });

  it("falls back to the newest job when none have results", () => {
    expect(pickDefaultJob([job("a", "processing"), job("b", "failed")])?.job_id).toBe("a");
  });

  it("returns null for no jobs", () => {
    expect(pickDefaultJob([])).toBeNull();
  });
});

describe("hasResults", () => {
  it("is true only for done and partial", () => {
    expect(hasResults("done")).toBe(true);
    expect(hasResults("partial")).toBe(true);
    expect(hasResults("processing")).toBe(false);
    expect(hasResults("failed")).toBe(false);
  });
});

describe("formatters", () => {
  it("formats seconds", () => {
    expect(formatSeconds(125)).toBe("2:05");
    expect(formatSeconds(3725)).toBe("1:02:05");
    expect(formatSeconds(null)).toBe("--");
  });

  it("formats percents, counts and labels", () => {
    expect(formatPercent(0.873)).toBe("87%");
    expect(formatPercent(null)).toBe("--");
    expect(formatCount(12345)).toBe("12,345");
    expect(formatCount(undefined)).toBe("--");
    expect(humanize("increasing_density")).toBe("Increasing density");
    expect(humanize(null)).toBe("--");
  });
});

describe("teamShares", () => {
  it("sorts teams by count and works out each share", () => {
    expect(teamShares({ Blue: 25, Red: 75, Ref: 0 })).toEqual([
      { team: "Red", count: 75, share: 75 },
      { team: "Blue", count: 25, share: 25 },
    ]);
  });

  it("handles missing counts", () => {
    expect(teamShares(undefined)).toEqual([]);
  });
});

const detail = (status: JobDetail["status"]): JobDetail => ({
  ...job("job-1", status),
  failed_components: [],
  component_status: {},
});

describe("loadJobs", () => {
  beforeEach(() => vi.resetAllMocks());

  it("asks for the first 50 jobs and returns the list", async () => {
    api.listJobs.mockResolvedValue({ total: 1, page: 1, limit: 50, jobs: [job("a", "done")] });
    expect(await loadJobs()).toEqual([job("a", "done")]);
    expect(api.listJobs).toHaveBeenCalledWith({ limit: 50 });
  });
});

describe("loadJobResults", () => {
  beforeEach(() => vi.resetAllMocks());

  it("loads the summary for a job with results", async () => {
    api.getJob.mockResolvedValue(detail("done"));
    api.getAnalytics.mockResolvedValue({ job_id: "job-1" });
    const result = await loadJobResults("job-1");
    expect(result.analytics).toEqual({ job_id: "job-1" });
    expect(result.analyticsError).toBeNull();
  });

  it("skips the summary while the job is processing", async () => {
    api.getJob.mockResolvedValue(detail("processing"));
    const result = await loadJobResults("job-1");
    expect(result.analytics).toBeNull();
    expect(api.getAnalytics).not.toHaveBeenCalled();
  });

  it("keeps the job when only the summary fails", async () => {
    api.getJob.mockResolvedValue(detail("partial"));
    api.getAnalytics.mockRejectedValue(new ApiError(500, "Server error"));
    const result = await loadJobResults("job-1");
    expect(result.job.status).toBe("partial");
    expect(result.analytics).toBeNull();
    expect(result.analyticsError).toBeTruthy();
  });

  it("gives a clear message for a missing job", async () => {
    api.getJob.mockRejectedValue(new ApiError(404, "Job not found"));
    await expect(loadJobResults("nope")).rejects.toThrow(/doesn't exist/);
  });
});
