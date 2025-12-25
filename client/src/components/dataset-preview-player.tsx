import { useMemo, useState } from "react";

import type { EpisodeSummary, RobotSpec } from "@shared/marketplace";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type Props = {
  listingId: string;
  robots: RobotSpec[];
  episode: EpisodeSummary;
};

function percent(v: number) {
  return `${Math.round(v * 100)}%`;
}

export function DatasetPreviewPlayer({ listingId, robots, episode }: Props) {
  const [robotId, setRobotId] = useState(episode.validations[0]?.robotId ?? robots[0]?.id ?? "");
  const validation = useMemo(
    () => episode.validations.find((v) => v.robotId === robotId) ?? episode.validations[0],
    [episode, robotId],
  );

  const robot = robots.find((r) => r.id === robotId);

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
        {/* Placeholder viewer */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <div className="relative aspect-video w-full overflow-hidden rounded-lg border bg-muted">
              <div className="absolute inset-0 grid place-items-center">
                <div className="space-y-2 text-center">
                  <div className="text-lg font-semibold">Robot replay viewer (stub)</div>
                  <div className="text-sm text-muted-foreground">
                    Listing <span className="font-mono">{listingId}</span> • Episode
                    <span className="font-mono"> {episode.id}</span>
                  </div>
                  <div className="text-sm text-muted-foreground">
                    Selected robot: <span className="font-medium">{robot?.name ?? robotId}</span>
                  </div>
                  <div className="flex justify-center gap-2 pt-2">
                    <Button size="sm" variant="outline" disabled>
                      Play
                    </Button>
                    <Button size="sm" variant="outline" disabled>
                      Pause
                    </Button>
                    <Button size="sm" disabled>
                      Open MuJoCo Playground
                    </Button>
                  </div>
                </div>
              </div>
              <div className="absolute bottom-3 left-3 right-3">
                <Progress value={42} className="h-2" />
              </div>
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

