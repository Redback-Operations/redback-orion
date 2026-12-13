import { useCallback, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import MobileNavigation from "@/components/MobileNavigation";
import JobPicker from "@/components/analytics/JobPicker";
import JobResultsPanel, {
  EmptyCard,
  ErrorBox,
} from "@/components/analytics/JobResultsPanel";
import { useJobAnalytics } from "@/hooks/useJobAnalytics";
import { Loader, Upload } from "lucide-react";

/**
 * Results for one analysed video. The selected job lives in ?jobId= so a
 * link opens it directly. Shares its data (useJobAnalytics) and panels with
 * the dashboard's Analytics tab.
 */
export default function Analytics() {
  const [searchParams, setSearchParams] = useSearchParams();
  const jobId = searchParams.get("jobId");

  const selectJob = useCallback(
    (id: string | null, replace = false) => {
      const next = new URLSearchParams(searchParams);
      if (id) next.set("jobId", id);
      else next.delete("jobId");
      setSearchParams(next, { replace });
    },
    [searchParams, setSearchParams],
  );

  const state = useJobAnalytics(jobId, selectJob);
  const { isDemo, isUploading, uploadError } = state;

  const fileInput = useRef<HTMLInputElement>(null);
  const chooseFile = () => fileInput.current?.click();

  return (
    <div className="min-h-screen bg-gradient-to-br from-green-50 via-white to-blue-50">
      <MobileNavigation />

      <div className="lg:ml-64 pb-16 lg:pb-0">
        <div className="mx-auto max-w-7xl space-y-4 p-4">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="text-3xl font-bold text-gray-900">Analytics</h1>
              <p className="text-gray-600">Results for one analysed video</p>
            </div>

            {!isDemo && (
              <>
                <input
                  ref={fileInput}
                  type="file"
                  accept=".mp4,.mov,.avi,video/mp4,video/quicktime,video/x-msvideo"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (file) void state.upload(file);
                  }}
                />
                <Button variant="outline" onClick={chooseFile} disabled={isUploading}>
                  {isUploading ? (
                    <Loader className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <Upload className="mr-2 h-4 w-4" />
                  )}
                  {isUploading ? "Uploading..." : "Upload video"}
                </Button>
              </>
            )}
          </div>

          {uploadError && <ErrorBox message={uploadError} />}

          {isDemo ? (
            <EmptyCard
              title="Sign in to see analytics"
              body="The demo account has no analysed videos. Sign in with a registered account to upload a video and see its results."
            />
          ) : (
            <>
              <JobPicker state={state} />
              <JobResultsPanel
                state={state}
                emptyAction={
                  <Button onClick={chooseFile} disabled={isUploading}>
                    <Upload className="mr-2 h-4 w-4" /> Upload video
                  </Button>
                }
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
