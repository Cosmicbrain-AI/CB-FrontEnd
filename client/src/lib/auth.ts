import { getDevAuthHeaders } from "./devAuth";

export type AuthMe = {
  userId: string;
  role: "buyer" | "seller" | "admin";
  sellerStatus: "unapproved" | "approved" | "suspended";
  email: string | null;
};

export async function fetchAuthMe(): Promise<AuthMe | null> {
  const res = await fetch("/api/auth/me", { credentials: "include", headers: getDevAuthHeaders() });
  if (res.status === 401) return null;
  if (!res.ok) {
    const text = (await res.text()) || res.statusText;
    throw new Error(`${res.status}: ${text}`);
  }
  return (await res.json()) as AuthMe;
}
