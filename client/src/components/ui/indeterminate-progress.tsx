import { cn } from "@/lib/utils";

/**
 * Lightweight indeterminate progress bar.
 *
 * We use this when we can't measure progress precisely (e.g. file upload via fetch)
 * but still want a strong UX signal that work is happening.
 */
export function IndeterminateProgress({ className }: { className?: string }) {
  return <div className={cn("cb-indeterminate h-2 w-full rounded-full", className)} />;
}

