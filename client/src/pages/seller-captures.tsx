import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useLocation } from "wouter";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import { isDevAuthEnabled } from "@/lib/devAuth";
import { AuthRequiredDialog } from "@/components/auth-required-dialog";
import {
  createCapture,
  createListingFromCapture,
  deleteCapture,
  generateRawBundleForCapture,
  listCaptures,
  type SellerCapture,
} from "@/lib/sellerApi";
import { SellerPortalLayout } from "@/components/seller-portal-layout";
import { ExternalLink, Trash2 } from "lucide-react";

export default function SellerCapturesPage() {
  const { toast } = useToast();
  const [authDialogOpen, setAuthDialogOpen] = useState(false);
  const [title, setTitle] = useState("My capture");
  const [description, setDescription] = useState("");
  const [, setLocation] = useLocation();

  const authEnabled = useMemo(() => {
    return !isDevAuthEnabled();
  }, []);

  const capturesQuery = useQuery({
    queryKey: ["/api/seller/captures"],
    queryFn: async () => {
      const res = await listCaptures();
      return res.captures;
    },
  });

  async function requireAuthOrThrow() {
    if (!authEnabled) return;
    setAuthDialogOpen(true);
    throw new Error("Authentication required");
  }

  const createMutation = useMutation({
    mutationFn: async () => {
      await requireAuthOrThrow();
      const res = await createCapture({
        title,
        description: description.trim() ? description.trim() : undefined,
      });
      return res.capture;
    },
    onSuccess: async (capture: SellerCapture) => {
      await queryClient.invalidateQueries({ queryKey: ["/api/seller/captures"] });
      toast({
        title: "Capture created",
        description: `Created ${capture.publicId}`,
      });
    },
    onError: (err: Error) => {
      if (err.message === "Authentication required") return;
      toast({ title: "Failed to create capture", description: err.message, variant: "destructive" });
    },
  });

  const generateBundleMutation = useMutation({
    mutationFn: async (capturePublicId: string) => {
      await requireAuthOrThrow();
      return await generateRawBundleForCapture({ capturePublicId, version: "v0.1.0" });
    },
    onSuccess: async () => {
      toast({ title: "Bundle generated", description: "Raw capture bundle.zip is ready." });
    },
    onError: (err: any) => {
      if (err?.message === "Authentication required") return;
      toast({ title: "Failed to generate bundle", description: err?.message ?? "Unknown error", variant: "destructive" });
    },
  });

  const createListingMutation = useMutation({
    mutationFn: async (capturePublicId: string) => {
      await requireAuthOrThrow();
      return await createListingFromCapture({ capturePublicId });
    },
    onSuccess: async (data) => {
      await queryClient.invalidateQueries({ queryKey: ["/api/seller/listings"] });
      toast({ title: "Draft created", description: "We created a draft listing from your capture." });
      setLocation(`/seller/listings/${data.listing.publicId}/edit`);
    },
    onError: (err: any) => {
      if (err?.message === "Authentication required") return;
      toast({ title: "Failed to create listing", description: err?.message ?? "Unknown error", variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (capturePublicId: string) => {
      await requireAuthOrThrow();
      return await deleteCapture(capturePublicId);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["/api/seller/captures"] });
      toast({ title: "Capture deleted", description: "The capture was deleted." });
    },
    onError: (err: any) => {
      if (err?.message === "Authentication required") return;
      toast({ title: "Failed to delete capture", description: err?.message ?? "Unknown error", variant: "destructive" });
    },
  });

  return (
    <SellerPortalLayout title="Captures">
      <div className="space-y-6">
        <Card className="card-enhanced glass border-purple-500/30">
          <CardHeader>
            <CardTitle>Captures</CardTitle>
            <p className="text-sm text-white/70">
              Captures group one-or-more videos plus optional modalities (glove CSV, hand pose NPZ, calibration).
            </p>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2">
                <label className="text-sm text-white/80">Title</label>
                <Input value={title} onChange={(e) => setTitle(e.target.value)} />
              </div>
              <div className="space-y-2">
                <label className="text-sm text-white/80">Description (optional)</label>
                <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} />
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Button onClick={() => createMutation.mutate()} disabled={createMutation.isPending}>
                Create Capture
              </Button>
              <Button
                variant="secondary"
                onClick={() => queryClient.invalidateQueries({ queryKey: ["/api/seller/captures"] })}
              >
                Refresh
              </Button>
            </div>

            <AuthRequiredDialog open={authDialogOpen} onOpenChange={setAuthDialogOpen} intent="upload" />
          </CardContent>
        </Card>

        <Card className="card-enhanced glass border-purple-500/30">
          <CardHeader>
            <CardTitle>Your Captures</CardTitle>
          </CardHeader>
          <CardContent>
            {capturesQuery.isLoading ? <div className="text-sm text-white/70">Loading…</div> : null}
            {capturesQuery.isError ? (
              <div className="text-sm text-red-300">Failed to load captures.</div>
            ) : null}

            <div className="space-y-2">
              {(capturesQuery.data ?? []).map((c) => (
                <div key={c.publicId} className="rounded-lg border border-purple-500/20 bg-black/20 p-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-medium text-white">{c.title}</div>
                      <div className="text-xs text-white/60">{c.publicId}</div>
                    </div>
                    <div className="text-xs text-white/60">{new Date(c.createdAt).toLocaleString()}</div>
                  </div>
                  {c.description ? <div className="mt-2 text-sm text-white/70">{c.description}</div> : null}

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <Link href={`/seller/captures/${c.publicId}`}>
                      <Button size="sm" variant="outline">
                        <ExternalLink className="mr-2 h-4 w-4" />
                        Open
                      </Button>
                    </Link>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => generateBundleMutation.mutate(c.publicId)}
                      disabled={generateBundleMutation.isPending}
                    >
                      {generateBundleMutation.isPending ? "Generating…" : "Generate raw bundle"}
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => createListingMutation.mutate(c.publicId)}
                      disabled={createListingMutation.isPending}
                    >
                      {createListingMutation.isPending ? "Creating…" : "Create listing"}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-destructive hover:text-destructive"
                      onClick={() => {
                        if (confirm(`Delete capture "${c.title}"?`)) {
                          deleteMutation.mutate(c.publicId);
                        }
                      }}
                      disabled={deleteMutation.isPending}
                      title="Delete capture"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}

              {!capturesQuery.isLoading && (capturesQuery.data ?? []).length === 0 ? (
                <div className="text-sm text-white/70">No captures yet.</div>
              ) : null}
            </div>
          </CardContent>
        </Card>
      </div>
    </SellerPortalLayout>
  );
}
