import { useCallback, useState } from "react";
import { useJobAnalytics } from "@/hooks/useJobAnalytics";

/**
 * Loads analysis jobs and holds the selected job for the dashboard's
 * Analytics tab. Created in AFLDashboard so the selection and loaded results
 * survive tab switches. The full Analytics page uses the same
 * useJobAnalytics hook but keeps the selection in ?jobId=.
 */
export function useDashboardAnalytics() {
  const [jobId, setJobId] = useState<string | null>(null);
  const selectJob = useCallback((id: string | null) => setJobId(id), []);
  return useJobAnalytics(jobId, selectJob);
}

export type DashboardAnalyticsState = ReturnType<typeof useDashboardAnalytics>;
