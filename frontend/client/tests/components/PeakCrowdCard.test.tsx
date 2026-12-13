
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  render,
  screen,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import PeakCrowdCard from "@/components/PeakCrowdCard";

// Mock authentication so these tests do not need
// a real backend login.
vi.mock("@/lib/auth", () => ({
  getAccessToken: () => "test-token",
  isDemoToken: () => false,
}));

function mockJobsResponse(jobs: unknown[]) {
  const fetchMock = vi.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({ jobs }),
  });

  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function renderCard() {
  return render(
    <MemoryRouter initialEntries={["/crowd-monitor"]}>
      <PeakCrowdCard />
    </MemoryRouter>
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("PeakCrowdCard job states", () => {
  it("shows failed analysis message when all jobs failed", async () => {
    mockJobsResponse([
      {
        job_id: "11111111-1111-4111-8111-111111111111",
        status: "failed",
        created_at: "2026-12-13T00:00:00Z",
      },
    ]);

    renderCard();

    expect(
      await screen.findByText(
        /Video analysis failed. No completed crowd results are available yet/i
      )
    ).toBeInTheDocument();

    expect(
      screen.queryByRole("combobox", {
        name: "Choose a video analysis",
      })
    ).not.toBeInTheDocument();
  });

  it("shows the default empty message when no jobs exist", async () => {
    mockJobsResponse([]);

    renderCard();

    expect(
      await screen.findByText(
        /No crowd analysis yet. Upload a video to see the peak/i
      )
    ).toBeInTheDocument();
  });
});
