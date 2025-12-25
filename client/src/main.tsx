import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";
import { ThemeProvider } from "./components/theme-provider";
import { ensureSuperTokensWebInit } from "./lib/supertokens";
import { ErrorBoundary } from "./components/error-boundary";
import { reportClientError } from "./lib/clientErrorReporting";

// Global runtime error handlers so we never silently blank-screen.
// React ErrorBoundaries only catch render-phase errors, not errors during
// module initialization.
window.addEventListener("error", (evt) => {
  const err = evt.error instanceof Error ? evt.error : new Error(String(evt.error ?? evt.message));
  void reportClientError(err);
});

window.addEventListener("unhandledrejection", (evt) => {
  const reason = (evt as PromiseRejectionEvent).reason;
  const err = reason instanceof Error ? reason : new Error(String(reason));
  void reportClientError(err);
});

try {
  ensureSuperTokensWebInit();
} catch (e) {
  const err = e instanceof Error ? e : new Error(String(e));
  void reportClientError(err);

  // Render a minimal fallback. This must not rely on SuperTokens.
  const root = document.getElementById("root");
  if (root) {
    root.innerHTML = `
      <div style="padding:16px;font-family:ui-sans-serif,system-ui;max-width:960px;margin:0 auto;">
        <h1 style="font-size:18px;font-weight:600;color:#b91c1c;">Client bootstrap failed</h1>
        <p style="margin-top:8px;opacity:0.85;">${err.message.replaceAll("<", "&lt;")}</p>
        <p style="margin-top:12px;opacity:0.65;font-size:12px;">Check console + server logs (client-error) for details.</p>
      </div>
    `;
  }
  throw err;
}

createRoot(document.getElementById("root")!).render(
  <ThemeProvider defaultTheme="dark" storageKey="cosmicbrain-theme">
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </ThemeProvider>
);
