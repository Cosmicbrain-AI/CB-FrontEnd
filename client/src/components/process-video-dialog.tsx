import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";

import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  videoId: number;
  videoName: string;
};

type VideoAnalysis = {
  formatName: string | null;
  durationSec: number | null;
  bitrate: number | null;
  video: {
    codecName: string | null;
    width: number | null;
    height: number | null;
    fps: number | null;
    pixFmt: string | null;
  };
  audio: {
    codecName: string | null;
    sampleRate: number | null;
    channels: number | null;
  };
};

function round1(v: number) {
  return Math.round(v * 10) / 10;
}

export function ProcessVideoDialog({ open, onOpenChange, videoId, videoName }: Props) {
  const { toast } = useToast();

  const didInitRef = useRef(false);

  const { data: analysisResp } = useQuery<{ analysis: VideoAnalysis }>({
    enabled: open,
    queryKey: [`/api/seller/videos/${videoId}/analysis`],
    retry: false,
  });

  const analysis = analysisResp?.analysis ?? null;

  // Suggested defaults
  const suggestedFps = useMemo(() => {
    const fps = analysis?.video?.fps;
    if (!fps || !Number.isFinite(fps)) return 10;
    // Keep it simple for Phase I: clamp to [5..30] and round.
    return Math.min(30, Math.max(5, Math.round(fps)));
  }, [analysis?.video?.fps]);

  const [mode, setMode] = useState<"simple" | "advanced">("simple");
  const [robot, setRobot] = useState<"g1" | "franka">("g1");

  // Simple
  const [intent, setIntent] = useState("general");

  // Advanced
  const [fps, setFps] = useState<number>(suggestedFps);
  const [poseModel, setPoseModel] = useState<"lite" | "full" | "heavy">("lite");
  const [includeOriginalVideo, setIncludeOriginalVideo] = useState(true);
  const [notes, setNotes] = useState("");

  // Initialize defaults once per open cycle.
  useEffect(() => {
    if (!open) {
      didInitRef.current = false;
      return;
    }
    if (didInitRef.current) return;
    didInitRef.current = true;
    setFps(suggestedFps);
  }, [open, suggestedFps]);

  const processMutation = useMutation({
    mutationFn: async () => {
      const parameters =
        mode === "simple"
          ? {
              ui: { mode: "simple" },
              intent,
              robot,
              // auto defaults the backend can use
              suggested: {
                fps: suggestedFps,
                source: "ffprobe",
              },
            }
          : {
              ui: { mode: "advanced" },
              robot,
              fps,
              poseModel,
              includeOriginalVideo,
              notes,
              analysis,
            };

      await apiRequest("POST", "/api/jobs/synthetic", {
        videoId,
        parameters,
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["/api/jobs"] });
      await queryClient.invalidateQueries({ queryKey: ["/api/seller/runs"] });
      toast({
        title: "Processing started",
        description: "A new processing run will be created for this video.",
      });
      onOpenChange(false);
    },
    onError: (e: any) => {
      toast({
        title: "Failed to start processing",
        description: e?.message ?? "Unknown error",
        variant: "destructive",
      });
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Process video</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="rounded-lg border p-3">
            <div className="text-sm font-medium">{videoName}</div>
            <div className="mt-1 flex flex-wrap gap-2 text-xs text-muted-foreground">
              <Badge variant="outline">videoId {videoId}</Badge>
              {analysis?.video?.codecName ? <Badge variant="outline">codec {analysis.video.codecName}</Badge> : null}
              {analysis?.video?.width && analysis?.video?.height ? (
                <Badge variant="outline">
                  {analysis.video.width}×{analysis.video.height}
                </Badge>
              ) : null}
              {analysis?.video?.fps ? <Badge variant="outline">{round1(analysis.video.fps)} fps</Badge> : null}
              {analysis?.formatName ? <Badge variant="outline">fmt {analysis.formatName}</Badge> : null}
            </div>
          </div>

          <div className="space-y-2">
            <Label>Mode</Label>
            <RadioGroup value={mode} onValueChange={(v) => setMode(v as any)} className="grid grid-cols-2 gap-3">
              <label className="flex items-center gap-2 rounded border p-3">
                <RadioGroupItem value="simple" />
                <div>
                  <div className="text-sm font-medium">Simple</div>
                  <div className="text-xs text-muted-foreground">We auto-pick most settings.</div>
                </div>
              </label>
              <label className="flex items-center gap-2 rounded border p-3">
                <RadioGroupItem value="advanced" />
                <div>
                  <div className="text-sm font-medium">Advanced</div>
                  <div className="text-xs text-muted-foreground">Tune robot/FPS/pose model.</div>
                </div>
              </label>
            </RadioGroup>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label>Target robot</Label>
              <Select value={robot} onValueChange={(v) => setRobot(v as any)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="g1">Unitree G1</SelectItem>
                  <SelectItem value="franka">Franka Panda</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {mode === "simple" ? (
              <div className="space-y-2">
                <Label>Intent</Label>
                <Select value={intent} onValueChange={setIntent}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="general">General manipulation</SelectItem>
                    <SelectItem value="pick_place">Pick & place</SelectItem>
                    <SelectItem value="assembly">Assembly</SelectItem>
                    <SelectItem value="kitchen">Kitchen</SelectItem>
                  </SelectContent>
                </Select>
                <div className="text-xs text-muted-foreground">Suggested fps: {suggestedFps}</div>
              </div>
            ) : (
              <div className="space-y-2">
                <Label>FPS</Label>
                <Input value={String(fps)} onChange={(e) => setFps(Number(e.target.value) || 10)} />
                <div className="text-xs text-muted-foreground">Suggested from ffprobe: {suggestedFps}</div>
              </div>
            )}
          </div>

          {mode === "advanced" ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label>Pose model</Label>
                <Select value={poseModel} onValueChange={(v) => setPoseModel(v as any)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="lite">Lite (fast)</SelectItem>
                    <SelectItem value="full">Full</SelectItem>
                    <SelectItem value="heavy">Heavy (slow)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label>Bundle policy</Label>
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="includeOriginalVideo"
                    checked={includeOriginalVideo}
                    onCheckedChange={(v) => setIncludeOriginalVideo(v === true)}
                  />
                  <Label htmlFor="includeOriginalVideo" className="text-sm font-normal">
                    Include original video in bundle.zip
                  </Label>
                </div>
              </div>

              <div className="space-y-2 md:col-span-2">
                <Label>Notes</Label>
                <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional processing notes…" />
              </div>
            </div>
          ) : null}

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button onClick={() => processMutation.mutate()} disabled={processMutation.isPending}>
              {processMutation.isPending ? "Starting…" : "Start processing"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
