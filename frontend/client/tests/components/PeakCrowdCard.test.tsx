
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

const { listJobsMock } = vi.hoisted(() => ({
  listJobsMock: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  getAccessToken: () => "test-token",
  isDemoToken: () => false,
}));

vi.mock("@/lib/backendApi", () => ({
  backendApi: {
    listJobs: listJobsMock,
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

function renderCard() {
  return render(
    <MemoryRouter initialEntries={["/crowd-monitor"]}>
      <PeakCrowdCard />
    </MemoryRouter>
  );
}

beforeEach(() => {
  listJobsMock.mockReset();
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
});
