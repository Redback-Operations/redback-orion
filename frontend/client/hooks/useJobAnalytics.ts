import { useCallback, useEffect, useState } from "react";
import type { JobStatusResponse, JobSummary } from "@shared/api";
import { backendApi } from "@/lib/backendApi";
import { getAccessToken, isDemoToken } from "@/lib/auth";
import { getFriendlyThrownMessage } from "@/lib/errors";
import { downloadJSON } from "@/lib/download";
import {
  type JobResultsData,
  loadJobResults,
  loadJobs,
  pickDefaultJob,
} from "@/lib/jobResults";

export type LoadState = "loading" | "ready" | "error";

/**
 * The job list and the selected job's results, for any screen that shows
 * one job at a time. The caller owns which job is selected (the Analytics
 * page keeps it in ?jobId=, the dashboard in component state) and passes it
 * in with a setter.
 *
 * - With no job selected, picks the newest job that has results.
 * - While the selected job is processing, polls it and reloads when done.
 */
export function useJobAnalytics(
  jobId: string | null,
  selectJob: (id: string | null, replace?: boolean) => void,
) {
  const token = getAccessToken();
  const isDemo = !token || isDemoToken(token);

  // ---- Job list ---------------------------------------------------------
  const [jobs, setJobs] = useState<JobSummary[]>([]);
  const [jobsState, setJobsState] = useState<LoadState>("loading");
  const [jobsError, setJobsError] = useState<string | null>(null);

  const refreshJobs = useCallback(async () => {
    try {
      const list = await loadJobs();
      setJobs(list);
      setJobsState("ready");
      setJobsError(null);
      return list;
    } catch (error) {
      setJobsState("error");
      setJobsError(getFriendlyThrownMessage(error));
      return null;
    }
  }, []);

  useEffect(() => {
    if (!isDemo) void refreshJobs();
  }, [isDemo, refreshJobs]);

  useEffect(() => {
    if (jobId || jobsState !== "ready") return;
    const fallback = pickDefaultJob(jobs);
    if (fallback) selectJob(fallback.job_id, true);
  }, [jobId, jobs, jobsState, selectJob]);

  // ---- Selected job -----------------------------------------------------
  const [data, setData] = useState<JobResultsData | null>(null);
  const [jobState, setJobState] = useState<LoadState>("loading");
  const [jobError, setJobError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [live, setLive] = useState<JobStatusResponse | null>(null);
  const [isRetrying, setIsRetrying] = useState(false);

  const reloadJob = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    if (isDemo || !jobId) return;
    let cancelled = false;
    setJobState("loading");
    setJobError(null);
    setLive(null);

    loadJobResults(jobId)
      .then((result) => {
        if (cancelled) return;
        setData(result);
        setJobState("ready");
      })
      .catch((error) => {
        if (cancelled) return;
        setData(null);
        setJobState("error");
        setJobError(getFriendlyThrownMessage(error));
      });

    return () => {
      cancelled = true;
    };
  }, [isDemo, jobId, reloadKey]);

  const job = data?.job ?? null;
  const pollingFor = job?.status === "processing" ? job.job_id : null;
  useEffect(() => {
    if (!pollingFor) return;
    const controller = new AbortController();
    backendApi
      .pollJobStatus(pollingFor, { signal: controller.signal, onUpdate: setLive })
      .then(() => {
        reloadJob();
        void refreshJobs();
      })
      .catch(() => {
        // Aborted (job changed / screen left) or network trouble: Refresh
        // picks it up again.
      });
    return () => controller.abort();
  }, [pollingFor, refreshJobs, reloadJob]);

  // ---- Actions ----------------------------------------------------------
  const refresh = useCallback(() => {
    void refreshJobs();
    reloadJob();
  }, [refreshJobs, reloadJob]);

  const retry = useCallback(async () => {
    if (!job) return;
    setIsRetrying(true);
    try {
      await backendApi.retryJob(job.job_id);
      refresh();
    } catch (error) {
      setJobError(getFriendlyThrownMessage(error));
    } finally {
      setIsRetrying(false);
    }
  }, [job, refresh]);

  const exportJson = useCallback(() => {
    if (!data) return;
    downloadJSON(
      { job: data.job, analytics: data.analytics },
      `analysis_${data.job.job_id}`,
    );
  }, [data]);

  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const upload = useCallback(
    async (file: File) => {
      setIsUploading(true);
      setUploadError(null);
      try {
        const { job_id } = await backendApi.uploadVideo(file);
        await refreshJobs();
        selectJob(job_id);
      } catch (error) {
        setUploadError(getFriendlyThrownMessage(error));
      } finally {
        setIsUploading(false);
      }
    },
    [refreshJobs, selectJob],
  );

  // The selected job may be older than the list's first page.
  const pickerJobs =
    jobId && job?.job_id === jobId && !jobs.some((j) => j.job_id === jobId)
      ? [job as JobSummary, ...jobs]
      : jobs;

  return {
    isDemo,
    jobId,
    selectJob,
    jobs: pickerJobs,
    jobsState,
    jobsError,
    job,
    analytics: data?.analytics ?? null,
    analyticsError: data?.analyticsError ?? null,
    jobState,
    jobError,
    /** Latest poll response while the job is processing. */
    live,
    isRetrying,
    isUploading,
    uploadError,
    refresh,
    retry,
    exportJson,
    upload,
  };
}

export type JobAnalyticsState = ReturnType<typeof useJobAnalytics>;
