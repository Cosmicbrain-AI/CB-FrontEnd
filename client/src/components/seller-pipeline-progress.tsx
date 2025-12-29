import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Loader2 } from "lucide-react";

import { Progress } from "@/components/ui/progress";
import { IndeterminateProgress } from "@/components/ui/indeterminate-progress";
import type { ProcessingJob } from "@shared/schema";

type Props = {
  compact?: boolean;
};

function normalizeProgress(job: ProcessingJob) {
  const p = typeof job.progress === "number" ? job.progress : 0;
  return Math.max(0, Math.min(100, p));
}

export function SellerPipelineProgress({ compact = true }: Props) {
  const { data: jobs = [] } = useQuery<ProcessingJob[]>({
    queryKey: ["/api/jobs"],
    refetchInterval: 2000,
    retry: false,
  });

  const active = useMemo(() => {
    // Prefer the most recent non-completed job.
    const inFlight = jobs.find((j) => j.status === "processing" || j.status === "pending");
    if (inFlight) return inFlight;
    // Otherwise show most recent job as "done".
    return jobs[0] ?? null;
  }, [jobs]);

  if (!active) return null;

  const isActive = active.status === "pending" || active.status === "processing";
  const pct = normalizeProgress(active);
  const label =
    active.type === "synthetic"
      ? "Processing (Synthetic)"
      : active.type === "vla"
        ? "Processing (VLA)"
        : "Processing";

  const statusText =
    active.status === "completed"
      ? "Complete"
      : active.status === "failed"
        ? "Failed"
        : `${pct}%`;

  return (
    <div className={compact ? "w-[320px]" : "w-full"}>
      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <div className="flex items-center gap-2 min-w-0">
          {isActive ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-purple-300" />
          ) : (
            <CheckCircle2 className="h-3.5 w-3.5 text-green-400" />
          )}
          <span className="truncate">{label}</span>
        </div>
        <span className="font-mono">{statusText}</span>
      </div>

      <div className="mt-2">
        {isActive && pct === 0 ? <IndeterminateProgress /> : <Progress value={pct} className="h-2" />}
      </div>
    </div>
  );
}

