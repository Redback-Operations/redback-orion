import { useEffect, useState } from "react";
import { backendApi } from "@/lib/backendApi";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * The crowd heatmap for one job. GET /jobs/{id}/heatmap needs the login
 * token, so it's fetched as a blob and shown through an object URL.
 * Renders nothing if the job has no heatmap (404) or it can't be loaded.
 */
export default function JobHeatmap({ jobId }: { jobId: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "none">("loading");

  useEffect(() => {
    let objectUrl: string | null = null;
    let cancelled = false;
    setState("loading");
    setUrl(null);

    backendApi
      .getJobHeatmap(jobId)
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
        setState("ready");
      })
      .catch(() => {
        if (!cancelled) setState("none");
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [jobId]);

  if (state === "none") return null;

  return (
    <figure className="space-y-2">
      {state === "loading" ? (
        <Skeleton className="aspect-video w-full rounded-lg" />
      ) : (
        <img
          src={url!}
          alt="Crowd density heatmap"
          className="w-full rounded-lg border bg-gray-50 object-contain"
        />
      )}
      <figcaption className="text-sm text-gray-600">Crowd density heatmap</figcaption>
    </figure>
  );
}
