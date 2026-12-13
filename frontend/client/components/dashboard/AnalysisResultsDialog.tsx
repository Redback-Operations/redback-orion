import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { VideoAnalysisState } from "@/hooks/useVideoAnalysis";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Download, ExternalLink, Eye } from "lucide-react";
import JobResults from "@/components/analytics/JobResults";
import { ErrorBox } from "@/components/analytics/JobResultsPanel";
import { type JobResultsData, loadJobResults } from "@/lib/jobResults";

/** The real results of one queue item's job, as the Analytics page shows them. */
export default function AnalysisResultsDialog({
  video,
}: {
  video: VideoAnalysisState;
}) {
  const {
    viewModalOpen,
    setViewModalOpen,
    selectedAnalysisItem: item,
    handleDownloadFromQueue,
  } = video;
  const jobId = item?.jobId ?? null;
  // Reload when a retry finishes and the item's status changes.
  const status = item?.status;

  const [data, setData] = useState<JobResultsData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!viewModalOpen || !jobId) return;
    let cancelled = false;
    setData(null);
    setError(null);
    loadJobResults(jobId)
      .then((result) => !cancelled && setData(result))
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [viewModalOpen, jobId, status]);

  return (
    <Dialog open={viewModalOpen} onOpenChange={setViewModalOpen}>
      <DialogContent className="max-w-4xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Eye className="w-5 h-5" />
            Analysis Results: {item?.name}
          </DialogTitle>
          <DialogDescription>
            Player tracking and crowd monitoring results for this upload
          </DialogDescription>
        </DialogHeader>

        {!jobId ? (
          <ErrorBox message="This upload never reached the backend, so there are no results." />
        ) : error ? (
          <ErrorBox message={error} />
        ) : !data ? (
          <div className="space-y-4" aria-busy="true" aria-label="Loading results">
            <Skeleton className="h-40 w-full rounded-xl" />
            <Skeleton className="h-72 w-full rounded-xl" />
          </div>
        ) : (
          <JobResults
            job={data.job}
            analytics={data.analytics}
            analyticsError={data.analyticsError}
          />
        )}

        <div className="flex flex-wrap justify-end gap-2 pt-4 border-t">
          {jobId && (
            <Button variant="outline" size="sm" asChild>
              <Link to={`/analytics?jobId=${encodeURIComponent(jobId)}`}>
                <ExternalLink className="w-4 h-4 mr-1" />
                Open in Analytics
              </Link>
            </Button>
          )}
          {item && jobId && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleDownloadFromQueue(item)}
            >
              <Download className="w-4 h-4 mr-1" />
              Export JSON
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setViewModalOpen(false)}
          >
            Close
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
