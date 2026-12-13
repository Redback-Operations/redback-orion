export type Role = "user" | "admin" | "player" | "coach";

export interface AuthUser {
  user_id: string;
  username: string;
  email: string;
  role: Role;
  player_id?: number | null;
  created_at: string;
}

const REFRESH_TOKEN_KEY = "refreshToken";

export function saveAuthSession(authResponse: {
  access_token: string;
  refresh_token?: string;
  user?: AuthUser | null;
}) {
  localStorage.setItem("accessToken", authResponse.access_token);
  if (authResponse.refresh_token) {
    localStorage.setItem(REFRESH_TOKEN_KEY, authResponse.refresh_token);
  }
  if (authResponse.user) {
    localStorage.setItem("user", JSON.stringify(authResponse.user));
  }
}

/** The stored refresh token, or null if the backend didn't send one. */
export function getRefreshToken(): string | null {
  try {
    return localStorage.getItem(REFRESH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function getCurrentUser(): AuthUser | null {
  const raw = localStorage.getItem("user");
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function getRole(): Role | null {
  return getCurrentUser()?.role ?? null;
}

export function isAdmin(): boolean {
  return getRole() === "admin";
}

export function clearAuthSession() {
  localStorage.removeItem("accessToken");
  // Older code stored the token under these keys too; clear them so a stale
  // token can't be picked up by getAccessToken() after logging out.
  localStorage.removeItem("access_token");
  localStorage.removeItem("authToken");
  localStorage.removeItem(REFRESH_TOKEN_KEY);
  localStorage.removeItem("user");
}

export function logout() {
  clearAuthSession();
  window.location.href = "/login";
}

export function canManagePlayers(): boolean {
  const role = getRole();
  return role === "admin" || role === "coach";
}
// Restored from 26_T1 (used by PeakCrowdCard).
// Single place that knows where the login token is stored.
// The app has historically written the token under more than one key, so the
// lookup checks each of them in order.
const TOKEN_KEYS = ["accessToken", "access_token", "authToken"] as const;

export const getAccessToken = (): string | null => {
  try {
    for (const key of TOKEN_KEYS) {
      const value = localStorage.getItem(key);
      if (value) return value;
    }
  } catch {
    // storage unavailable
  }
  return null;
};

// The built-in demo login stores a placeholder token the real backend rejects.
export const isDemoToken = (token: string | null): boolean =>
  !!token && token.startsWith("demo_");
