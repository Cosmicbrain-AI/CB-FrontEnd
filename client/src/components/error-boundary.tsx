import React from "react";

import { reportClientError } from "@/lib/clientErrorReporting";

type Props = {
  children: React.ReactNode;
};

type State = {
  error: Error | null;
  errorInfo: React.ErrorInfo | null;
};

/**
 * Global React error boundary.
 *
 * We intentionally show a visible failure state instead of a blank screen.
 * In production, we should avoid leaking stack traces, but during local dev
 * this is the fastest way to identify regressions (including auth / routing).
 */
export class ErrorBoundary extends React.Component<Props, State> {
  state: State = { error: null, errorInfo: null };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    // Keep a reference for rendering.
    this.setState({ error, errorInfo });
    // Always log to console for devtools.
    // eslint-disable-next-line no-console
    console.error("[ErrorBoundary] Uncaught error", error, errorInfo);

    // Also send to server so we can debug headless / remote environments.
    void reportClientError(error);
  }

  render() {
    if (!this.state.error) {
      return this.props.children;
    }

    const isDev = import.meta.env.DEV;

    return (
      <div className="min-h-screen bg-background p-6">
        <div className="mx-auto max-w-3xl space-y-4 rounded-lg border border-destructive/30 bg-background/60 p-4">
          <div className="text-lg font-semibold text-destructive">App crashed</div>
          <div className="text-sm text-muted-foreground">
            The UI hit an uncaught runtime error. This should never ship as a blank screen.
          </div>

          <div className="rounded-md border bg-background p-3 font-mono text-xs">
            {this.state.error.name}: {this.state.error.message}
          </div>

          {isDev && this.state.errorInfo?.componentStack ? (
            <details className="rounded-md border bg-background p-3">
              <summary className="cursor-pointer text-sm font-medium">Component stack</summary>
              <pre className="mt-2 whitespace-pre-wrap break-words font-mono text-xs text-muted-foreground">
                {this.state.errorInfo.componentStack}
              </pre>
            </details>
          ) : null}

          <div className="text-xs text-muted-foreground">
            Check your browser console for the full stack trace.
          </div>
        </div>
      </div>
    );
  }
}
