import type { ReactNode } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Download, RefreshCw, RotateCcw } from "lucide-react";
import type { JobAnalyticsState } from "@/hooks/useJobAnalytics";
import { hasResults, jobOptionLabel } from "@/lib/jobResults";

/**
 * Job dropdown plus Refresh / Retry / Export for the selected job.
 * `extraActions` adds screen-specific buttons (e.g. "Open full page").
 */
export default function JobPicker({
  state,
  extraActions,
  id = "job-picker",
}: {
  state: JobAnalyticsState;
  extraActions?: ReactNode;
  id?: string;
}) {
  const { jobs, jobsState, jobsError, jobId, selectJob, job, isRetrying } = state;

  return (
    <Card>
      <CardContent className="flex flex-wrap items-center gap-3 p-4">
        <label htmlFor={id} className="text-sm font-medium text-gray-700">
          Video analysis
        </label>
        {jobsState === "loading" ? (
          <Skeleton className="h-10 w-72" />
        ) : (
          <Select
            value={jobId ?? undefined}
            onValueChange={(value) => selectJob(value)}
            disabled={jobs.length === 0}
          >
            <SelectTrigger id={id} className="w-full sm:w-80">
              <SelectValue placeholder={jobs.length ? "Choose a job" : "No jobs yet"} />
            </SelectTrigger>
            <SelectContent>
              {jobs.map((j) => (
                <SelectItem key={j.job_id} value={j.job_id}>
                  {jobOptionLabel(j)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <div className="ml-auto flex flex-wrap gap-2">
          <Button variant="ghost" size="sm" onClick={state.refresh}>
            <RefreshCw className="mr-2 h-4 w-4" /> Refresh
          </Button>
          {job?.status === "partial" && (
            <Button variant="outline" size="sm" onClick={state.retry} disabled={isRetrying}>
              <RotateCcw className="mr-2 h-4 w-4" />
              {isRetrying ? "Retrying..." : "Retry failed part"}
            </Button>
          )}
          {job && hasResults(job.status) && (
            <Button variant="outline" size="sm" onClick={state.exportJson}>
              <Download className="mr-2 h-4 w-4" /> Export JSON
            </Button>
          )}
          {extraActions}
        </div>
        {jobsError && <p className="w-full text-sm text-red-600">{jobsError}</p>}
      </CardContent>
    </Card>
  );
}
