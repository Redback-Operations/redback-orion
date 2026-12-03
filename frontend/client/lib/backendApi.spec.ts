import { describe, it, expect, vi, beforeEach } from "vitest";
import type { AuthResponse, JobStatusResponse } from "@shared/api";
import { ApiError, createBackendClient, isApiError } from "./backendApi";

const BASE = "http://backend.test";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const user = {
  user_id: "u-1",
  username: "sam",
  email: "sam@example.com",
  role: "user" as const,
  created_at: "2026-11-01T00:00:00Z",
};

const authResponse = (access: string, refresh?: string): AuthResponse => ({
  access_token: access,
  refresh_token: refresh,
  token_type: "bearer",
  expires_in: 3600,
  user,
});

const status = (
  value: JobStatusResponse["status"],
  progress = 0,
): JobStatusResponse => ({
  job_id: "job-1",
  status: value,
  health: value === "processing" ? "processing" : "healthy",
  progress,
  retry_count: 0,
  failed_components: [],
  component_status: {},
});

/** A fake fetch that answers each call with the next response in the list. */
function fakeFetch(...responses: Array<Response | Error>) {
  const queue = [...responses];
  return vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) => {
    const next = queue.shift();
    if (!next) throw new Error("fakeFetch: no response left for this call");
    if (next instanceof Error) throw next;
    return next;
  });
}

const call = (fetchMock: ReturnType<typeof fakeFetch>, index = 0) => {
  const [url, init] = fetchMock.mock.calls[index];
  return { url: String(url), init, headers: new Headers(init?.headers) };
};

beforeEach(() => {
  globalThis.localStorage.clear();
});

describe("requests", () => {
  it("joins the base URL and path, trimming a trailing slash", async () => {
    const fetchMock = fakeFetch(json({ gateway: "ok" }));
    const api = createBackendClient({ baseUrl: `${BASE}/`, fetch: fetchMock });

    await api.getHealth();

    expect(call(fetchMock).url).toBe(`${BASE}/health`);
  });

  it("adds the stored access token to protected requests", async () => {
    globalThis.localStorage.setItem("accessToken", "abc");
    const fetchMock = fakeFetch(json(user));
    const api = createBackendClient({ baseUrl: BASE, fetch: fetchMock });

    await api.getMe();

    expect(call(fetchMock).headers.get("Authorization")).toBe("Bearer abc");
  });

  it("doesn't send the token to public endpoints", async () => {
    globalThis.localStorage.setItem("accessToken", "abc");
    const fetchMock = fakeFetch(json({ gateway: "ok" }));
    const api = createBackendClient({ baseUrl: BASE, fetch: fetchMock });

    await api.getHealth();

    expect(call(fetchMock).headers.has("Authorization")).toBe(false);
  });

  it("sends JSON bodies with a JSON content type", async () => {
    const fetchMock = fakeFetch(json(authResponse("a")));
    const api = createBackendClient({ baseUrl: BASE, fetch: fetchMock });

    await api.login({ email: "sam@example.com", password: "pw" });

    const { init, headers } = call(fetchMock);
    expect(init?.method).toBe("POST");
    expect(headers.get("Content-Type")).toBe("application/json");
    expect(JSON.parse(init?.body as string)).toEqual({
      email: "sam@example.com",
      password: "pw",
    });
  });

  it("uploads a video as multipart without setting Content-Type", async () => {
    const fetchMock = fakeFetch(
      json({ job_id: "job-1", status: "processing", created_at: "x" }),
    );
    const api = createBackendClient({ baseUrl: BASE, fetch: fetchMock });
    const file = new File(["video"], "match.mp4", { type: "video/mp4" });

    const result = await api.uploadVideo(file);

    const { url, init, headers } = call(fetchMock);
    expect(url).toBe(`${BASE}/upload`);
    expect(init?.body).toBeInstanceOf(FormData);
    expect((init?.body as FormData).get("file")).toBeInstanceOf(Blob);
    expect(headers.has("Content-Type")).toBe(false);
    expect(result.job_id).toBe("job-1");
  });

  it("sends createPlayer as form fields and skips empty ones", async () => {
    const fetchMock = fakeFetch(json({ message: "ok", player: {} }));
    const api = createBackendClient({ baseUrl: BASE, fetch: fetchMock });

    await api.createPlayer({
      name: "Sam",
      team: "CAR",
      position: "Mid",
      jerseyNumber: 9,
      notes: null,
    });

    const form = call(fetchMock).init?.body as FormData;
    expect(form.get("name")).toBe("Sam");
    expect(form.get("jerseyNumber")).toBe("9");
    expect(form.has("notes")).toBe(false);
  });

  it("builds the jobs query string with defaults", async () => {
    const fetchMock = fakeFetch(
      json({ total: 0, page: 1, limit: 10, jobs: [] }),
      json({ total: 0, page: 2, limit: 5, jobs: [] }),
    );
    const api = createBackendClient({ baseUrl: BASE, fetch: fetchMock });

    await api.listJobs();
    await api.listJobs({ page: 2, limit: 5 });

    expect(call(fetchMock, 0).url).toBe(`${BASE}/jobs?page=1&limit=10`);
    expect(call(fetchMock, 1).url).toBe(`${BASE}/jobs?page=2&limit=5`);
  });

  it("encodes ids in the path", async () => {
    const fetchMock = fakeFetch(json({}));
    const api = createBackendClient({ baseUrl: BASE, fetch: fetchMock });

    await api.getJob("a/b");

    expect(call(fetchMock).url).toBe(`${BASE}/jobs/a%2Fb`);
  });

  it("returns the heatmap as a Blob", async () => {
    const fetchMock = fakeFetch(
      new Response("png", {
        status: 200,
        headers: { "Content-Type": "image/png" },
      }),
    );
    const api = createBackendClient({ baseUrl: BASE, fetch: fetchMock });

    const blob = await api.getJobHeatmap("job-1");

    expect(call(fetchMock).url).toBe(`${BASE}/jobs/job-1/heatmap`);
    expect(blob.type).toBe("image/png");
    // Checked by size, not contents: on Node 25+ jsdom's Blob has no .text(),
    // and new Response(blob) reads it as the string "[object Blob]".
    expect(blob.size).toBe(3);
  });
});

describe("errors", () => {
  it("throws ApiError with the backend's detail message and status", async () => {
    const fetchMock = fakeFetch(
      json({ detail: "Only partial jobs can be retried" }, 400),
    );
    const api = createBackendClient({ baseUrl: BASE, fetch: fetchMock });

    const error = await api.retryJob("job-1").catch((e) => e);

    expect(isApiError(error)).toBe(true);
    expect(error.status).toBe(400);
    expect(error.message).toBe("Only partial jobs can be retried");
    expect(error.body).toEqual({ detail: "Only partial jobs can be retried" });
  });

  it("joins validation error messages", async () => {
    const fetchMock = fakeFetch(
      json(
        {
          detail: [
            { loc: ["body", "email"], msg: "invalid email", type: "x" },
            { loc: ["body", "password"], msg: "field required", type: "y" },
          ],
        },
        422,
      ),
    );
    const api = createBackendClient({ baseUrl: BASE, fetch: fetchMock });

    await expect(
      api.register({ username: "s", email: "bad", password: "" }),
    ).rejects.toThrow("invalid email, field required");
  });

  it("falls back to the status code when the body isn't JSON", async () => {
    const fetchMock = fakeFetch(new Response("Bad Gateway", { status: 502 }));
    const api = createBackendClient({ baseUrl: BASE, fetch: fetchMock });

    await expect(api.getHealth()).rejects.toThrow("Request failed (error 502)");
  });

  it("uses status 0 and a readable message when the server can't be reached", async () => {
    const fetchMock = fakeFetch(new TypeError("Failed to fetch"));
    const api = createBackendClient({ baseUrl: BASE, fetch: fetchMock });

    const error = await api.getHealth().catch((e) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(0);
    expect(error.message).toMatch(/can't reach the server/i);
  });
});

describe("session", () => {
  it("stores both tokens and the user after login", async () => {
    const fetchMock = fakeFetch(json(authResponse("access-1", "refresh-1")));
    const api = createBackendClient({ baseUrl: BASE, fetch: fetchMock });

    await api.login({ email: "sam@example.com", password: "pw" });

    expect(globalThis.localStorage.getItem("accessToken")).toBe("access-1");
    expect(globalThis.localStorage.getItem("refreshToken")).toBe("refresh-1");
    expect(JSON.parse(globalThis.localStorage.getItem("user")!)).toEqual(user);
  });

  it("doesn't clear the session when login itself returns 401", async () => {
    globalThis.localStorage.setItem("accessToken", "keep");
    const onSessionExpired = vi.fn();
    const fetchMock = fakeFetch(
      json({ detail: "Invalid email or password" }, 401),
    );
    const api = createBackendClient({
      baseUrl: BASE,
      fetch: fetchMock,
      onSessionExpired,
    });

    await expect(
      api.login({ email: "sam@example.com", password: "wrong" }),
    ).rejects.toThrow("Invalid email or password");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(globalThis.localStorage.getItem("accessToken")).toBe("keep");
    expect(onSessionExpired).not.toHaveBeenCalled();
  });

  it("refreshes on 401 and retries the request with the new token", async () => {
    globalThis.localStorage.setItem("accessToken", "old-access");
    globalThis.localStorage.setItem("refreshToken", "old-refresh");
    const fetchMock = fakeFetch(
      json({ detail: "Token expired" }, 401),
      json(authResponse("new-access", "new-refresh")),
      json(user),
    );
    const api = createBackendClient({ baseUrl: BASE, fetch: fetchMock });

    await expect(api.getMe()).resolves.toEqual(user);

    const refresh = call(fetchMock, 1);
    expect(refresh.url).toBe(`${BASE}/auth/refresh`);
    expect(JSON.parse(refresh.init?.body as string)).toEqual({
      refresh_token: "old-refresh",
    });
    expect(refresh.headers.has("Authorization")).toBe(false);
    expect(call(fetchMock, 2).headers.get("Authorization")).toBe(
      "Bearer new-access",
    );
    expect(globalThis.localStorage.getItem("refreshToken")).toBe("new-refresh");
  });

  it("shares one refresh between requests that fail at the same time", async () => {
    globalThis.localStorage.setItem("accessToken", "old-access");
    globalThis.localStorage.setItem("refreshToken", "old-refresh");
    const fetchMock = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      const path = String(url).replace(BASE, "");
      if (path === "/auth/refresh") {
        return json(authResponse("new-access", "new-refresh"));
      }
      const token = new Headers(init?.headers).get("Authorization");
      return token === "Bearer new-access"
        ? json({ ok: path })
        : json({ detail: "Token expired" }, 401);
    });
    const api = createBackendClient({ baseUrl: BASE, fetch: fetchMock });

    await Promise.all([api.getMe(), api.getJob("job-1")]);

    const refreshCalls = fetchMock.mock.calls.filter(([url]) =>
      String(url).endsWith("/auth/refresh"),
    );
    expect(refreshCalls).toHaveLength(1);
  });

  it("clears the session and reports it when refresh fails", async () => {
    globalThis.localStorage.setItem("accessToken", "old-access");
    globalThis.localStorage.setItem("refreshToken", "old-refresh");
    globalThis.localStorage.setItem("user", JSON.stringify(user));
    const onSessionExpired = vi.fn();
    const fetchMock = fakeFetch(
      json({ detail: "Not authenticated" }, 401),
      json({ detail: "Refresh token has been revoked" }, 401),
    );
    const api = createBackendClient({
      baseUrl: BASE,
      fetch: fetchMock,
      onSessionExpired,
    });

    const error = await api.getMe().catch((e) => e);

    expect(error.status).toBe(401);
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
    expect(globalThis.localStorage.getItem("accessToken")).toBeNull();
    expect(globalThis.localStorage.getItem("refreshToken")).toBeNull();
    expect(globalThis.localStorage.getItem("user")).toBeNull();
  });

  it("clears the session without calling refresh when there's no refresh token", async () => {
    globalThis.localStorage.setItem("accessToken", "old-access");
    const onSessionExpired = vi.fn();
    const fetchMock = fakeFetch(json({ detail: "Not authenticated" }, 401));
    const api = createBackendClient({
      baseUrl: BASE,
      fetch: fetchMock,
      onSessionExpired,
    });

    await expect(api.getMe()).rejects.toBeInstanceOf(ApiError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
    expect(globalThis.localStorage.getItem("accessToken")).toBeNull();
  });

  it("logout revokes the refresh token and clears storage", async () => {
    globalThis.localStorage.setItem("accessToken", "a");
    globalThis.localStorage.setItem("refreshToken", "r");
    const fetchMock = fakeFetch(json({ message: "Logged out successfully" }));
    const api = createBackendClient({ baseUrl: BASE, fetch: fetchMock });

    await api.logout();

    expect(call(fetchMock).url).toBe(`${BASE}/auth/logout`);
    expect(JSON.parse(call(fetchMock).init?.body as string)).toEqual({
      refresh_token: "r",
    });
    expect(globalThis.localStorage.getItem("accessToken")).toBeNull();
    expect(globalThis.localStorage.getItem("refreshToken")).toBeNull();
  });

  it("logout still clears storage when the request fails", async () => {
    globalThis.localStorage.setItem("accessToken", "a");
    globalThis.localStorage.setItem("refreshToken", "r");
    const fetchMock = fakeFetch(new TypeError("Failed to fetch"));
    const api = createBackendClient({ baseUrl: BASE, fetch: fetchMock });

    await expect(api.logout()).rejects.toBeInstanceOf(ApiError);
    expect(globalThis.localStorage.getItem("accessToken")).toBeNull();
  });
});

describe("pollJobStatus", () => {
  it("polls until the job is finished and reports each update", async () => {
    const fetchMock = fakeFetch(
      json(status("processing", 10)),
      json(status("processing", 60)),
      json(status("done", 100)),
    );
    const api = createBackendClient({ baseUrl: BASE, fetch: fetchMock });
    const onUpdate = vi.fn();

    const final = await api.pollJobStatus("job-1", { intervalMs: 0, onUpdate });

    expect(final.status).toBe("done");
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(call(fetchMock).url).toBe(`${BASE}/status/job-1`);
    expect(onUpdate.mock.calls.map(([s]) => s.progress)).toEqual([10, 60, 100]);
  });

  it("resolves with failed jobs instead of throwing", async () => {
    const fetchMock = fakeFetch(
      json({ ...status("failed"), error: "Player: timeout | Crowd: timeout" }),
    );
    const api = createBackendClient({ baseUrl: BASE, fetch: fetchMock });

    const final = await api.pollJobStatus("job-1", { intervalMs: 0 });

    expect(final.status).toBe("failed");
    expect(final.error).toBe("Player: timeout | Crowd: timeout");
  });

  it("waits the interval between checks", async () => {
    vi.useFakeTimers();
    try {
      const fetchMock = fakeFetch(
        json(status("processing")),
        json(status("partial")),
      );
      const api = createBackendClient({ baseUrl: BASE, fetch: fetchMock });

      const polling = api.pollJobStatus("job-1");
      await vi.advanceTimersByTimeAsync(0);
      expect(fetchMock).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(3999);
      expect(fetchMock).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(1);
      await expect(polling).resolves.toMatchObject({ status: "partial" });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("stops when aborted", async () => {
    const fetchMock = vi.fn(async () => json(status("processing")));
    const api = createBackendClient({ baseUrl: BASE, fetch: fetchMock });
    const controller = new AbortController();

    const polling = api.pollJobStatus("job-1", {
      intervalMs: 10_000,
      signal: controller.signal,
    });
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    controller.abort();

    await expect(polling).rejects.toMatchObject({ name: "AbortError" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
