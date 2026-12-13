
import { BACKEND_URL } from "@/lib/config";
import { getAccessToken, isDemoToken } from "@/lib/auth";
import type { CrowdResponse } from "@/lib/crowd-types";

export async function fetchCrowdAnalysis(
  jobId: string,
  signal?: AbortSignal,
): Promise<CrowdResponse | null> {
  // Make sure a job has been selected.
  const selectedJobId = jobId.trim();

  if (!selectedJobId) {
    throw new Error("Please select a video analysis job.");
  }

  // Reuse the project's existing authentication.
  const token = getAccessToken();

  if (!token || isDemoToken(token)) {
    throw new Error("Please sign in with a registered account.");
  }

  // Request crowd analysis for the selected job.
  const response = await fetch(
    `${BACKEND_URL}/api/crowd/${encodeURIComponent(selectedJobId)}`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
      },
      signal,
    },
  );

  // Handle missing results.
  if (response.status === 404) {
    return null;
  }

  // Handle expired or invalid authentication.
  if (response.status === 401 || response.status === 403) {
    throw new Error("Session expired. Please sign in again.");
  }

  // Handle other backend errors.
  if (!response.ok) {
    throw new Error(
      `Failed to load crowd analysis (HTTP ${response.status}).`,
    );
  }

  // Return the response using the existing TypeScript type.
  return (await response.json()) as CrowdResponse;
}
