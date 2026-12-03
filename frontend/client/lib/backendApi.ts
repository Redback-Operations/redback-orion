// The one typed client for the Orion backend gateway. Each function calls one
// endpoint and returns the response type from @shared/api, so pages don't
// write URLs, headers or error handling themselves.
//
//   import { backendApi } from "@/lib/backendApi";
//   const { job_id } = await backendApi.uploadVideo(file);
//   const final = await backendApi.pollJobStatus(job_id, {
//     onUpdate: (s) => setProgress(s.progress),
//   });
//
// What it handles for you:
// - Uses BACKEND_URL, so nothing hardcodes http://localhost:8000.
// - Adds "Authorization: Bearer <token>" to protected endpoints.
// - On a 401, swaps the refresh token for a new pair and retries once, as
//   backend/API_CONTRACT.md asks. If that fails, it clears the stored session
//   and calls onSessionExpired (the default does nothing; the page decides
//   whether to redirect).
// - Throws ApiError with a readable message and the HTTP status on failure.
//
// Players: getPlayers() in client/lib/players.ts still loads and converts the
// player list for the screens. backendApi.getPlayers() returns the raw rows.

import type {
  AdminCreateUserRequest,
  AdminResetPasswordResponse,
  AnalysisResponse,
  AnalyticsResponse,
  AuthResponse,
  CreatePlayerRequest,
  CreatePlayerResponse,
  CrowdResponse,
  DirectCrowdResponse,
  DirectPlayerTrackingResponse,
  HealthResponse,
  JobDetail,
  JobListResponse,
  JobRecoveryResponse,
  JobStatusResponse,
  ListJobsParams,
  LoginRequest,
  MessageResponse,
  PlayerResponse,
  PlayerTrackingResponse,
  RegisterRequest,
  RetryJobResponse,
  UploadPlayersExcelResponse,
  UploadResponse,
  UserListResponse,
  UserResponse,
  UserRole,
  Uuid,
} from "@shared/api";
import { FINAL_JOB_STATUSES } from "@shared/api";
import { BACKEND_URL } from "@/lib/config";
import {
  clearAuthSession,
  getAccessToken,
  getRefreshToken,
  saveAuthSession,
} from "@/lib/auth";
import { getFriendlyErrorMessage } from "@/lib/errors";

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

/**
 * Thrown by every backendApi function when a request fails.
 * `status` is the HTTP status, or 0 when the server couldn't be reached.
 * `message` is safe to show to users. `body` is the raw error response.
 */
export class ApiError extends Error {
  readonly status: number;
  readonly body: unknown;

  constructor(status: number, message: string, body: unknown = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }
}

export const isApiError = (error: unknown): error is ApiError =>
  error instanceof ApiError;

// ---------------------------------------------------------------------------
// Client
// ---------------------------------------------------------------------------

export interface BackendClientOptions {
  /** Defaults to BACKEND_URL from client/lib/config.ts. */
  baseUrl?: string;
  /** Defaults to the global fetch. Tests can pass a fake. */
  fetch?: typeof fetch;
  /** Called once the session can't be refreshed and has been cleared. */
  onSessionExpired?: () => void;
}

type QueryValue = string | number | boolean | null | undefined;

interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  /** A plain object is sent as JSON; FormData is sent as multipart. */
  body?: unknown;
  query?: Record<string, QueryValue>;
  /** Send the access token and refresh on 401. Default true. */
  auth?: boolean;
  /** How to read a successful response. Default "json". */
  responseType?: "json" | "blob";
}

export interface PollJobOptions {
  /** Milliseconds between checks. Default 4000, as the contract recommends. */
  intervalMs?: number;
  /** Called with every status response, including the last one. */
  onUpdate?: (status: JobStatusResponse) => void;
  /** Stops polling; the promise rejects with an AbortError. */
  signal?: AbortSignal;
}

const abortError = () => new DOMException("Polling was stopped", "AbortError");

const wait = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(abortError());
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError());
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });

/** Builds FormData from an object, skipping null and undefined values. */
const toFormData = (fields: object): FormData => {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (value === null || value === undefined) continue;
    form.append(key, value instanceof Blob ? value : String(value));
  }
  return form;
};

const enc = encodeURIComponent;

export function createBackendClient(options: BackendClientOptions = {}) {
  const baseUrl = (options.baseUrl ?? BACKEND_URL).replace(/\/+$/, "");
  // Looked up on each call so tests can stub the global fetch.
  const doFetch = (input: string, init: RequestInit) =>
    (options.fetch ?? globalThis.fetch)(input, init);

  // Several requests can get a 401 at once; they share one refresh call,
  // because the backend revokes a refresh token as soon as it's used.
  let refreshing: Promise<boolean> | null = null;

  const buildUrl = (path: string, query?: Record<string, QueryValue>) => {
    const url = `${baseUrl}${path}`;
    if (!query) return url;
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== null && value !== undefined) params.set(key, String(value));
    }
    const text = params.toString();
    return text ? `${url}?${text}` : url;
  };

  const send = async (
    path: string,
    opts: RequestOptions,
  ): Promise<Response> => {
    const headers = new Headers({ Accept: "application/json" });
    let body: BodyInit | undefined;

    if (opts.body instanceof FormData) {
      // Let the browser set the multipart Content-Type and boundary.
      body = opts.body;
    } else if (opts.body !== undefined) {
      headers.set("Content-Type", "application/json");
      body = JSON.stringify(opts.body);
    }

    if (opts.auth !== false) {
      const token = getAccessToken();
      if (token) headers.set("Authorization", `Bearer ${token}`);
    }

    try {
      return await doFetch(buildUrl(path, opts.query), {
        method: opts.method ?? "GET",
        headers,
        body,
      });
    } catch {
      throw new ApiError(
        0,
        "Can't reach the server. Check that the backend is running and try again.",
      );
    }
  };

  const errorFrom = async (response: Response): Promise<ApiError> => {
    const data = await response.json().catch(() => null);
    const message = data?.detail
      ? getFriendlyErrorMessage(data)
      : `Request failed (error ${response.status})`;
    return new ApiError(response.status, message, data);
  };

  /** Gets a new token pair. Returns false if that isn't possible. */
  const refreshSession = (): Promise<boolean> => {
    if (!refreshing) {
      refreshing = (async () => {
        const refreshToken = getRefreshToken();
        if (!refreshToken) return false;
        try {
          const response = await send("/auth/refresh", {
            method: "POST",
            body: { refresh_token: refreshToken },
            auth: false,
          });
          if (!response.ok) return false;
          saveAuthSession((await response.json()) as AuthResponse);
          return true;
        } catch {
          return false;
        }
      })().finally(() => {
        refreshing = null;
      });
    }
    return refreshing;
  };

  async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
    let response = await send(path, opts);

    if (response.status === 401 && opts.auth !== false) {
      if (await refreshSession()) {
        response = await send(path, opts);
      }
      if (response.status === 401) {
        clearAuthSession();
        options.onSessionExpired?.();
      }
    }

    if (!response.ok) throw await errorFrom(response);

    if (opts.responseType === "blob") return (await response.blob()) as T;
    return (await response.json().catch(() => null)) as T;
  }

  /** Saves the tokens from a login-style response, then returns it. */
  const startSession = (auth: AuthResponse): AuthResponse => {
    saveAuthSession(auth);
    return auth;
  };

  const getJobStatus = (jobId: Uuid) =>
    request<JobStatusResponse>(`/status/${enc(jobId)}`);

  return {
    // ---- Health ----------------------------------------------------------
    getHealth: () => request<HealthResponse>("/health", { auth: false }),

    // ---- Auth ------------------------------------------------------------
    /** Creates an account and stores the session (no separate login needed). */
    register: async (body: RegisterRequest) =>
      startSession(
        await request<AuthResponse>("/auth/register", {
          method: "POST",
          body,
          auth: false,
        }),
      ),

    /** Logs in and stores the session. */
    login: async (body: LoginRequest) =>
      startSession(
        await request<AuthResponse>("/auth/login", {
          method: "POST",
          body,
          auth: false,
        }),
      ),

    /** Logs in with a Microsoft ID token from MSAL and stores the session. */
    loginWithMicrosoft: async (idToken: string) =>
      startSession(
        await request<AuthResponse>("/auth/microsoft", {
          method: "POST",
          body: { id_token: idToken },
          auth: false,
        }),
      ),

    /**
     * Revokes the refresh token and clears the stored session. The session
     * is cleared even if the request fails. Doesn't redirect.
     */
    logout: async (): Promise<void> => {
      const refreshToken = getRefreshToken();
      try {
        if (refreshToken) {
          await request<MessageResponse>("/auth/logout", {
            method: "POST",
            body: { refresh_token: refreshToken },
            auth: false,
          });
        }
      } finally {
        clearAuthSession();
      }
    },

    getMe: () => request<UserResponse>("/auth/me"),

    forgotPassword: (email: string) =>
      request<MessageResponse>("/auth/forgot-password", {
        method: "POST",
        body: { email },
        auth: false,
      }),

    /** `token` comes from the reset link in the email. */
    resetPassword: (token: string, newPassword: string) =>
      request<MessageResponse>("/auth/reset-password", {
        method: "POST",
        body: { token, new_password: newPassword },
        auth: false,
      }),

    // ---- Admin (admin role only) -----------------------------------------
    listUsers: () => request<UserListResponse>("/auth/users"),

    getUser: (userId: Uuid) =>
      request<UserResponse>(`/auth/users/${enc(userId)}`),

    updateUserRole: (userId: Uuid, role: UserRole) =>
      request<UserResponse>(`/auth/users/${enc(userId)}/role`, {
        method: "PUT",
        body: { role },
      }),

    adminCreateUser: (body: AdminCreateUserRequest) =>
      request<UserResponse>("/auth/admin/users", { method: "POST", body }),

    adminResetPassword: (userId: Uuid, newPassword: string) =>
      request<AdminResetPasswordResponse>(
        `/auth/admin/users/${enc(userId)}/reset-password`,
        { method: "PUT", body: { new_password: newPassword } },
      ),

    /** Pass null to unlink the account from its player. */
    updatePlayerLink: (userId: Uuid, playerId: number | null) =>
      request<UserResponse>(`/auth/admin/users/${enc(userId)}/player-link`, {
        method: "PUT",
        body: { player_id: playerId },
      }),

    // ---- Upload and jobs -------------------------------------------------
    /** Uploads a .mp4, .avi or .mov file and starts analysis. */
    uploadVideo: (file: File | Blob) =>
      request<UploadResponse>("/upload", {
        method: "POST",
        body: toFormData({ file }),
      }),

    getJobStatus,

    /**
     * Checks /status/{jobId} until the job is no longer "processing", then
     * resolves with the last response. Resolves (doesn't reject) for
     * "failed" jobs: check `status` and `error` on the result.
     */
    pollJobStatus: async (
      jobId: Uuid,
      { intervalMs = 4000, onUpdate, signal }: PollJobOptions = {},
    ): Promise<JobStatusResponse> => {
      for (;;) {
        if (signal?.aborted) throw abortError();
        const status = await getJobStatus(jobId);
        onUpdate?.(status);
        if (FINAL_JOB_STATUSES.includes(status.status)) return status;
        await wait(intervalMs, signal);
      }
    },

    listJobs: ({ page = 1, limit = 10 }: ListJobsParams = {}) =>
      request<JobListResponse>("/jobs", { query: { page, limit } }),

    getJob: (jobId: Uuid) => request<JobDetail>(`/jobs/${enc(jobId)}`),

    /**
     * The heatmap PNG. It needs the login token, so it can't go straight
     * into <img src>; use URL.createObjectURL(blob) and revoke it after.
     */
    getJobHeatmap: (jobId: Uuid) =>
      request<Blob>(`/jobs/${enc(jobId)}/heatmap`, { responseType: "blob" }),

    /** Re-runs the failed service. Only for "partial" jobs. Poll again after. */
    retryJob: (jobId: Uuid) =>
      request<RetryJobResponse>(`/jobs/${enc(jobId)}/retry`, {
        method: "POST",
      }),

    recoverJob: (jobId: Uuid) =>
      request<JobRecoveryResponse>(`/jobs/${enc(jobId)}/recover`, {
        method: "POST",
      }),

    deleteJob: (jobId: Uuid) =>
      request<MessageResponse>(`/jobs/${enc(jobId)}`, { method: "DELETE" }),

    // ---- Results for one job --------------------------------------------
    getAnalysis: (jobId: Uuid) =>
      request<AnalysisResponse>(`/api/analysis/${enc(jobId)}`),

    getAnalytics: (jobId: Uuid) =>
      request<AnalyticsResponse>(`/api/analytics/${enc(jobId)}`),

    getPlayerTracking: (jobId: Uuid) =>
      request<PlayerTrackingResponse>(`/api/player-tracking/${enc(jobId)}`),

    getCrowd: (jobId: Uuid) =>
      request<CrowdResponse>(`/api/crowd/${enc(jobId)}`),

    // ---- Players ---------------------------------------------------------
    /** Raw player rows. Screens should use getPlayers() from players.ts. */
    getPlayers: () => request<PlayerResponse[]>("/api/players"),

    getPlayer: (playerId: number) =>
      request<PlayerResponse>(`/api/player/${enc(String(playerId))}`),

    /** Sent as multipart form data, which is what the backend reads. */
    createPlayer: (player: CreatePlayerRequest) =>
      request<CreatePlayerResponse>("/api/player", {
        method: "POST",
        body: toFormData(player),
      }),

    deletePlayer: (playerId: number) =>
      request<MessageResponse>(`/api/player/${enc(String(playerId))}`, {
        method: "DELETE",
      }),

    /** Imports players from an .xlsx file with name, team and position columns. */
    uploadPlayersExcel: (file: File | Blob) =>
      request<UploadPlayersExcelResponse>("/api/players/upload-excel", {
        method: "POST",
        body: toFormData({ file }),
      }),

    // ---- Direct processing (skips the job system) ------------------------
    runPlayerTracking: (file: File | Blob) =>
      request<DirectPlayerTrackingResponse>("/api/players", {
        method: "POST",
        body: toFormData({ file }),
      }),

    runCrowdDetection: (file: File | Blob) =>
      request<DirectCrowdResponse>("/api/crowd", {
        method: "POST",
        body: toFormData({ file }),
      }),
  };
}

export type BackendClient = ReturnType<typeof createBackendClient>;

/** The app-wide client. */
export const backendApi = createBackendClient();
