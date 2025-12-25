export function isDevAuthEnabled() {
  return import.meta.env.VITE_DEV_AUTH === "true";
}

export function getDevAuthHeaders(): Record<string, string> {
  if (!isDevAuthEnabled()) return {};

  const userId = import.meta.env.VITE_DEV_AUTH_USER_ID;
  const role = import.meta.env.VITE_DEV_AUTH_ROLE;

  // These headers are ONLY honored by the server when NODE_ENV=test.
  // For local UI development without SuperTokens, we still use them client-side;
  // server-side enforcement for non-test environments will be tightened once
  // SuperTokens web auth is wired.
  const headers: Record<string, string> = {};
  if (userId) headers["X-Test-User-Id"] = userId;
  if (role) headers["X-Test-User-Role"] = role;
  return headers;
}

