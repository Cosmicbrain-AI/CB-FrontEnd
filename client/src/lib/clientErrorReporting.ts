type ClientErrorPayload = {
  message: string;
  stack?: string;
  href: string;
  userAgent: string;
  ts: string;
};

/**
 * Send a client-side error to the server for visibility.
 *
 * This is meant for local dev + production observability.
 * The server should sanitize and store/log with request IDs.
 */
export async function reportClientError(error: Error): Promise<void> {
  try {
    const payload: ClientErrorPayload = {
      message: error.message,
      stack: error.stack,
      href: window.location.href,
      userAgent: navigator.userAgent,
      ts: new Date().toISOString(),
    };

    await fetch("/api/observability/client-error", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(payload),
    });
  } catch {
    // Swallow: error reporting must never crash the app.
  }
}

