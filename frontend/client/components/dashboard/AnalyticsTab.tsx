import { Link } from "react-router-dom";
import type { DashboardAnalyticsState } from "@/hooks/useDashboardAnalytics";
import { Button } from "@/components/ui/button";
import { ExternalLink } from "lucide-react";
import JobPicker from "@/components/analytics/JobPicker";
import JobResultsPanel, { EmptyCard } from "@/components/analytics/JobResultsPanel";

/**
 * The dashboard's Analytics tab: results for one analysed video. Shares its
 * data and panels with the full Analytics page; uploads happen in the
 * Video Analysis tab.
 */
export default function AnalyticsTab({
  analyticsState,
  onUploadClick,
}: {
  analyticsState: DashboardAnalyticsState;
  /** Switches to the tab where videos are uploaded. */
  onUploadClick?: () => void;
}) {
  const { isDemo, jobId } = analyticsState;

  if (isDemo) {
    return (
      <EmptyCard
        title="Sign in to see analytics"
        body="The demo account has no analysed videos. Sign in with a registered account to upload a video and see its results."
      />
    );
  }

  return (
    <div className="space-y-4">
      <JobPicker
        id="dashboard-job-picker"
        state={analyticsState}
        extraActions={
          jobId && (
            <Button asChild variant="outline" size="sm">
              <Link to={`/analytics?jobId=${encodeURIComponent(jobId)}`}>
                <ExternalLink className="mr-2 h-4 w-4" /> Open full page
              </Link>
            </Button>
          )
        }
      />
      <JobResultsPanel
        state={analyticsState}
        emptyAction={
          onUploadClick && <Button onClick={onUploadClick}>Go to Video Analysis</Button>
        }
      />
    </div>
  );
}
