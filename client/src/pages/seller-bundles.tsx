import { useQuery, useMutation } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import {
  Boxes,
  Play,
  Trash2,
  Cpu,
  Eye,
  Link2,
  Film,
  Package,
  Layers,
  Plus,
  Search,
  Grid3X3,
  List,
  ChevronRight,
  FolderOpen,
} from "lucide-react";
import { Link, useLocation } from "wouter";

import { SellerPortalLayout } from "@/components/seller-portal-layout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import type { SellerBundleRow, SellerListing, SellerRun, SellerCapture } from "@/lib/sellerApi";
import {
  createListingFromCapture,
  createListingFromRun,
  deleteCapture,
  getSellerBundleDownloadUrl,
  listSellerBundles,
} from "@/lib/sellerApi";
import type { ProcessingJob, Video } from "@shared/schema";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Progress } from "@/components/ui/progress";
import { IndeterminateProgress } from "@/components/ui/indeterminate-progress";
import { ProcessVideoDialog } from "@/components/process-video-dialog";
import { withDevAuthQuery } from "@/lib/devAuth";
import VideoUploadSection from "@/components/video-upload-section";
import { ImportVideoFromUrlDialog } from "@/components/import-video-from-url-dialog";

type AssetTab = "videos" | "runs" | "captures" | "bundles";

/** Summary statistics cards at the top of the page */
function AssetStats({
  videoCount,
  runCount,
  captureCount,
  bundleCount,
}: {
  videoCount: number;
  runCount: number;
  captureCount: number;
  bundleCount: number;
}) {
  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
      <Card className="glass border-purple-500/20">
        <CardContent className="p-4 flex items-center gap-3">
          <div className="p-2 bg-blue-500/10 rounded-lg">
            <Film className="h-5 w-5 text-blue-400" />
          </div>
          <div>
            <div className="text-2xl font-bold">{videoCount}</div>
            <div className="text-xs text-muted-foreground">Videos</div>
          </div>
        </CardContent>
      </Card>
      <Card className="glass border-purple-500/20">
        <CardContent className="p-4 flex items-center gap-3">
          <div className="p-2 bg-violet-500/10 rounded-lg">
            <Play className="h-5 w-5 text-violet-400" />
          </div>
          <div>
            <div className="text-2xl font-bold">{runCount}</div>
            <div className="text-xs text-muted-foreground">Runs</div>
          </div>
        </CardContent>
      </Card>
      <Card className="glass border-purple-500/20">
        <CardContent className="p-4 flex items-center gap-3">
          <div className="p-2 bg-green-500/10 rounded-lg">
            <Layers className="h-5 w-5 text-green-400" />
          </div>
          <div>
            <div className="text-2xl font-bold">{captureCount}</div>
            <div className="text-xs text-muted-foreground">Captures</div>
          </div>
        </CardContent>
      </Card>
      <Card className="glass border-purple-500/20">
        <CardContent className="p-4 flex items-center gap-3">
          <div className="p-2 bg-purple-500/10 rounded-lg">
            <Package className="h-5 w-5 text-purple-400" />
          </div>
          <div>
            <div className="text-2xl font-bold">{bundleCount}</div>
            <div className="text-xs text-muted-foreground">Bundles</div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export default function SellerAssetLibraryPage() {
  const [activeTab, setActiveTab] = useState<AssetTab>("videos");
  const [processDialogOpen, setProcessDialogOpen] = useState(false);
  const [processTarget, setProcessTarget] = useState<{ videoId: number; name: string } | null>(null);
  const [previewTarget, setPreviewTarget] = useState<Video | null>(null);
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{
    type: "video" | "capture";
    id: number;
    publicId?: string;
    name: string;
  } | null>(null);
  const { toast } = useToast();
  const [location, setLocation] = useLocation();

  // Search and view mode
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState<"list" | "grid">("list");

  // URL param handling for video highlight
  const highlightVideoId = useMemo(() => {
    try {
      const url = new URL(location, window.location.origin);
      const raw = url.searchParams.get("v");
      const id = raw ? Number(raw) : null;
      return Number.isFinite(id) ? id : null;
    } catch {
      return null;
    }
  }, [location]);

  // Tab from URL
  useEffect(() => {
    try {
      const url = new URL(location, window.location.origin);
      const tab = url.searchParams.get("tab");
      if (tab === "videos" || tab === "runs" || tab === "captures" || tab === "bundles") {
        setActiveTab(tab);
      }
    } catch {
      // ignore
    }
  }, [location]);

  // Switch to videos tab when highlighting a video
  useEffect(() => {
    if (highlightVideoId) {
      setActiveTab("videos");
    }
  }, [highlightVideoId]);

  // Scroll to highlighted video
  useEffect(() => {
    if (!highlightVideoId) return;
    const el = document.getElementById(`video-row-${highlightVideoId}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [highlightVideoId]);

  // --- Data Queries ---
  const { data: videosResp, isLoading: videosLoading } = useQuery<{ videos: Video[] }>({
    queryKey: ["/api/seller/videos"],
    retry: false,
    refetchInterval: 2000,
  });

  const { data: runsResp, isLoading: runsLoading } = useQuery<{ runs: SellerRun[] }>({
    queryKey: ["/api/seller/runs"],
    refetchInterval: 2000,
  });

  const { data: capturesResp, isLoading: capturesLoading } = useQuery<{ captures: SellerCapture[] }>({
    queryKey: ["/api/seller/captures"],
    retry: false,
  });

  const { data: jobs = [] } = useQuery<ProcessingJob[]>({
    queryKey: ["/api/jobs"],
    retry: false,
    refetchInterval: 2000,
  });

  const { data: listingsResp } = useQuery<{ listings: SellerListing[] }>({
    queryKey: ["/api/seller/listings"],
  });

  const { data: bundlesResp } = useQuery<{ bundles: SellerBundleRow[] }>({
    queryKey: ["/api/seller/bundles"],
    queryFn: async () => listSellerBundles(),
    refetchInterval: 2000,
    retry: false,
  });

  const videos = videosResp?.videos ?? [];
  const runs = runsResp?.runs ?? [];
  const captures = capturesResp?.captures ?? [];
  const listings = listingsResp?.listings ?? [];
  const bundles = bundlesResp?.bundles ?? [];

  // --- Derived data ---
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
    return arr.slice().sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0] ?? null;
  };

  const runForVideo = (videoId: number) => runs.find((r) => r.sourceVideoId === videoId) ?? null;

  // --- Filtered data based on search ---
  const filteredVideos = useMemo(() => {
    if (!searchQuery.trim()) return videos;
    const q = searchQuery.toLowerCase();
    return videos.filter((v) => v.originalName.toLowerCase().includes(q));
  }, [videos, searchQuery]);

  const filteredRuns = useMemo(() => {
    if (!searchQuery.trim()) return runs;
    const q = searchQuery.toLowerCase();
    return runs.filter((r) => r.runId.toLowerCase().includes(q));
  }, [runs, searchQuery]);

  const filteredCaptures = useMemo(() => {
    if (!searchQuery.trim()) return captures;
    const q = searchQuery.toLowerCase();
    return captures.filter(
      (c) => c.title.toLowerCase().includes(q) || c.publicId.toLowerCase().includes(q)
    );
  }, [captures, searchQuery]);

  const filteredBundles = useMemo(() => {
    if (!searchQuery.trim()) return bundles;
    const q = searchQuery.toLowerCase();
    return bundles.filter((b) => {
      const label =
        b.sourceType === "capture_raw"
          ? `raw ${b.captureTitle ?? b.capturePublicId ?? "capture"}`
          : `run ${b.runRunId ?? ""}`;
      return (
        label.toLowerCase().includes(q) ||
        String(b.id).includes(q) ||
        String(b.version ?? "").toLowerCase().includes(q)
      );
    });
  }, [bundles, searchQuery]);

  const createListingFromBundleMutation = useMutation({
    mutationFn: async (bundle: SellerBundleRow) => {
      if (bundle.sourceType === "capture_raw") {
        if (!bundle.capturePublicId) throw new Error("capturePublicId missing");
        return await createListingFromCapture({ capturePublicId: bundle.capturePublicId });
      }
      if (!bundle.runRunId) throw new Error("runId missing");
      return await createListingFromRun({ runId: bundle.runRunId });
    },
    onSuccess: async (data) => {
      await queryClient.invalidateQueries({ queryKey: ["/api/seller/listings"] });
      toast({
        title: "Draft created",
        description: "We created a draft listing. Next: add details and publish.",
      });
      setLocation(`/seller/listings/${data.listing.publicId}/edit`);
    },
    onError: (e: Error) => {
      toast({ title: "Failed to create listing", description: e.message, variant: "destructive" });
    },
  });

  // --- Mutations ---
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
      // Clear highlight param
      try {
        const url = new URL(location, window.location.origin);
        url.searchParams.delete("v");
        setLocation(url.pathname + url.search);
      } catch {
        // ignore
      }
    },
    onError: (e: Error) => {
      toast({
        title: "Failed to start processing",
        description: e.message ?? "Unknown error",
        variant: "destructive",
      });
    },
  });

  const createListingMutation = useMutation({
    mutationFn: async (runId: string) => createListingFromRun({ runId }),
    onSuccess: async (data) => {
      await queryClient.invalidateQueries({ queryKey: ["/api/seller/listings"] });
      toast({
        title: "Draft created",
        description: "We created a draft listing. Next: add details and publish.",
      });
      setLocation(`/seller/listings/${data.listing.publicId}/edit`);
    },
    onError: (e: Error) => {
      toast({
        title: "Failed to create listing",
        description: e.message ?? "Unknown error",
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
      toast({ title: "Video deleted", description: "The video was removed from your library." });
      setDeleteTarget(null);
    },
    onError: (e: Error) => {
      toast({ title: "Delete failed", description: e.message ?? "Unknown error", variant: "destructive" });
    },
  });

  const deleteCaptureMutation = useMutation({
    mutationFn: async (publicId: string) => {
      await deleteCapture(publicId);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["/api/seller/captures"] });
      toast({ title: "Capture deleted", description: "The capture was removed." });
      setDeleteTarget(null);
    },
    onError: (e: Error) => {
      toast({ title: "Delete failed", description: e.message ?? "Unknown error", variant: "destructive" });
    },
  });

  // --- Handlers ---
  const openProcessDialog = (videoId: number, name: string) => {
    setProcessTarget({ videoId, name });
    setProcessDialogOpen(true);
  };

  const openPreviewDialog = (video: Video) => {
    setPreviewTarget(video);
  };

  const handleDeleteConfirm = () => {
    if (!deleteTarget) return;
    if (deleteTarget.type === "video") {
      deleteVideoMutation.mutate(deleteTarget.id);
    } else if (deleteTarget.type === "capture" && deleteTarget.publicId) {
      deleteCaptureMutation.mutate(deleteTarget.publicId);
    }
  };

  const isDeleting = deleteVideoMutation.isPending || deleteCaptureMutation.isPending;

  return (
    <SellerPortalLayout title="Asset Library">
      <div className="space-y-6">
        {/* Stats Overview */}
        <AssetStats
          videoCount={videos.length}
          runCount={runs.length}
          captureCount={captures.length}
          bundleCount={bundles.length}
        />

        {/* Process Video Dialog */}
        {processTarget && (
          <ProcessVideoDialog
            open={processDialogOpen}
            onOpenChange={setProcessDialogOpen}
            videoId={processTarget.videoId}
            videoName={processTarget.name}
          />
        )}

        {/* Video Preview Dialog */}
        <Dialog open={!!previewTarget} onOpenChange={(open) => !open && setPreviewTarget(null)}>
          <DialogContent className="max-w-3xl">
            <DialogHeader>
              <DialogTitle>Video Preview</DialogTitle>
            </DialogHeader>
            {previewTarget && (
              <div className="space-y-3">
                <div className="text-sm font-medium truncate">{previewTarget.originalName}</div>
                <div className="aspect-video w-full overflow-hidden rounded-lg border bg-black/50">
                  <video className="h-full w-full" controls preload="metadata" autoPlay>
                    <source
                      src={withDevAuthQuery(`/api/seller/videos/${previewTarget.id}/file`)}
                      type="video/mp4"
                    />
                  </video>
                </div>
                <div className="flex gap-3 text-sm text-muted-foreground">
                  <span>{(previewTarget.size / 1_000_000).toFixed(1)} MB</span>
                  <span>•</span>
                  <span>ID: {previewTarget.id}</span>
                </div>
              </div>
            )}
          </DialogContent>
        </Dialog>

        {/* Delete Confirmation Dialog */}
        <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete {deleteTarget?.type}?</AlertDialogTitle>
              <AlertDialogDescription>
                This will permanently delete{" "}
                <strong>"{deleteTarget?.name}"</strong>. This action cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={handleDeleteConfirm}
                disabled={isDeleting}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                {isDeleting ? "Deleting…" : "Delete"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Main Content Card */}
        <Card className="glass border-purple-500/20">
          <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as AssetTab)}>
            <CardHeader className="pb-0">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <TabsList className="grid w-full grid-cols-4 sm:w-auto">
                  <TabsTrigger value="videos" className="gap-2">
                    <Film className="h-4 w-4 hidden sm:block" />
                    Videos
                  </TabsTrigger>
                  <TabsTrigger value="runs" className="gap-2">
                    <Play className="h-4 w-4 hidden sm:block" />
                    Runs
                  </TabsTrigger>
                  <TabsTrigger value="captures" className="gap-2">
                    <Layers className="h-4 w-4 hidden sm:block" />
                    Captures
                  </TabsTrigger>
                  <TabsTrigger value="bundles" className="gap-2">
                    <Package className="h-4 w-4 hidden sm:block" />
                    Bundles
                  </TabsTrigger>
                </TabsList>

                {/* Search and view toggle */}
                <div className="flex items-center gap-2">
                  <div className="relative flex-1 sm:w-64">
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      placeholder="Search..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="pl-9"
                    />
                  </div>
                  <div className="flex border rounded-md">
                    <Button
                      variant={viewMode === "list" ? "secondary" : "ghost"}
                      size="sm"
                      className="rounded-r-none"
                      onClick={() => setViewMode("list")}
                    >
                      <List className="h-4 w-4" />
                    </Button>
                    <Button
                      variant={viewMode === "grid" ? "secondary" : "ghost"}
                      size="sm"
                      className="rounded-l-none"
                      onClick={() => setViewMode("grid")}
                    >
                      <Grid3X3 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </div>
            </CardHeader>

            <CardContent className="pt-6">
              {/* === VIDEOS TAB === */}
              <TabsContent value="videos" className="m-0 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="text-sm text-muted-foreground">
                    {filteredVideos.length} video{filteredVideos.length !== 1 ? "s" : ""}
                  </div>
                  <Button size="sm" variant="outline" onClick={() => setImportDialogOpen(true)}>
                    <Link2 className="mr-2 h-4 w-4" />
                    Import URL
                  </Button>
                </div>

                <VideoUploadSection />

                {videosLoading ? (
                  <div className="space-y-2">
                    {[1, 2, 3].map((i) => <Skeleton key={i} className="h-24" />)}
                  </div>
                ) : filteredVideos.length === 0 ? (
                  <div className="py-12 text-center text-muted-foreground">
                    <Film className="mx-auto h-12 w-12 mb-4 opacity-50" />
                    <p className="font-medium">No videos found</p>
                    <p className="text-sm">Upload a video to get started</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {filteredVideos.map((v) => {
                      const job = latestJobForVideo(v.id);
                      const run = runForVideo(v.id);
                      const isHighlighted = highlightVideoId === v.id;
                      const busy = job?.status === "pending" || job?.status === "processing";

                      return (
                        <div
                          key={v.id}
                          id={`video-row-${v.id}`}
                          className={`flex flex-col gap-3 rounded-lg border p-4 transition-all ${
                            isHighlighted
                              ? "border-purple-400/60 ring-1 ring-purple-400/40 bg-purple-500/5"
                              : "border-purple-500/20 bg-background/30 hover:bg-background/50"
                          }`}
                        >
                          <div className="flex items-start gap-4">
                            {/* Video thumbnail */}
                            <div
                              className="h-16 w-24 flex-shrink-0 overflow-hidden rounded bg-muted cursor-pointer"
                              onClick={() => openPreviewDialog(v)}
                            >
                              <video
                                src={withDevAuthQuery(`/api/seller/videos/${v.id}/file`)}
                                className="h-full w-full object-cover"
                                muted
                                preload="metadata"
                              />
                            </div>

                            <div className="flex-1 min-w-0">
                              <div className="font-medium truncate">{v.originalName}</div>
                              <div className="text-xs text-muted-foreground">
                                ID {v.id} • {(v.size / 1_000_000).toFixed(1)} MB
                              </div>

                              {/* Status indicator */}
                              {run ? (
                                <div className="mt-2 text-xs text-muted-foreground">
                                  Run ready: <span className="font-mono">{run.runId}</span>
                                </div>
                              ) : !job ? (
                                <div className="mt-2 text-xs text-muted-foreground">Ready to process</div>
                              ) : job.status === "pending" ? (
                                <div className="mt-2 space-y-1">
                                  <div className="text-xs text-muted-foreground">Queued…</div>
                                  <IndeterminateProgress className="h-2" />
                                </div>
                              ) : job.status === "processing" ? (
                                <div className="mt-2 space-y-1">
                                  <div className="flex justify-between text-xs text-muted-foreground">
                                    <span>Processing…</span>
                                    <span className="font-mono">{job.progress ?? 0}%</span>
                                  </div>
                                  <Progress value={job.progress ?? 0} className="h-2" />
                                </div>
                              ) : job.status === "failed" ? (
                                <div className="mt-2 text-xs text-destructive">Processing failed</div>
                              ) : job.status === "completed" ? (
                                <div className="mt-2 text-xs text-muted-foreground">
                                  Processing complete. Finalizing…
                                </div>
                              ) : null}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <Button size="sm" variant="outline" onClick={() => openPreviewDialog(v)}>
                              <Eye className="mr-2 h-4 w-4" />
                              Preview
                            </Button>

                            {run ? (
                              <>
                                <Link href={`/seller/runs/${run.runId}`}>
                                  <Button size="sm" variant="outline">
                                    Inspect Run
                                  </Button>
                                </Link>
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={() => openProcessDialog(v.id, v.originalName)}
                                >
                                  Reprocess…
                                </Button>
                              </>
                            ) : (
                              <>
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
                              </>
                            )}

                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-destructive ml-auto"
                              onClick={() =>
                                setDeleteTarget({ type: "video", id: v.id, name: v.originalName })
                              }
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </TabsContent>

              {/* === RUNS TAB === */}
              <TabsContent value="runs" className="m-0 space-y-4">
                <div className="text-sm text-muted-foreground">
                  {filteredRuns.length} run{filteredRuns.length !== 1 ? "s" : ""}
                </div>

                {runsLoading ? (
                  <div className="space-y-2">
                    {[1, 2, 3].map((i) => <Skeleton key={i} className="h-20" />)}
                  </div>
                ) : filteredRuns.length === 0 ? (
                  <div className="py-12 text-center text-muted-foreground">
                    <Play className="mx-auto h-12 w-12 mb-4 opacity-50" />
                    <p className="font-medium">No processing runs found</p>
                    <p className="text-sm">Upload and process a video to create a run</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {filteredRuns.map((run) => (
                      <div
                        key={run.id}
                        className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-lg border border-purple-500/20 bg-background/30 p-4 hover:bg-background/50 transition-colors"
                      >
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
                            onClick={() => createListingMutation.mutate(run.runId)}
                            disabled={createListingMutation.isPending}
                          >
                            {createListingMutation.isPending ? "Creating…" : "Create Listing"}
                          </Button>
                          <Link href={`/seller/runs/${run.runId}`}>
                            <Button variant="outline" size="sm">
                              Inspect
                            </Button>
                          </Link>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </TabsContent>

              {/* === CAPTURES TAB === */}
              <TabsContent value="captures" className="m-0 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="text-sm text-muted-foreground">
                    {filteredCaptures.length} capture{filteredCaptures.length !== 1 ? "s" : ""}
                  </div>
                  <Link href="/seller/captures">
                    <Button size="sm">
                      <Plus className="mr-2 h-4 w-4" />
                      New Capture
                    </Button>
                  </Link>
                </div>

                {capturesLoading ? (
                  <div className="space-y-2">
                    {[1, 2, 3].map((i) => <Skeleton key={i} className="h-20" />)}
                  </div>
                ) : filteredCaptures.length === 0 ? (
                  <div className="py-12 text-center text-muted-foreground">
                    <Layers className="mx-auto h-12 w-12 mb-4 opacity-50" />
                    <p className="font-medium">No captures found</p>
                    <p className="text-sm">Create a capture to group videos and modalities</p>
                    <Link href="/seller/captures">
                      <Button variant="link" className="mt-2">
                        Go to Captures
                      </Button>
                    </Link>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {filteredCaptures.map((c) => (
                      <Link key={c.id} href={`/seller/captures/${c.publicId}`}>
                        <div className="flex items-center gap-4 rounded-lg border border-purple-500/20 bg-background/30 p-4 hover:bg-background/50 transition-colors cursor-pointer">
                          <div className="p-2 bg-green-500/10 rounded-lg">
                            <Layers className="h-6 w-6 text-green-400" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="font-medium">{c.title}</div>
                            <div className="text-xs text-muted-foreground">
                              {c.publicId} • Created {new Date(c.createdAt).toLocaleDateString()}
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-destructive"
                              onClick={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                setDeleteTarget({
                                  type: "capture",
                                  id: c.id,
                                  publicId: c.publicId,
                                  name: c.title,
                                });
                              }}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                            <ChevronRight className="h-4 w-4 text-muted-foreground" />
                          </div>
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </TabsContent>

              {/* === BUNDLES TAB === */}
              <TabsContent value="bundles" className="m-0 space-y-4">
                <div className="text-sm text-muted-foreground">
                  {filteredBundles.length} bundle{filteredBundles.length !== 1 ? "s" : ""}
                </div>

                {filteredBundles.length === 0 ? (
                  <div className="py-12 text-center text-muted-foreground">
                    <Package className="mx-auto h-12 w-12 mb-4 opacity-50" />
                    <p className="font-medium">No bundles yet</p>
                    <p className="text-sm">Generate a raw capture bundle or process a video into a run bundle.</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {filteredBundles.map((bundle) => (
                      <div
                        key={bundle.id}
                        className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-lg border border-purple-500/20 bg-background/30 p-4"
                      >
                        <div className="flex items-center gap-4 min-w-0">
                          <div className="p-2 bg-blue-500/10 rounded-lg">
                            <Boxes className="h-6 w-6 text-blue-400" />
                          </div>
                          <div>
                            <div className="font-medium">
                              {bundle.sourceType === "capture_raw"
                                ? `Raw capture bundle${bundle.captureTitle ? ` • ${bundle.captureTitle}` : ""}`
                                : `Run bundle${bundle.runRunId ? ` • ${bundle.runRunId}` : ""}`}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {bundle.version} • bundleId {bundle.id}
                            </div>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                          {(() => {
                            const url = getSellerBundleDownloadUrl(bundle);
                            return url ? (
                              <a href={url}>
                                <Button variant="outline" size="sm">Download</Button>
                              </a>
                            ) : null;
                          })()}

                          <Button
                            size="sm"
                            onClick={() => createListingFromBundleMutation.mutate(bundle)}
                            disabled={createListingFromBundleMutation.isPending}
                          >
                            {createListingFromBundleMutation.isPending ? "Creating…" : "Create Listing"}
                          </Button>

                          {(() => {
                            const listing = listings.find((l) => l.bundleId === bundle.id) ?? null;
                            if (!listing) return null;
                            return (
                              <Link href={`/seller/listings/${listing.publicId}/edit`}>
                                <Button variant="outline" size="sm">
                                  <FolderOpen className="mr-2 h-4 w-4" />
                                  Open Listing
                                </Button>
                              </Link>
                            );
                          })()}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </TabsContent>
            </CardContent>
          </Tabs>
        </Card>

        {/* Import Dialog */}
        <ImportVideoFromUrlDialog open={importDialogOpen} onOpenChange={setImportDialogOpen} />
      </div>
    </SellerPortalLayout>
  );
}
