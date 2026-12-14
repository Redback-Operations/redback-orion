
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
import CrowdApiPreview from "@/components/CrowdApiPreview";
import type { CrowdResponse } from "@shared/api";

// Mock the shared backend API client.
const { getCrowdMock } = vi.hoisted(() => ({
  getCrowdMock: vi.fn(),
}));

vi.mock("@/lib/backendApi", () => ({
  backendApi: {
    getCrowd: getCrowdMock,
  },
  isApiError: (error: unknown) =>
    error instanceof Error && "status" in error,
}));

const JOB_ID = "11111111-1111-4111-8111-111111111111";

// Example API response used only for testing.
const mockCrowdResponse: CrowdResponse = {
  job_id: JOB_ID,
  status: "done",
  created_at: "2026-12-13T00:00:00Z",
  updated_at: "2026-12-13T00:00:00Z",
  crowd: {
    video_id: "test-video",
    summary: {
      total_frames_processed: 100,
      peak_person_count: 125,
      crowd_state: "stable",
      highest_density_zone: "Zone A",
      highest_risk_zone: "Zone B",
    },
  },
};

function renderPreview(jobId?: string) {
  const path = jobId
    ? `/crowd-monitor?jobId=${jobId}`
    : "/crowd-monitor";

  return render(
    <MemoryRouter initialEntries={[path]}>
      <CrowdApiPreview />
    </MemoryRouter>,
  );
}

describe("CrowdApiPreview", () => {
  beforeEach(() => {
    getCrowdMock.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it("shows a message when no job is selected", () => {
    renderPreview();

    expect(
      screen.getByText(/No analysis job selected/i),
    ).toBeInTheDocument();

    expect(getCrowdMock).not.toHaveBeenCalled();
  });

  it("shows loading while waiting for the API", () => {
    getCrowdMock.mockReturnValue(
      new Promise(() => {}),
    );

    renderPreview(JOB_ID);

    expect(
      screen.getByText(/Loading crowd analysis/i),
    ).toBeInTheDocument();
  });

  it("displays successful crowd results", async () => {
    getCrowdMock.mockResolvedValue(mockCrowdResponse);

    renderPreview(JOB_ID);

    expect(
      await screen.findByText(/Job ID:/i),
    ).toHaveTextContent(JOB_ID);

    expect(
      screen.getByText(/Crowd state:/i),
    ).toHaveTextContent("stable");

    expect(getCrowdMock).toHaveBeenCalledWith(JOB_ID);
  });

  it("shows empty state for HTTP 404", async () => {
    getCrowdMock.mockRejectedValue(
      Object.assign(new Error("Not found"), {
        status: 404,
      }),
    );

    renderPreview(JOB_ID);

    expect(
      await screen.findByText(
        /No crowd analysis results available/i,
      ),
    ).toBeInTheDocument();
  });

  it("shows processing state for HTTP 409", async () => {
    getCrowdMock.mockRejectedValue(
      Object.assign(new Error("Processing"), {
        status: 409,
      }),
    );

    renderPreview(JOB_ID);

    expect(
      await screen.findByText(
        /still processing/i,
      ),
    ).toBeInTheDocument();
  });

  it("shows an authentication error for HTTP 401", async () => {
    getCrowdMock.mockRejectedValue(
      Object.assign(
        new Error("Session expired. Please sign in again."),
        { status: 401 },
      ),
    );

    renderPreview(JOB_ID);

    expect(
      await screen.findByRole("alert"),
    ).toHaveTextContent("Session expired");
  });

  it("shows an error for server failures", async () => {
    getCrowdMock.mockRejectedValue(
      new Error("Backend unavailable"),
    );

    renderPreview(JOB_ID);

    expect(
      await screen.findByRole("alert"),
    ).toHaveTextContent("Backend unavailable");
  });
});
