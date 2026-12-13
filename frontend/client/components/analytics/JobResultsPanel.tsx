import type { ReactNode } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { AlertCircle, Loader, Video } from "lucide-react";
import type { JobAnalyticsState } from "@/hooks/useJobAnalytics";
import JobResults from "./JobResults";

/**
 * Shows the selected job in whatever state it's in: loading, error,
 * processing (live progress), failed, or its results.
 * `emptyAction` is shown when the user has no jobs yet.
 */
export default function JobResultsPanel({
  state,
  emptyAction,
}: {
  state: JobAnalyticsState;
  emptyAction?: ReactNode;
}) {
  const { jobsState, jobId, jobState, jobError, job, live } = state;

  if (jobsState === "ready" && !jobId) {
    return (
      <EmptyCard
        title="No analysed videos yet"
        body="Upload a match video to run player tracking and crowd monitoring. Its results will show here."
        action={emptyAction}
      />
    );
  }
  if (jobsState === "error" && !jobId) return null; // the picker shows the error
  if (!jobId || jobState === "loading") return <ResultsSkeleton />;
  if (jobState === "error" || !job) {
    return <ErrorBox message={jobError ?? "Couldn't load this job."} />;
  }

  if (job.status === "processing") {
    const progress = live?.progress ?? job.progress;
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Loader className="h-5 w-5 animate-spin text-blue-600" />
            Analysing video
          </CardTitle>
          <CardDescription>
            Results will appear here when processing finishes. You can leave and come back.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          <div className="flex justify-between text-sm text-gray-600">
            <span>Progress</span>
            <span>{progress}%</span>
          </div>
          <Progress value={progress} className="h-2" />
        </CardContent>
      </Card>
    );
  }

  if (job.status === "failed") {
    return (
      <ErrorBox
        title="Analysis failed"
        message={
          job.failure_reason ||
          job.errors?.player ||
          job.errors?.crowd ||
          "Both analysis services failed for this video."
        }
      />
    );
  }

  return (
    <div className="space-y-4">
      {jobError && <ErrorBox message={jobError} />}
      <JobResults job={job} analytics={state.analytics} analyticsError={state.analyticsError} />
    </div>
  );
}

export function ErrorBox({ message, title }: { message: string; title?: string }) {
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800"
    >
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
      <div>
        {title && <div className="font-medium">{title}</div>}
        <div className="break-words">{message}</div>
      </div>
    </div>
  );
}

export function EmptyCard({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <Card>
      <CardContent className="p-8 text-center">
        <Video className="mx-auto mb-4 h-14 w-14 text-gray-400" />
        <h3 className="mb-2 text-lg font-medium text-gray-900">{title}</h3>
        <p className="mx-auto mb-4 max-w-md text-gray-600">{body}</p>
        {action}
      </CardContent>
    </Card>
  );
}

function ResultsSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading results">
      <Skeleton className="h-40 w-full rounded-xl" />
      <div className="grid gap-4 xl:grid-cols-2">
        <Skeleton className="h-72 w-full rounded-xl" />
        <Skeleton className="h-72 w-full rounded-xl" />
      </div>
    </div>
  );
}
