import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useLocation, useRoute } from "wouter";
import { ArrowLeft, Download, Film, FolderOpen, Loader2, Package, Plus, Save, Trash2, Upload } from "lucide-react";

import { SellerPortalLayout } from "@/components/seller-portal-layout";
import { AuthRequiredDialog } from "@/components/auth-required-dialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AssetBrowserDialog } from "@/components/asset-browser";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { IndeterminateProgress } from "@/components/ui/indeterminate-progress";

import { useToast } from "@/hooks/use-toast";
import { isDevAuthEnabled } from "@/lib/devAuth";
import { queryClient } from "@/lib/queryClient";

import { CAPTURE_VIEWS } from "@shared/taxonomy";
import {
  attachVideoToCapture,
  completeCaptureModalityUpload,
  createListingFromCapture,
  detachVideoFromCapture,
  generateRawBundleForCapture,
  getCapture,
  getCaptureBundleDownloadUrl,
  getCaptureModalityFileUrl,
  getRawBundleForCapture,
  getSellerVideoFileUrl,
  listSellerVideos,
  presignCaptureModalityUpload,
  reorderCaptureVideos,
  updateCapture,
  updateCaptureVideo,
  type SellerBundle,
  type SellerCapture,
  type SellerCaptureModality,
  type SellerCaptureVideo,
  type SellerVideo,
} from "@/lib/sellerApi";

type CaptureDetailResponse = {
  capture: SellerCapture;
  videos: SellerCaptureVideo[];
  modalities: SellerCaptureModality[];
};

type TabValue = "overview" | "videos" | "modalities" | "bundle";

const MODALITY_KINDS = [
  "glove_csv",
  "hand_pose_npz",
  "calibration_intrinsics_json",
  "calibration_extrinsics_json",
  "other",
] as const;
type ModalityKind = (typeof MODALITY_KINDS)[number];

function getClientErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

async function directPutFileToPresignedUrl(input: { putUrl: string; file: File }) {
  const res = await fetch(input.putUrl, {
    method: "PUT",
    headers: {
      // Must match what the URL was signed with.
      "Content-Type": input.file.type || "application/octet-stream",
    },
    body: input.file,
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Direct upload failed: ${res.status} ${text || res.statusText}`);
  }
}

export default function SellerCaptureDetailPage() {
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const [match, params] = useRoute("/seller/captures/:publicId");
  const capturePublicId = match ? params.publicId : null;

  const [authDialogOpen, setAuthDialogOpen] = useState(false);
  const authRequired = useMemo(() => !isDevAuthEnabled(), []);

  const [activeTab, setActiveTab] = useState<TabValue>("overview");

  const captureQueryKey = useMemo(
    () => (capturePublicId ? [`/api/seller/captures/${capturePublicId}`] : ["/api/seller/captures/_missing"]),
    [capturePublicId],
  );
  const bundleQueryKey = useMemo(
    () =>
      capturePublicId
        ? [`/api/seller/captures/${capturePublicId}/bundle`]
        : ["/api/seller/captures/_missing/bundle"],
    [capturePublicId],
  );

  const captureQuery = useQuery<CaptureDetailResponse>({
    enabled: !!capturePublicId,
    queryKey: captureQueryKey,
    queryFn: async () => {
      if (!capturePublicId) throw new Error("Missing capture id");
      return (await getCapture(capturePublicId)) as CaptureDetailResponse;
    },
    retry: false,
  });

  const sellerVideosQuery = useQuery<{ videos: SellerVideo[] }>({
    queryKey: ["/api/seller/videos"],
    queryFn: async () => listSellerVideos(),
    retry: false,
  });

  const bundleQuery = useQuery<SellerBundle | null>({
    enabled: !!capturePublicId,
    queryKey: bundleQueryKey,
    queryFn: async () => {
      if (!capturePublicId) return null;
      const res = await getRawBundleForCapture({ capturePublicId });
      return res.bundle;
    },
    retry: false,
  });

  const capture = captureQuery.data?.capture ?? null;
  const captureVideos = captureQuery.data?.videos ?? [];
  const modalities = captureQuery.data?.modalities ?? [];
  const sellerVideos = sellerVideosQuery.data?.videos ?? [];
  const bundle = bundleQuery.data ?? null;

  const sortedCaptureVideos = useMemo(
    () => captureVideos.slice().sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0)),
    [captureVideos],
  );

  const attachedVideoIds = useMemo(() => new Set(sortedCaptureVideos.map((cv) => cv.videoId)), [sortedCaptureVideos]);
  const availableVideos = useMemo(
    () => sellerVideos.filter((v) => !attachedVideoIds.has(v.id)).sort((a, b) => b.id - a.id),
    [sellerVideos, attachedVideoIds],
  );

  const [draftTitle, setDraftTitle] = useState("");
  const [draftDescription, setDraftDescription] = useState<string>("");
  useEffect(() => {
    if (!capture) return;
    setDraftTitle(capture.title ?? "");
    setDraftDescription(capture.description ?? "");
  }, [capture?.publicId]);

  async function requireAuthOrThrow() {
    if (!authRequired) return;
    setAuthDialogOpen(true);
    throw new Error("Authentication required");
  }

  // -----------------
  // Overview (metadata)
  // -----------------
  const updateCaptureMutation = useMutation({
    mutationFn: async () => {
      await requireAuthOrThrow();
      if (!capturePublicId) throw new Error("Missing capture id");

      const title = draftTitle.trim();
      if (title.length < 3) throw new Error("Title must be at least 3 characters");

      const description = draftDescription.trim();
      return await updateCapture(capturePublicId, {
        title,
        description: description ? description : null,
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: captureQueryKey });
      toast({ title: "Saved", description: "Capture metadata updated." });
    },
    onError: (e) => {
      if (getClientErrorMessage(e) === "Authentication required") return;
      toast({ title: "Save failed", description: getClientErrorMessage(e), variant: "destructive" });
    },
  });

  // -----------------
  // Videos (attach/detach/reorder/viewTag)
  // -----------------
  const [attachVideoId, setAttachVideoId] = useState<number | null>(null);
  const [attachViewTag, setAttachViewTag] = useState<(typeof CAPTURE_VIEWS)[number]>(CAPTURE_VIEWS[0]);
  const [expandedVideoId, setExpandedVideoId] = useState<number | null>(null);
  const [videoBrowserOpen, setVideoBrowserOpen] = useState(false);

  const attachVideoMutation = useMutation({
    mutationFn: async () => {
      await requireAuthOrThrow();
      if (!capturePublicId) throw new Error("Missing capture id");
      if (!attachVideoId) throw new Error("Select a video to attach");
      return await attachVideoToCapture({
        capturePublicId,
        videoId: attachVideoId,
        viewTag: attachViewTag,
      });
    },
    onSuccess: async () => {
      setAttachVideoId(null);
      await queryClient.invalidateQueries({ queryKey: captureQueryKey });
      toast({ title: "Attached", description: "Video added to capture." });
    },
    onError: (e) => {
      if (getClientErrorMessage(e) === "Authentication required") return;
      toast({ title: "Attach failed", description: getClientErrorMessage(e), variant: "destructive" });
    },
  });

  const detachVideoMutation = useMutation({
    mutationFn: async (videoId: number) => {
      await requireAuthOrThrow();
      if (!capturePublicId) throw new Error("Missing capture id");
      return await detachVideoFromCapture({ capturePublicId, videoId });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: captureQueryKey });
      toast({ title: "Detached", description: "Video removed from capture." });
    },
    onError: (e) => {
      if (getClientErrorMessage(e) === "Authentication required") return;
      toast({ title: "Detach failed", description: getClientErrorMessage(e), variant: "destructive" });
    },
  });

  const updateCaptureVideoMutation = useMutation({
    mutationFn: async (input: { captureVideoId: number; viewTag: string }) => {
      await requireAuthOrThrow();
      if (!capturePublicId) throw new Error("Missing capture id");
      return await updateCaptureVideo({
        capturePublicId,
        captureVideoId: input.captureVideoId,
        viewTag: input.viewTag,
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: captureQueryKey });
    },
    onError: (e) => {
      if (getClientErrorMessage(e) === "Authentication required") return;
      toast({ title: "Update failed", description: getClientErrorMessage(e), variant: "destructive" });
    },
  });

  const reorderMutation = useMutation({
    mutationFn: async (orderedIds: number[]) => {
      await requireAuthOrThrow();
      if (!capturePublicId) throw new Error("Missing capture id");
      return await reorderCaptureVideos({ capturePublicId, orderedIds });
    },
    onMutate: async (orderedIds) => {
      await queryClient.cancelQueries({ queryKey: captureQueryKey });
      const previous = queryClient.getQueryData<CaptureDetailResponse>(captureQueryKey);
      if (!previous) return { previous: null };

      const nextVideos = orderedIds
        .map((id, idx) => {
          const found = previous.videos.find((cv) => cv.id === id);
          return found ? { ...found, orderIndex: idx } : null;
        })
        .filter(Boolean) as SellerCaptureVideo[];

      queryClient.setQueryData<CaptureDetailResponse>(captureQueryKey, {
        ...previous,
        videos: nextVideos,
      });

      return { previous };
    },
    onError: (e, _orderedIds, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(captureQueryKey, ctx.previous);
      if (getClientErrorMessage(e) === "Authentication required") return;
      toast({ title: "Reorder failed", description: getClientErrorMessage(e), variant: "destructive" });
    },
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: captureQueryKey });
    },
  });

  // -----------------
  // Modalities (upload/list/download)
  // -----------------
  const [modalityKind, setModalityKind] = useState<ModalityKind>("glove_csv");
  const [modalityFile, setModalityFile] = useState<File | null>(null);

  const modalityUploadMutation = useMutation({
    mutationFn: async () => {
      await requireAuthOrThrow();
      if (!capturePublicId) throw new Error("Missing capture id");
      if (!modalityFile) throw new Error("Select a file to upload");

      const presign = await presignCaptureModalityUpload({
        capturePublicId,
        kind: modalityKind,
        originalName: modalityFile.name,
        contentType: modalityFile.type || "application/octet-stream",
      });

      await directPutFileToPresignedUrl({ putUrl: presign.putUrl, file: modalityFile });
      await completeCaptureModalityUpload({ capturePublicId, modalityId: presign.modalityId });
    },
    onSuccess: async () => {
      setModalityFile(null);
      await queryClient.invalidateQueries({ queryKey: captureQueryKey });
      toast({ title: "Uploaded", description: "Modality uploaded." });
    },
    onError: (e) => {
      if (getClientErrorMessage(e) === "Authentication required") return;
      toast({ title: "Upload failed", description: getClientErrorMessage(e), variant: "destructive" });
    },
  });

  // -----------------
  // Bundle (generate/status/download) + Listing creation
  // -----------------
  const [bundleDialogOpen, setBundleDialogOpen] = useState(false);
  const [bundleVersion, setBundleVersion] = useState("v0.1.0");
  const postBundleActionRef = useRef<null | "createListing">(null);

  const generateBundleMutation = useMutation({
    mutationFn: async () => {
      await requireAuthOrThrow();
      if (!capturePublicId) throw new Error("Missing capture id");
      const version = bundleVersion.trim() || "v0.1.0";
      return await generateRawBundleForCapture({ capturePublicId, version });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: bundleQueryKey });
      toast({ title: "Bundle generated", description: "Raw capture bundle.zip is ready." });
      setBundleDialogOpen(false);

      if (postBundleActionRef.current === "createListing") {
        postBundleActionRef.current = null;
        createListingMutation.mutate();
      }
    },
    onError: (e) => {
      if (getClientErrorMessage(e) === "Authentication required") return;
      toast({ title: "Bundle failed", description: getClientErrorMessage(e), variant: "destructive" });
    },
  });

  const createListingMutation = useMutation({
    mutationFn: async () => {
      await requireAuthOrThrow();
      if (!capturePublicId) throw new Error("Missing capture id");
      const res = await createListingFromCapture({ capturePublicId });
      return res.listing;
    },
    onSuccess: async (listing) => {
      await queryClient.invalidateQueries({ queryKey: ["/api/seller/listings"] });
      toast({ title: "Draft created", description: "We created a draft listing from your capture." });
      setLocation(`/seller/listings/${listing.publicId}/edit`);
    },
    onError: (e) => {
      if (getClientErrorMessage(e) === "Authentication required") return;
      toast({ title: "Create listing failed", description: getClientErrorMessage(e), variant: "destructive" });
    },
  });

  const nextAction = useMemo(() => {
    if (!capture) return null;
    if (!sortedCaptureVideos.length) return "Attach videos" as const;
    if (!bundle) return "Generate bundle" as const;
    return "Create listing" as const;
  }, [capture?.publicId, sortedCaptureVideos.length, bundle?.id]);

  if (!match) {
    return (
      <SellerPortalLayout title="Capture">
        <div className="text-sm text-muted-foreground">Capture not found.</div>
      </SellerPortalLayout>
    );
  }

  if (captureQuery.isLoading) {
    return (
      <SellerPortalLayout title="Capture">
        <div className="space-y-3">
          <IndeterminateProgress className="h-2" />
          <div className="text-sm text-muted-foreground">Loading capture…</div>
        </div>
      </SellerPortalLayout>
    );
  }

  if (captureQuery.isError || !capture) {
    return (
      <SellerPortalLayout title="Capture">
        <div className="space-y-4">
          <div className="text-sm text-red-300">Failed to load capture.</div>
          <Link href="/seller/bundles?tab=captures">
            <Button variant="outline">
              <ArrowLeft className="mr-2 h-4 w-4" />
              Back to Captures
            </Button>
          </Link>
        </div>
      </SellerPortalLayout>
    );
  }

  const downloadBundleUrl = getCaptureBundleDownloadUrl(capture.publicId);

  return (
    <SellerPortalLayout title={`Capture: ${capture.title}`}>
      <div className="space-y-6">
        <div className="flex items-center justify-between gap-3">
          <Link href="/seller/bundles?tab=captures" className="flex items-center text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back to Captures
          </Link>
          <div className="text-xs text-muted-foreground font-mono">{capture.publicId}</div>
        </div>

        {nextAction ? (
          <Card className="glass border-purple-500/20">
            <CardHeader>
              <CardTitle className="text-base">Next best action</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="text-sm text-muted-foreground">
                {nextAction === "Attach videos"
                  ? "This capture has no videos yet. Attach one or more raw videos and set view tags."
                  : nextAction === "Generate bundle"
                    ? "Your capture is curated. Generate a raw bundle snapshot to enable listing creation."
                    : "A bundle exists. You can now create a draft listing for marketplace publishing."}
              </div>

              {nextAction === "Create listing" ? (
                <Button
                  onClick={() => {
                    if (!bundle) {
                      postBundleActionRef.current = "createListing";
                      setBundleDialogOpen(true);
                      return;
                    }
                    createListingMutation.mutate();
                  }}
                  disabled={createListingMutation.isPending}
                  className="bg-gradient-to-r from-purple-500 to-violet-600 hover:from-purple-600 hover:to-violet-700"
                >
                  {createListingMutation.isPending ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Creating…
                    </>
                  ) : (
                    <>
                      <Plus className="mr-2 h-4 w-4" />
                      Create listing
                    </>
                  )}
                </Button>
              ) : nextAction === "Generate bundle" ? (
                <Button
                  onClick={() => {
                    postBundleActionRef.current = null;
                    setBundleDialogOpen(true);
                  }}
                  disabled={generateBundleMutation.isPending}
                >
                  <Package className="mr-2 h-4 w-4" />
                  Generate bundle
                </Button>
              ) : (
                <Button variant="secondary" onClick={() => setActiveTab("videos")}>
                  <Film className="mr-2 h-4 w-4" />
                  Go to Videos
                </Button>
              )}
            </CardContent>
          </Card>
        ) : null}

        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as TabValue)} className="w-full">
          <TabsList className="w-full">
            <TabsTrigger value="overview" className="flex-1">
              Overview
            </TabsTrigger>
            <TabsTrigger value="videos" className="flex-1">
              Videos
            </TabsTrigger>
            <TabsTrigger value="modalities" className="flex-1">
              Modalities
            </TabsTrigger>
            <TabsTrigger value="bundle" className="flex-1">
              Bundle
            </TabsTrigger>
          </TabsList>

          <TabsContent value="overview" className="mt-4">
            <Card className="glass border-purple-500/20">
              <CardHeader>
                <CardTitle className="text-base">Capture metadata</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-2">
                    <div className="text-sm text-white/80">Title</div>
                    <Input value={draftTitle} onChange={(e) => setDraftTitle(e.target.value)} />
                  </div>
                  <div className="space-y-2">
                    <div className="text-sm text-white/80">Description</div>
                    <Textarea value={draftDescription} onChange={(e) => setDraftDescription(e.target.value)} rows={3} />
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    onClick={() => updateCaptureMutation.mutate()}
                    disabled={updateCaptureMutation.isPending}
                    className="bg-gradient-to-r from-purple-500 to-violet-600 hover:from-purple-600 hover:to-violet-700"
                  >
                    {updateCaptureMutation.isPending ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Saving…
                      </>
                    ) : (
                      <>
                        <Save className="mr-2 h-4 w-4" />
                        Save
                      </>
                    )}
                  </Button>
                  <div className="text-xs text-muted-foreground">
                    Created {new Date(capture.createdAt).toLocaleString()} · Updated {new Date(capture.updatedAt).toLocaleString()}
                  </div>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="videos" className="mt-4">
            <div className="grid gap-6 lg:grid-cols-3">
              <div className="lg:col-span-2 space-y-6">
                <Card className="glass border-purple-500/20">
                  <CardHeader>
                    <CardTitle className="text-base">Attached videos ({sortedCaptureVideos.length})</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {sortedCaptureVideos.length === 0 ? (
                      <div className="text-sm text-muted-foreground">No videos attached yet.</div>
                    ) : (
                      <div className="space-y-3">
                        {sortedCaptureVideos.map((cv, idx) => {
                          const canUp = idx > 0;
                          const canDown = idx < sortedCaptureVideos.length - 1;
                          const videoUrl = getSellerVideoFileUrl(cv.videoId);
                          const isExpanded = expandedVideoId === cv.videoId;

                          return (
                            <div key={cv.id} className="rounded-lg border border-purple-500/20 bg-black/20 p-3">
                              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                                <div className="min-w-0">
                                  <div className="text-sm font-medium text-white">
                                    Video #{cv.videoId}
                                    <span className="ml-2 text-xs text-white/60 font-mono">cv:{cv.id}</span>
                                  </div>
                                  <div className="mt-1 text-xs text-muted-foreground font-mono truncate">{videoUrl}</div>
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                  <Select
                                    value={cv.viewTag}
                                    onValueChange={(v) =>
                                      updateCaptureVideoMutation.mutate({ captureVideoId: cv.id, viewTag: v })
                                    }
                                  >
                                    <SelectTrigger className="w-[160px]">
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                      {CAPTURE_VIEWS.map((tag) => (
                                        <SelectItem key={tag} value={tag}>
                                          {tag}
                                        </SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>

                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    disabled={!canUp || reorderMutation.isPending}
                                    onClick={() => {
                                      const ids = sortedCaptureVideos.map((x) => x.id);
                                      const next = ids.slice();
                                      [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                                      reorderMutation.mutate(next);
                                    }}
                                  >
                                    Up
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    disabled={!canDown || reorderMutation.isPending}
                                    onClick={() => {
                                      const ids = sortedCaptureVideos.map((x) => x.id);
                                      const next = ids.slice();
                                      [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
                                      reorderMutation.mutate(next);
                                    }}
                                  >
                                    Down
                                  </Button>

                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => setExpandedVideoId(isExpanded ? null : cv.videoId)}
                                  >
                                    {isExpanded ? "Hide" : "Preview"}
                                  </Button>

                                  <Button
                                    size="sm"
                                    variant="destructive"
                                    onClick={() => detachVideoMutation.mutate(cv.videoId)}
                                    disabled={detachVideoMutation.isPending}
                                  >
                                    <Trash2 className="mr-2 h-4 w-4" />
                                    Detach
                                  </Button>
                                </div>
                              </div>

                              {isExpanded ? (
                                <div className="mt-3">
                                  <div className="relative aspect-video w-full overflow-hidden rounded-lg border bg-muted">
                                    <video className="h-full w-full" controls preload="metadata">
                                      <source src={videoUrl} type="video/mp4" />
                                    </video>
                                  </div>
                                </div>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>

              <div className="space-y-6">
                <Card className="glass border-purple-500/20">
                  <CardHeader>
                    <CardTitle className="text-base">Attach a video</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="text-sm text-muted-foreground">Choose from videos in your Raw Videos library.</div>

                    <div className="space-y-2">
                      <div className="text-xs text-muted-foreground">Video</div>
                      <Select
                        value={attachVideoId ? String(attachVideoId) : ""}
                        onValueChange={(v) => setAttachVideoId(v ? Number(v) : null)}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder={availableVideos.length ? "Select a video" : "No available videos"} />
                        </SelectTrigger>
                        <SelectContent>
                          {availableVideos.map((v) => (
                            <SelectItem key={v.id} value={String(v.id)}>
                              #{v.id} · {v.originalName}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <div className="text-xs text-muted-foreground">View tag</div>
                      <Select value={attachViewTag} onValueChange={(v) => setAttachViewTag(v as any)}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {CAPTURE_VIEWS.map((tag) => (
                            <SelectItem key={tag} value={tag}>
                              {tag}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="flex gap-2">
                      <Button
                        onClick={() => attachVideoMutation.mutate()}
                        disabled={attachVideoMutation.isPending || !attachVideoId}
                        className="flex-1"
                      >
                        <Plus className="mr-2 h-4 w-4" />
                        {attachVideoMutation.isPending ? "Attaching…" : "Attach"}
                      </Button>
                    </div>

                    <div className="relative">
                      <div className="absolute inset-0 flex items-center">
                        <span className="w-full border-t" />
                      </div>
                      <div className="relative flex justify-center text-xs uppercase">
                        <span className="bg-card px-2 text-muted-foreground">or for large libraries</span>
                      </div>
                    </div>

                    <Button
                      variant="secondary"
                      onClick={() => setVideoBrowserOpen(true)}
                      className="w-full"
                    >
                      <FolderOpen className="mr-2 h-4 w-4" />
                      Browse Library
                    </Button>

                    <div className="text-xs text-muted-foreground">
                      Tip: Upload/import videos in{" "}
                      <Link href="/seller/bundles">
                        <span className="underline">Asset Library</span>
                      </Link>
                      .
                    </div>
                  </CardContent>
                </Card>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="modalities" className="mt-4">
            <div className="grid gap-6 lg:grid-cols-3">
              <div className="lg:col-span-2">
                <Card className="glass border-purple-500/20">
                  <CardHeader>
                    <CardTitle className="text-base">Existing modalities ({modalities.length})</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {modalities.length === 0 ? (
                      <div className="text-sm text-muted-foreground">No modalities uploaded yet.</div>
                    ) : (
                      <div className="space-y-2">
                        {modalities.map((m) => (
                          <div key={m.id} className="rounded-lg border border-purple-500/20 bg-black/20 p-3">
                            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                              <div className="min-w-0">
                                <div className="text-sm font-medium text-white">
                                  {m.kind}
                                  <span className="ml-2 text-xs text-white/60 font-mono">id:{m.id}</span>
                                </div>
                                <div className="mt-1 text-xs text-muted-foreground truncate">{m.originalName}</div>
                                <div className="mt-1 text-xs text-muted-foreground">
                                  {m.bytes ? `${(m.bytes / 1024).toFixed(1)} KB` : "—"} · {m.contentType ?? "—"}
                                </div>
                              </div>

                              <a
                                href={getCaptureModalityFileUrl({ capturePublicId: capture.publicId, modalityId: m.id })}
                                className="inline-flex"
                              >
                                <Button size="sm" variant="outline">
                                  <Download className="mr-2 h-4 w-4" />
                                  Download
                                </Button>
                              </a>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>

              <div>
                <Card className="glass border-purple-500/20">
                  <CardHeader>
                    <CardTitle className="text-base">Upload modality</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="space-y-2">
                      <div className="text-xs text-muted-foreground">Kind</div>
                      <Select value={modalityKind} onValueChange={(v) => setModalityKind(v as ModalityKind)}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {MODALITY_KINDS.map((k) => (
                            <SelectItem key={k} value={k}>
                              {k}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-2">
                      <div className="text-xs text-muted-foreground">File</div>
                      <Input
                        type="file"
                        onChange={(e) => {
                          const f = e.target.files?.[0] ?? null;
                          setModalityFile(f);
                        }}
                      />
                    </div>

                    <Button
                      className="w-full"
                      onClick={() => modalityUploadMutation.mutate()}
                      disabled={modalityUploadMutation.isPending || !modalityFile}
                    >
                      <Upload className="mr-2 h-4 w-4" />
                      {modalityUploadMutation.isPending ? "Uploading…" : "Upload"}
                    </Button>
                  </CardContent>
                </Card>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="bundle" className="mt-4">
            <div className="grid gap-6 lg:grid-cols-3">
              <div className="lg:col-span-2 space-y-6">
                <Card className="glass border-purple-500/20">
                  <CardHeader>
                    <CardTitle className="text-base">Bundle status</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="text-sm text-muted-foreground">
                      {bundle ? (
                        <>
                          Bundle exists (bundleId: <span className="font-mono">{bundle.id}</span>, version {bundle.version}).
                        </>
                      ) : (
                        "No bundle generated yet. Bundles are explicit snapshots used for listings."
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        onClick={() => {
                          postBundleActionRef.current = null;
                          setBundleDialogOpen(true);
                        }}
                        disabled={generateBundleMutation.isPending}
                        variant={bundle ? "secondary" : "default"}
                      >
                        <Package className="mr-2 h-4 w-4" />
                        {bundle ? "Regenerate bundle" : "Generate bundle"}
                      </Button>

                      {bundle ? (
                        <a href={downloadBundleUrl}>
                          <Button variant="outline">
                            <Download className="mr-2 h-4 w-4" />
                            Download bundle.zip
                          </Button>
                        </a>
                      ) : null}
                    </div>
                  </CardContent>
                </Card>
              </div>

              <div className="space-y-6">
                <Card className="glass border-purple-500/20">
                  <CardHeader>
                    <CardTitle className="text-base">Create listing</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="text-sm text-muted-foreground">
                      Listings require a bundle. If none exists, we’ll prompt you to generate one.
                    </div>
                    <Button
                      className="w-full bg-gradient-to-r from-purple-500 to-violet-600 hover:from-purple-600 hover:to-violet-700"
                      onClick={() => {
                        if (!bundle) {
                          postBundleActionRef.current = "createListing";
                          setBundleDialogOpen(true);
                          return;
                        }
                        createListingMutation.mutate();
                      }}
                      disabled={createListingMutation.isPending}
                    >
                      {createListingMutation.isPending ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          Creating…
                        </>
                      ) : (
                        <>
                          <Plus className="mr-2 h-4 w-4" />
                          Create draft listing
                        </>
                      )}
                    </Button>
                  </CardContent>
                </Card>
              </div>
            </div>
          </TabsContent>
        </Tabs>

        <AuthRequiredDialog open={authDialogOpen} onOpenChange={setAuthDialogOpen} intent="upload" />

        <Dialog open={bundleDialogOpen} onOpenChange={setBundleDialogOpen}>
          <DialogContent className="max-w-xl">
            <DialogHeader>
              <DialogTitle>Generate raw bundle</DialogTitle>
            </DialogHeader>

            <div className="space-y-3">
              <div className="text-sm text-muted-foreground">
                This creates an explicit snapshot of this capture (videos + modalities). The resulting bundle.zip is what
                gets sold on the marketplace.
              </div>

              <div className="space-y-2">
                <div className="text-xs text-muted-foreground">Version label</div>
                <Input value={bundleVersion} onChange={(e) => setBundleVersion(e.target.value)} placeholder="v0.1.0" />
              </div>
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setBundleDialogOpen(false)} disabled={generateBundleMutation.isPending}>
                Cancel
              </Button>
              <Button
                onClick={() => generateBundleMutation.mutate()}
                disabled={generateBundleMutation.isPending || sortedCaptureVideos.length === 0}
              >
                {generateBundleMutation.isPending ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Generating…
                  </>
                ) : (
                  "Generate"
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <AssetBrowserDialog
          open={videoBrowserOpen}
          onOpenChange={setVideoBrowserOpen}
          title="Select Videos to Attach"
          multiSelect={true}
          excludeIds={attachedVideoIds}
          onConfirm={async (selectedIds) => {
            if (!capturePublicId) return;
            // Batch attach: attach each selected video sequentially
            for (const videoId of selectedIds) {
              try {
                await attachVideoToCapture({
                  capturePublicId,
                  videoId,
                  viewTag: attachViewTag,
                });
              } catch (e) {
                toast({
                  title: "Attach failed",
                  description: `Video #${videoId}: ${getClientErrorMessage(e)}`,
                  variant: "destructive",
                });
              }
            }
            await queryClient.invalidateQueries({ queryKey: captureQueryKey });
            toast({
              title: "Attached",
              description: `Added ${selectedIds.length} video(s) to capture.`,
            });
          }}
        />
      </div>
    </SellerPortalLayout>
  );
}
