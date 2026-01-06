import { useQuery, useMutation } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Boxes, Play, FileText, Trash2, Cpu, Eye, Link2 } from "lucide-react";
import { Link, useLocation } from "wouter";

import { SellerPortalLayout } from "@/components/seller-portal-layout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { SellerListing, SellerRun } from "@/lib/sellerApi";
import { createListingFromRun } from "@/lib/sellerApi";
import type { ProcessingJob, Video } from "@shared/schema";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Progress } from "@/components/ui/progress";
import { IndeterminateProgress } from "@/components/ui/indeterminate-progress";
import { ProcessVideoDialog } from "@/components/process-video-dialog";
import { withDevAuthQuery } from "@/lib/devAuth";
import VideoUploadSection from "@/components/video-upload-section";
import { ImportVideoFromUrlDialog } from "@/components/import-video-from-url-dialog";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export default function SellerAssetLibraryPage() {
  const [activeTab, setActiveTab] = useState("runs");
  const [processDialogOpen, setProcessDialogOpen] = useState(false);
  const [processTarget, setProcessTarget] = useState<{ videoId: number; name: string } | null>(null);
  const [previewTarget, setPreviewTarget] = useState<Video | null>(null);
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const { toast } = useToast();
  const [location, setLocation] = useLocation();

  const highlightVideoId = (() => {
    try {
      const url = new URL(location, window.location.origin);
      const raw = url.searchParams.get("v");
      const id = raw ? Number(raw) : null;
      return Number.isFinite(id) ? id : null;
    } catch {
      return null;
    }
  })();

  useEffect(() => {
    if (highlightVideoId) {
      setActiveTab("videos");
    }
  }, [highlightVideoId]);

  useEffect(() => {
    try {
      const url = new URL(location, window.location.origin);
      const tab = url.searchParams.get("tab");
      if (tab === "videos" || tab === "runs" || tab === "bundles") {
        setActiveTab(tab);
      }
    } catch {
      // ignore
    }
  }, [location]);

  const { data: runsResp } = useQuery<{ runs: SellerRun[] }>({
    queryKey: ["/api/seller/runs"],
    refetchInterval: 2000,
  });

  const { data: videosResp } = useQuery<{ videos: Video[] }>({
    queryKey: ["/api/seller/videos"],
    retry: false,
    refetchInterval: 2000,
  });

  const { data: jobs = [] } = useQuery<ProcessingJob[]>({
    queryKey: ["/api/jobs"],
    retry: false,
    refetchInterval: 2000,
  });

  const { data: listingsResp } = useQuery<{ listings: SellerListing[] }>({
    queryKey: ["/api/seller/listings"],
  });

  const runs = runsResp?.runs ?? [];
  const videos = videosResp?.videos ?? [];
  const listings = listingsResp?.listings ?? [];
  const bundles = listings.filter(l => l.status === "published"); // Mock bundles as published listings for now

  const jobsByVideoId = useMemo(() => {
    const map = new Map<number, ProcessingJob[]>();
    for (const j of jobs) {
      const arr = map.get(j.videoId) ?? [];
      arr.push(j);
      map.set(j.videoId, arr);
    }
    return map;
  }, [jobs]);

  const latestJobForVideo = (videoId: number) => {
    const arr = jobsByVideoId.get(videoId) ?? [];
    // storage.listJobsByOwner is newest-first, but be defensive.
    return arr.slice().sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0] ?? null;
  };

  const runForVideo = (videoId: number) => {
    return runs.find((r) => r.sourceVideoId === videoId) ?? null;
  };

  useEffect(() => {
    if (!highlightVideoId) return;
    if (!videos.length) return;
    const el = document.getElementById(`video-row-${highlightVideoId}`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [highlightVideoId, videos.length]);

  const startProcessingMutation = useMutation({
    mutationFn: async (videoId: number) => {
      await apiRequest("POST", "/api/jobs/synthetic", {
        videoId,
        parameters: { prompt: "demo" },
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["/api/jobs"] });
      await queryClient.invalidateQueries({ queryKey: ["/api/seller/runs"] });
      toast({
        title: "Processing started",
        description: "Your video is now being processed into a run + bundle.",
      });
      setActiveTab("runs");
      // Clear highlight param once we moved forward.
      try {
        const url = new URL(location, window.location.origin);
        url.searchParams.delete("v");
        setLocation(url.pathname + url.search);
      } catch {
        // ignore
      }
    },
    onError: (e: any) => {
      toast({
        title: "Failed to start processing",
        description: e?.message ?? "Unknown error",
        variant: "destructive",
      });
    },
  });

  const openProcessDialog = (videoId: number, name: string) => {
    setProcessTarget({ videoId, name });
    setProcessDialogOpen(true);
  };

  const openPreviewDialog = (video: Video) => {
    setPreviewTarget(video);
  };

  const createListingMutation = useMutation({
    mutationFn: async (runId: string) => {
      return await createListingFromRun({ runId });
    },
    onSuccess: async (data) => {
      await queryClient.invalidateQueries({ queryKey: ["/api/seller/listings"] });
      toast({
        title: "Draft created",
        description: "We created a draft listing. Next: add details and publish.",
      });
      setLocation(`/seller/listings/${data.listing.publicId}/edit`);
    },
    onError: (e: any) => {
      toast({
        title: "Failed to create listing",
        description: e?.message ?? "Unknown error",
        variant: "destructive",
      });
    },
  });

  const deleteVideoMutation = useMutation({
    mutationFn: async (videoId: number) => {
      await apiRequest("DELETE", `/api/videos/${videoId}`);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["/api/seller/videos"] });
      await queryClient.invalidateQueries({ queryKey: ["/api/videos"] });
      toast({
        title: "Video deleted",
        description: "The video file and record were deleted.",
      });
    },
    onError: (e: any) => {
      toast({
        title: "Delete failed",
        description: e?.message ?? "Unknown error",
        variant: "destructive",
      });
    },
  });

  return (
    <SellerPortalLayout title="Asset Library">
      <div className="space-y-6">
        {processTarget ? (
          <ProcessVideoDialog
            open={processDialogOpen}
            onOpenChange={setProcessDialogOpen}
            videoId={processTarget.videoId}
            videoName={processTarget.name}
          />
        ) : null}

        <Dialog open={!!previewTarget} onOpenChange={(open) => (open ? null : setPreviewTarget(null))}>
          <DialogContent className="max-w-3xl">
            <DialogHeader>
              <DialogTitle>Video Preview</DialogTitle>
            </DialogHeader>
            {previewTarget ? (
              <div className="space-y-3">
                <div className="text-sm font-medium truncate">{previewTarget.originalName}</div>
                <div className="aspect-video w-full overflow-hidden rounded-lg border bg-black/50">
                  <video className="h-full w-full" controls preload="metadata">
                    <source src={withDevAuthQuery(`/api/seller/videos/${previewTarget.id}/file`)} type="video/mp4" />
                  </video>
                </div>
                <div className="text-xs text-muted-foreground break-all">
                  {withDevAuthQuery(`/api/seller/videos/${previewTarget.id}/file`)}
                </div>
              </div>
            ) : null}
          </DialogContent>
        </Dialog>

        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="videos">Raw Videos</TabsTrigger>
            <TabsTrigger value="runs">Processing Runs</TabsTrigger>
            <TabsTrigger value="bundles">Bundles</TabsTrigger>
          </TabsList>

          <TabsContent value="videos" className="space-y-4">
            <VideoUploadSection />
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <CardTitle>Uploaded Videos</CardTitle>
                  <Button size="sm" variant="outline" onClick={() => setImportDialogOpen(true)}>
                    <Link2 className="mr-2 h-4 w-4" />
                    Import from URL
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                {videos.length === 0 ? (
                  <div className="text-sm text-muted-foreground text-center py-8">
                    <p>No videos yet. Upload one from the Dashboard.</p>
                    <Link href="/seller/dashboard">
                      <Button variant="link">Go to Dashboard</Button>
                    </Link>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {videos.map((v) => (
                      <div
                        key={v.id}
                        id={`video-row-${v.id}`}
                        className={`flex flex-col gap-3 rounded-lg border bg-background/30 p-4 ${
                          highlightVideoId === v.id
                            ? "border-purple-400/60 ring-1 ring-purple-400/40"
                            : "border-purple-500/20"
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="font-medium truncate">{v.originalName}</div>
                          <div className="text-xs text-muted-foreground">
                            id {v.id} • {(v.size / 1_000_000).toFixed(1)} MB
                          </div>

                          {/* Status + progress */}
                          {(() => {
                            const job = latestJobForVideo(v.id);
                            const run = runForVideo(v.id);
                            if (run) {
                              return (
                                <div className="mt-2 text-xs text-muted-foreground">
                                  Run ready: <span className="font-mono">{run.runId}</span>
                                </div>
                              );
                            }
                            if (!job) {
                              return <div className="mt-2 text-xs text-muted-foreground">Ready to process.</div>;
                            }
                            if (job.status === "pending") {
                              return (
                                <div className="mt-2 space-y-2">
                                  <div className="text-xs text-muted-foreground">Queued…</div>
                                  <IndeterminateProgress className="h-2" />
                                </div>
                              );
                            }
                            if (job.status === "processing") {
                              const p = typeof job.progress === "number" ? job.progress : 0;
                              return (
                                <div className="mt-2 space-y-2">
                                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                                    <span>Processing…</span>
                                    <span className="font-mono">{p}%</span>
                                  </div>
                                  <Progress value={p} className="h-2" />
                                </div>
                              );
                            }
                            if (job.status === "failed") {
                              return <div className="mt-2 text-xs text-destructive">Processing failed.</div>;
                            }
                            if (job.status === "completed") {
                              return <div className="mt-2 text-xs text-muted-foreground">Processing complete. Finalizing run…</div>;
                            }
                            return null;
                          })()}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openPreviewDialog(v)}
                            title="Preview uploaded video"
                          >
                            <Eye className="mr-2 h-4 w-4" />
                            Preview
                          </Button>
                          {(() => {
                            const run = runForVideo(v.id);
                            if (run) {
                              return (
                                <div className="flex flex-wrap items-center gap-2">
                                  <Link href={`/seller/runs/${run.runId}`}>
                                    <Button size="sm" variant="outline">Inspect Run</Button>
                                  </Link>
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    onClick={() => openProcessDialog(v.id, v.originalName)}
                                  >
                                    Reprocess…
                                  </Button>
                                </div>
                              );
                            }

                            const job = latestJobForVideo(v.id);
                            const busy = job?.status === "pending" || job?.status === "processing";

                            return (
                              <div className="flex flex-wrap items-center gap-2">
                                <Button
                                  size="sm"
                                  onClick={() => openProcessDialog(v.id, v.originalName)}
                                  disabled={busy}
                                  className="bg-gradient-to-r from-purple-500 to-violet-600 hover:from-purple-600 hover:to-violet-700"
                                >
                                  <Cpu className="mr-2 h-4 w-4" />
                                  {busy ? "Processing…" : "Process…"}
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => startProcessingMutation.mutate(v.id)}
                                  disabled={startProcessingMutation.isPending || busy}
                                  title="Quick start with defaults"
                                >
                                  Quick
                                </Button>
                              </div>
                            );
                          })()}
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => deleteVideoMutation.mutate(v.id)}
                            disabled={deleteVideoMutation.isPending}
                            className="text-destructive"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="runs" className="space-y-4">
             <div className="grid gap-4">
              {runs.length === 0 ? (
                <div className="text-center py-12 text-muted-foreground">
                  No processing runs found. Upload a video to start.
                </div>
              ) : (
                runs.map((run) => (
                    <Card key={run.id} className="glass border-purple-500/20">
                    <CardContent className="p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-center gap-4 min-w-0">
                        <div className="p-2 bg-purple-500/10 rounded-lg">
                          <Play className="h-6 w-6 text-purple-400" />
                        </div>
                        <div>
                          <div className="font-mono text-sm">{run.runId}</div>
                          <div className="text-xs text-muted-foreground">
                            Created {new Date(run.createdAt).toLocaleDateString()}
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                         <Badge variant={run.qcTier === "Validated" ? "secondary" : "outline"}>
                            {run.qcTier}
                         </Badge>
                         <Button
                           size="sm"
                           className="h-9"
                           onClick={() => createListingMutation.mutate(run.runId)}
                           disabled={createListingMutation.isPending}
                         >
                           {createListingMutation.isPending ? "Creating…" : "Create Listing"}
                         </Button>
                         <Link href={`/seller/runs/${run.runId}`}>
                            <Button variant="outline" size="sm">Inspect</Button>
                         </Link>
                      </div>
                    </CardContent>
                  </Card>
                ))
              )}
            </div>
          </TabsContent>

           <TabsContent value="bundles" className="space-y-4">
             <div className="grid gap-4">
              {bundles.length === 0 ? (
                 <div className="text-center py-12 text-muted-foreground">
                  No published bundles found. Create a listing from a run first.
                </div>
              ) : (
                bundles.map((bundle) => (
                   <Card key={bundle.id} className="glass border-purple-500/20">
                    <CardContent className="p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex items-center gap-4 min-w-0">
                        <div className="p-2 bg-blue-500/10 rounded-lg">
                          <Boxes className="h-6 w-6 text-blue-400" />
                        </div>
                        <div>
                          <div className="font-medium">{bundle.title}</div>
                          <div className="text-xs text-muted-foreground">
                            {bundle.datasetVersion} • {bundle.publicId}
                          </div>
                        </div>
                      </div>
                      <Link href={`/marketplace/listing/${bundle.publicId}`}>
                          <Button variant="ghost" size="sm">View Listing</Button>
                      </Link>
                    </CardContent>
                  </Card>
                ))
              )}
             </div>
           </TabsContent>
        </Tabs>

        <ImportVideoFromUrlDialog open={importDialogOpen} onOpenChange={setImportDialogOpen} />
      </div>
    </SellerPortalLayout>
  );
}
