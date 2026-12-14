
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { backendApi, isApiError } from "@/lib/backendApi";
import type { CrowdResponse } from "@shared/api";

type LoadStatus =
  | "no-job"
  | "loading"
  | "processing"
  | "ready"
  | "empty"
  | "error";


export default function CrowdApiPreview() {
  const [searchParams] = useSearchParams();
  const jobId = searchParams.get("jobId")?.trim() ?? "";

  const [status, setStatus] = useState<LoadStatus>("no-job");
  const [data, setData] = useState<CrowdResponse | null>(null);
  const [error, setError] = useState("");


useEffect(() => {
  if (!jobId) {
    setStatus("no-job");
    setData(null);
    setError("");
    return;
  }

  let cancelled = false;

  setStatus("loading");
  setData(null);
  setError("");

  backendApi
    .getCrowd(jobId)
    .then((result) => {
      if (cancelled) return;

      if (!result?.crowd) {
        setStatus("empty");
        return;
      }

      setData(result);
      setStatus("ready");
    })
    .catch((err: unknown) => {
      if (cancelled) return;

      if (isApiError(err)) {
        if (err.status === 404) {
          setStatus("empty");
          return;
        }

        if (err.status === 409) {
          setStatus("processing");
          return;
        }
      }

      setError(
        err instanceof Error
          ? err.message
          : "Unable to load crowd analysis."
      );
      setStatus("error");
    });

  return () => {
    cancelled = true;
  };
}, [jobId]);


  const summary = data?.crowd?.summary;

  return (
    <section
      className="rounded-lg border bg-white p-4"
      aria-live="polite"
    >
      <h2 className="font-semibold">
        Crowd API Result (Experimental)
      </h2>

      {status === "no-job" && (
        <p className="mt-2 text-sm text-gray-600">
          No analysis job selected. Choose a completed
          video analysis to view its crowd results.
        </p>
      )}

      {status === "loading" && (
        <p className="mt-2">Loading crowd analysis...</p>
      )}
      {status === "processing" && (
        <p className="mt-2 text-sm text-amber-700">
          This analysis job is still processing.
          Crowd results are not available yet.
        </p>
      )}

      {status === "empty" && (
        <p className="mt-2">
          No crowd analysis results available for this job.
        </p>
      )}

      {status === "error" && (
        <p className="mt-2 text-red-600" role="alert">
          {error}
        </p>
      )}

      {status === "ready" && (
        <div className="mt-2 space-y-1 text-sm">
          <p>Job ID: {data?.job_id}</p>
          <p>
            Peak detected people:{" "}
            {summary?.peak_person_count ?? "N/A"}
          </p>
          <p>
            Crowd state: {summary?.crowd_state ?? "N/A"}
          </p>
          <p>
            Highest risk zone:{" "}
            {summary?.highest_risk_zone ?? "N/A"}
          </p>
        </div>
      )}
    </section>
  );
}
