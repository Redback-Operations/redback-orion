
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  cleanup,
  render,
  screen,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import PeakCrowdCard from "@/components/PeakCrowdCard";

const { listJobsMock, getJobMock } = vi.hoisted(() => ({
  listJobsMock: vi.fn(),
  getJobMock: vi.fn(),
}));


vi.mock("@/lib/auth", () => ({
  getAccessToken: () => "test-token",
  isDemoToken: () => false,
}));


vi.mock("@/lib/backendApi", () => ({
  backendApi: {
    listJobs: listJobsMock,
    getJob: getJobMock,
  },
  isApiError: (error: unknown) =>
    error instanceof Error && "status" in error,
}));


function mockJobsResponse(jobs: unknown[]) {
  listJobsMock.mockResolvedValue({
    total: jobs.length,
    page: 1,
    limit: 20,
    jobs,
  });
}


function renderCard(jobId?: string) {
  const path = jobId
    ? `/crowd-monitor?jobId=${jobId}`
    : "/crowd-monitor";

  return render(
    <MemoryRouter initialEntries={[path]}>
      <PeakCrowdCard />
    </MemoryRouter>
  );
}


beforeEach(() => {
  listJobsMock.mockReset();
  getJobMock.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("PeakCrowdCard job states", () => {
  it("shows a failed message when all jobs failed", async () => {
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

  it("shows the default message when no jobs exist", async () => {
    mockJobsResponse([]);

    renderCard();

    expect(
      await screen.findByText(
        /No crowd analysis yet. Upload a video to see the peak/i
      )
    ).toBeInTheDocument();
  });

  it("shows an error if loading the job list fails", async () => {
    listJobsMock.mockRejectedValue(
      Object.assign(new Error("Server error"), {
        status: 500,
      })
    );

    renderCard();

    expect(
      await screen.findByText(
        /Could not load peak crowd data/i
      )
    ).toBeInTheDocument();
  });

  it("shows a sign-in message for HTTP 401", async () => {
    listJobsMock.mockRejectedValue(
      Object.assign(new Error("Unauthorized"), {
        status: 401,
      })
    );

    renderCard();

    expect(
      await screen.findByText(
        /Session expired or signed out/i
      )
    ).toBeInTheDocument();
  });

  it("displays peak crowd data from a completed job", async () => {
    const jobId = "11111111-1111-4111-8111-111111111111";

    // Simulate a completed analysis in the job list.
    mockJobsResponse([
      {
        job_id: jobId,
        status: "done",
        created_at: "2026-12-13T00:00:00Z",
      },
    ]);

    // Simulate the backend job detail response.
    getJobMock.mockResolvedValue({
      job_id: jobId,
      status: "done",
      results: {
        crowd: {
          summary: {
            peak_person_count: 125,
            crowd_state: "stable",
            highest_risk_zone: "Zone A",
          },
          peak_crowd_frame: {
            person_count: 125,
            timestamp: 84,
            frame_id: 10,
          },
        },
      },
    });

    renderCard();

    // Check that the correct job was requested.
    expect(await screen.findByText("125")).toBeInTheDocument();

    expect(getJobMock).toHaveBeenCalledWith(jobId);

    expect(
      screen.getByText(/stable/i)
    ).toBeInTheDocument();
  });

  it("shows an error when loading job details fails", async () => {
    const jobId = "11111111-1111-4111-8111-111111111111";

    mockJobsResponse([
      {
        job_id: jobId,
        status: "done",
        created_at: "2026-12-13T00:00:00Z",
      },
    ]);

    getJobMock.mockRejectedValue(
      Object.assign(new Error("Internal Server Error"), {
        status: 500,
      })
    );

    renderCard();

    expect(
      await screen.findByText(
        /Could not load peak crowd data/i
      )
    ).toBeInTheDocument();

    expect(getJobMock).toHaveBeenCalledWith(jobId);
  });

  it("shows empty state when job details return HTTP 404", async () => {
    const jobId = "11111111-1111-4111-8111-111111111111";

    mockJobsResponse([]);

    getJobMock.mockRejectedValue(
      Object.assign(new Error("Job not found"), {
        status: 404,
      })
    );

    renderCard(jobId);

    expect(
      await screen.findByText(
        /No crowd results found for this video/i
      )
    ).toBeInTheDocument();

    expect(getJobMock).toHaveBeenCalledWith(jobId);
  });

  it("shows sign-in message when job details return HTTP 401", async () => {
    const jobId = "11111111-1111-4111-8111-111111111111";

    mockJobsResponse([]);

    getJobMock.mockRejectedValue(
      Object.assign(new Error("Unauthorized"), {
        status: 401,
      })
    );

    renderCard(jobId);

    expect(
      await screen.findByText(
        /Session expired or signed out/i
      )
    ).toBeInTheDocument();

    expect(getJobMock).toHaveBeenCalledWith(jobId);
  });



});
