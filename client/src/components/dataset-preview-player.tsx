import { useMemo, useState } from "react";

import type { EpisodeSummary, RobotSpec } from "@shared/marketplace";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type Props = {
  listingId: string;
  robots: RobotSpec[];
  episode: EpisodeSummary;
  /** Optional override for the preview video URL (e.g. capture multi-view selection). */
  previewUrl?: string;
};

function percent(v: number) {
  return `${Math.round(v * 100)}%`;
}

export function DatasetPreviewPlayer({ listingId, robots, episode, previewUrl }: Props) {
  const [robotId, setRobotId] = useState(episode.validations[0]?.robotId ?? robots[0]?.id ?? "");
  const validation = useMemo(
    () => episode.validations.find((v) => v.robotId === robotId) ?? episode.validations[0],
    [episode, robotId],
  );

  const robot = robots.find((r) => r.id === robotId);

  const replayUrl = previewUrl ?? `/api/marketplace/listings/${listingId}/preview/replay.mp4`;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center justify-between">
          <span>
            Episode {episode.index} Preview
            <span className="ml-2 text-sm font-normal text-muted-foreground">({episode.durationSec}s)</span>
          </span>
          <div className="flex items-center gap-2">
            <Badge variant="outline">{episode.scene}</Badge>
            <Badge variant="secondary">{episode.fps} fps</Badge>
          </div>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Preview viewer */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <div className="relative aspect-video w-full overflow-hidden rounded-lg border bg-muted">
              <video className="h-full w-full" controls preload="metadata">
                <source src={replayUrl} type="video/mp4" />
              </video>
            </div>
            <div className="mt-2 text-xs text-muted-foreground">
              Preview source: <span className="font-mono">{replayUrl}</span>
            </div>
          </div>

          <div className="space-y-3">
            <div className="space-y-2">
              <div className="text-sm font-medium">Robot</div>
              <Select value={robotId} onValueChange={setRobotId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {robots.map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {r.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="rounded-lg border p-3">
              <div className="text-sm font-medium">Validation</div>
              <div className="mt-2 grid gap-2 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">IK success</span>
                  <span className="font-mono">{percent(validation?.ikSuccessRate ?? 0)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Hard violations</span>
                  <span className="font-mono">{validation?.hardViolations ?? 0}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Max joint jump</span>
                  <span className="font-mono">{(validation?.maxJointJump ?? 0).toFixed(3)}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Max EE jump</span>
                  <span className="font-mono">{(validation?.maxEeJump ?? 0).toFixed(3)}</span>
                </div>
              </div>
            </div>

            <div className="rounded-lg border p-3">
              <div className="text-sm font-medium">Episode metadata</div>
              <div className="mt-2 grid gap-2 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Frames</span>
                  <span className="font-mono">{episode.frames}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Skills</span>
                  <span className="truncate font-mono">{episode.skillTags.join(", ")}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
