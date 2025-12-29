export function isDevAuthEnabled() {
  return import.meta.env.VITE_DEV_AUTH === "true";
}

type DevAuthState = {
  userId: string;
  role: "seller" | "admin" | "buyer";
};

const STORAGE_KEY = "cb.devAuth";

export function getDevAuthState(): DevAuthState {
  const envUserId = import.meta.env.VITE_DEV_AUTH_USER_ID;
  const envRole = import.meta.env.VITE_DEV_AUTH_ROLE as DevAuthState["role"] | undefined;
  const fallback: DevAuthState = {
    userId: envUserId ?? "seller-user-1",
    role: envRole ?? "seller",
  };

  if (!isDevAuthEnabled()) return fallback;

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<DevAuthState>;
    if (!parsed.userId || !parsed.role) return fallback;
    return { userId: parsed.userId, role: parsed.role } as DevAuthState;
  } catch {
    return fallback;
  }
}

export function setDevAuthState(next: DevAuthState) {
  if (!isDevAuthEnabled()) return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
}

export function getDevAuthHeaders(): Record<string, string> {
  if (!isDevAuthEnabled()) return {};

  const { userId, role } = getDevAuthState();

  // These headers are ONLY honored by the server when NODE_ENV=test.
  // For local UI development without SuperTokens, we still use them client-side;
  // server-side enforcement for non-test environments will be tightened once
  // SuperTokens web auth is wired.
  const headers: Record<string, string> = {};
  headers["X-Test-User-Id"] = userId;
  headers["X-Test-User-Role"] = role;
  return headers;
}

export function withDevAuthQuery(url: string): string {
  if (!isDevAuthEnabled()) return url;
  const { userId, role } = getDevAuthState();
  try {
    const u = new URL(url, window.location.origin);
    // Use query params so <video>/<img> tags can authenticate in DEV_AUTH_BYPASS mode.
    u.searchParams.set("devUserId", userId);
    u.searchParams.set("devRole", role);
    return u.pathname + u.search;
  } catch {
    // Fallback: naive append.
    const sep = url.includes("?") ? "&" : "?";
    return `${url}${sep}devUserId=${encodeURIComponent(userId)}&devRole=${encodeURIComponent(role)}`;
  }
}
