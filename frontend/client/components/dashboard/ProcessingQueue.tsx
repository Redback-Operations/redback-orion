import type { VideoAnalysisState } from "@/hooks/useVideoAnalysis";
import { formatETA, formatTimeAgo } from "./reportUtils";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  AlertTriangle,
  CheckCircle,
  Clock,
  Download,
  Eye,
  Loader,
  RefreshCw,
  RotateCcw,
  XCircle,
} from "lucide-react";
import type { ProcessingQueueItem } from "./types";
import { COMPONENT_LABEL, canRetry, failedComponents } from "@/lib/jobQueue";
import type { JobComponent } from "@shared/api";

const STATUS_TEXT: Record<ProcessingQueueItem["status"], string> = {
  uploading: "Uploading",
  queued: "Queued",
  processing: "Processing",
  analyzing: "Analysing",
  completed: "Completed",
  partial: "Partly complete",
  failed: "Failed",
};

/** One line per service: done, failed (with the backend's reason) or running. */
function ComponentLines({ item }: { item: ProcessingQueueItem }) {
  const names = Object.keys(item.componentStatus) as JobComponent[];
  if (names.length === 0) return null;
  return (
    <div className="mt-2 grid gap-1 sm:grid-cols-2">
      {(["player", "crowd"] as JobComponent[]).map((name) => {
        const status = item.componentStatus[name];
        if (!status) return null;
        const error = item.errors?.[name];
        return (
          <div key={name} className="flex items-start gap-2 text-sm">
            <span className="mt-0.5">
              {status === "done" ? (
                <CheckCircle className="h-4 w-4 text-green-600" />
              ) : status === "failed" ? (
                <XCircle className="h-4 w-4 text-red-600" />
              ) : (
                <Loader className="h-4 w-4 animate-spin text-blue-600" />
              )}
            </span>
            <div className="min-w-0">
              <span className="font-medium text-gray-900">
                {COMPONENT_LABEL[name]}
              </span>{" "}
              <span className="text-gray-500">
                · {status === "done" ? "Done" : status === "failed" ? "Failed" : "Running"}
              </span>
              {error && <div className="break-words text-red-600">{error}</div>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// Processing queue management functions
const StatusIcon = ({ status }: { status: string }) => {
  switch (status) {
    case "completed":
      return <div className="w-3 h-3 rounded-full bg-green-500" />;
    case "partial":
      return <div className="w-3 h-3 rounded-full bg-amber-500" />;
    case "analyzing":
    case "processing":
      return <div className="w-3 h-3 rounded-full bg-blue-500 animate-pulse" />;
    case "uploading":
      return (
        <div className="w-3 h-3 rounded-full bg-yellow-500 animate-pulse" />
      );
    case "queued":
      return <div className="w-3 h-3 rounded-full bg-gray-400" />;
    case "failed":
      return <div className="w-3 h-3 rounded-full bg-red-500" />;
    default:
      return <div className="w-3 h-3 rounded-full bg-gray-300" />;
  }
};
export default function ProcessingQueue({
  video,
}: {
  video: VideoAnalysisState;
}) {
  const {
    processingQueue,
    retryProcessing,
    recheckStatus,
    removeFromQueue,
    handleViewAnalysis,
    handleDownloadFromQueue,
  } = video;

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Clock className="w-5 h-5" />
            Processing Queue
            <Badge variant="outline" className="ml-auto">
              {processingQueue.length} items
            </Badge>
          </CardTitle>
          <CardDescription>
            Track the status of your video analysis requests
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {processingQueue.map((item) => (
              <div
                key={item.id}
                className="p-4 border rounded-lg bg-gradient-to-r from-white via-gray-50 to-white"
              >
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-3">
                    <StatusIcon status={item.status} />
                    <div className="flex-1">
                      <div className="font-medium text-gray-900">
                        {item.name}
                      </div>
                      <div className="text-sm text-gray-600 flex items-center gap-2">
                        <span>{item.analysisType}</span>
                        <span>•</span>
                        <span>{item.duration}</span>
                        <span>•</span>
                        <span>{item.size}</span>
                        {item.priority === "high" && (
                          <>
                            <span>•</span>
                            <Badge
                              variant="destructive"
                              className="text-xs py-0 px-1"
                            >
                              HIGH PRIORITY
                            </Badge>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={
                        item.status === "completed"
                          ? "default"
                          : item.status === "analyzing" ||
                              item.status === "processing"
                            ? "secondary"
                            : item.status === "failed"
                              ? "destructive"
                              : "outline"
                      }
                      className={
                        item.status === "partial"
                          ? "bg-amber-100 text-amber-800 border-amber-200"
                          : undefined
                      }
                    >
                      {STATUS_TEXT[item.status]}
                    </Badge>
                    {item.retryCount > 0 && (
                      <Badge variant="outline" className="text-xs">
                        Retry #{item.retryCount}
                      </Badge>
                    )}
                  </div>
                </div>

                {(item.status === "uploading" ||
                  item.status === "processing" ||
                  item.status === "analyzing") && (
                  <div className="space-y-1">
                    <div className="flex justify-between text-sm">
                      <span className="text-gray-600">
                        {item.status === "uploading"
                          ? "Uploading file..."
                          : item.status === "processing"
                            ? "Pre-processing video..."
                            : item.status === "analyzing"
                              ? "Analyzing video content..."
                              : "Processing..."}
                      </span>
                      <span className="font-medium">
                        {Math.round(item.progress)}%
                      </span>
                    </div>
                    <Progress value={item.progress} className="h-2" />
                    <div className="text-xs text-gray-500">
                      Stage:{" "}
                      {item.processingStage
                        .replace(/_/g, " ")
                        .replace(/\b\w/g, (l) => l.toUpperCase())}
                    </div>
                  </div>
                )}

                <ComponentLines item={item} />

                {item.status === "partial" && (
                  <div className="mt-3 p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-800">
                    <div className="flex items-center gap-2 font-medium">
                      <AlertTriangle className="w-4 h-4 flex-shrink-0" />
                      {failedComponents(item).map((c) => c.label).join(" and ") ||
                        "One service"}{" "}
                      failed. The other results are available.
                    </div>
                    <div className="text-xs mt-1">
                      Retry re-runs only the part that failed.
                    </div>
                  </div>
                )}

                {item.status === "failed" && (
                  <div className="mt-3 p-3 bg-red-50 border border-red-200 rounded-lg">
                    <div className="flex items-center gap-2 text-red-800 text-sm font-medium">
                      <XCircle className="w-4 h-4 flex-shrink-0" />
                      {item.jobId
                        ? "Both player tracking and crowd monitoring failed"
                        : "The video couldn't be uploaded"}
                    </div>
                    {item.failureReason && (
                      <div className="text-sm text-red-700 mt-1 break-words">
                        {item.failureReason}
                      </div>
                    )}
                    <div className="text-xs text-red-600 mt-1">
                      {item.jobId
                        ? "This job can't be retried. Upload the video again to start a new job."
                        : "Check the file and your connection, then upload it again."}
                    </div>
                  </div>
                )}

                {item.pollError && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 p-3 bg-gray-50 border rounded-lg text-sm text-gray-700">
                    <span className="break-words">{item.pollError}</span>
                    {item.jobId && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => recheckStatus(item.id)}
                      >
                        <RefreshCw className="w-4 h-4 mr-1" />
                        Check again
                      </Button>
                    )}
                  </div>
                )}

                <div className="flex justify-between items-center mt-3">
                  <div className="flex flex-col text-sm text-gray-500">
                    <span>Uploaded: {formatTimeAgo(item.uploadTime)}</span>
                    {(item.status === "completed" || item.status === "partial") &&
                      item.completedTime && (
                      <span>
                        Completed: {formatTimeAgo(item.completedTime)}
                      </span>
                    )}
                    {item.estimatedCompletion &&
                      item.status !== "completed" && (
                        <span>ETA: {formatETA(item.estimatedCompletion)}</span>
                      )}
                  </div>
                  <div className="flex flex-wrap justify-end gap-2">
                    {(item.status === "completed" ||
                      item.status === "partial") && (
                      <>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleViewAnalysis(item)}
                          className="text-blue-600 border-blue-600 hover:bg-blue-50"
                        >
                          <Eye className="w-4 h-4 mr-1" />
                          View
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleDownloadFromQueue(item)}
                          className="text-green-600 border-green-600 hover:bg-green-50"
                        >
                          <Download className="w-4 h-4 mr-1" />
                          Export JSON
                        </Button>
                      </>
                    )}
                    {item.status === "partial" && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => retryProcessing(item.id)}
                        disabled={!canRetry(item)}
                        className="text-amber-700 border-amber-600 hover:bg-amber-50"
                      >
                        <RotateCcw className="w-4 h-4 mr-1" />
                        {item.isRetrying ? "Retrying..." : "Retry failed part"}
                      </Button>
                    )}
                    {item.status === "failed" && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => removeFromQueue(item.id)}
                        className="text-red-600 border-red-600 hover:bg-red-50"
                      >
                        Remove
                      </Button>
                    )}
                    {(item.status === "queued" ||
                      item.status === "uploading") && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => removeFromQueue(item.id)}
                        className="text-gray-600"
                      >
                        Cancel
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            ))}

            {processingQueue.length === 0 && (
              <div className="text-center py-8 text-gray-500">
                <Clock className="w-12 h-12 mx-auto mb-3 text-gray-300" />
                <p>No items in processing queue</p>
                <p className="text-sm">Upload a video to start analysis</p>
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </>
  );
}
