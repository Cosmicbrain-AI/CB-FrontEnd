import { Link, useLocation } from "wouter";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Plus, Layers } from "lucide-react";

import { SellerPortalLayout } from "@/components/seller-portal-layout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { createListingFromRun, deleteListing, type SellerRun, type SellerListing } from "@/lib/sellerApi";
import { usdFromCents } from "@/lib/marketplaceApi";
import { useToast } from "@/hooks/use-toast";
import { Trash2 } from "lucide-react";

export default function SellerListingsPage() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();

  const { data: listingsResp } = useQuery<{ listings: SellerListing[] }>({
    queryKey: ["/api/seller/listings"],
  });

  const { data: runsResp } = useQuery<{ runs: SellerRun[] }>({
    queryKey: ["/api/seller/runs"],
  });

  const runs = runsResp?.runs ?? [];
  const hasRuns = runs.length > 0;

  const createFromLatestRun = useMutation({
    mutationFn: async () => {
      if (!hasRuns) throw new Error("No runs yet. Upload and process a video first.");
      const runId = runs[0]?.runId;
      if (!runId) throw new Error("No valid run found.");
      return await createListingFromRun({ runId });
    },
    onSuccess: async (data) => {
      await queryClient.invalidateQueries({ queryKey: ["/api/seller/listings"] });
      toast({
        title: "Draft created",
        description: "Edit your listing details and publish when ready.",
      });
      // Redirect to the edit page
      setLocation(`/seller/listings/${data.listing.publicId}/edit`);
    },
    onError: (error: Error) => {
      toast({
        title: "Failed to create listing",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  return (
    <SellerPortalLayout title="Listings">
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-sm text-muted-foreground">
            Manage your marketplace listings (datasets + models).
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              onClick={() => createFromLatestRun.mutate()}
              disabled={createFromLatestRun.isPending || !hasRuns}
              title={!hasRuns ? "Process a video first to create runs" : undefined}
            >
              <Plus className="mr-2 h-4 w-4" />
              {createFromLatestRun.isPending ? "Creating…" : "From latest run"}
            </Button>
            <Link href="/seller/bundles?tab=captures">
              <Button variant="secondary">
                <Layers className="mr-2 h-4 w-4" />
                From capture
              </Button>
            </Link>
          </div>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Filters</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-3 md:grid-cols-4">
            <Input placeholder="Search title, tag, robot…" />
            <Input placeholder="QC tier (Validated/Unverified)" />
            <Input placeholder="Status (draft/published/unlisted)" />
            <Input placeholder="Robot (ur5e, franka…)" />
          </CardContent>
        </Card>

        <Tabs defaultValue="datasets">
          <TabsList>
            <TabsTrigger value="datasets">Datasets</TabsTrigger>
            <TabsTrigger value="models">Models</TabsTrigger>
          </TabsList>

          <TabsContent value="datasets" className="space-y-4">
            <ListingsTable kind="dataset" rows={(listingsResp?.listings ?? []).filter((l) => l.kind === "dataset")} />
          </TabsContent>
          <TabsContent value="models" className="space-y-4">
            <ListingsTable kind="model" rows={(listingsResp?.listings ?? []).filter((l) => l.kind === "model")} />
          </TabsContent>
        </Tabs>
      </div>
    </SellerPortalLayout>
  );
}

function ListingsTable({
  kind,
  rows,
}: {
  kind: "dataset" | "model";
  rows: any[];
}) {
  const { toast } = useToast();

  const publishMutation = useMutation({
    mutationFn: async (publicId: string) => {
      const res = await apiRequest("POST", `/api/seller/listings/${publicId}/publish`);
      return await res.json();
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["/api/seller/listings"] });
      await queryClient.invalidateQueries({ queryKey: ["/api/marketplace/listings"] });
    },
  });

  const deleteListingMutation = useMutation({
    mutationFn: async (publicId: string) => {
      return await deleteListing(publicId);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["/api/seller/listings"] });
      await queryClient.invalidateQueries({ queryKey: ["/api/marketplace/listings"] });
      toast({
        title: "Listing deleted",
        description: "The listing has been permanently removed.",
      });
    },
    onError: (error: Error) => {
      // Parse the error message to give user-friendly explanations
      const message = error.message;
      let title = "Cannot delete listing";
      let description = message;

      // Provide clearer explanations for common errors
      if (message.includes("has orders") || message.includes("purchase")) {
        title = "Listing cannot be deleted";
        description = "This listing has existing purchases. Buyers who have purchased still need access to their downloads. You can unpublish it instead to hide it from the marketplace.";
      } else if (message.includes("entitlement")) {
        title = "Listing cannot be deleted";
        description = "This listing has active buyer entitlements. You cannot delete a listing that buyers have purchased.";
      } else if (message.includes("published")) {
        title = "Unpublish first";
        description = "You must unpublish the listing before deleting it.";
      } else if (message.includes("Not found")) {
        title = "Listing not found";
        description = "This listing may have already been deleted.";
      } else if (message.includes("Forbidden") || message.includes("403")) {
        title = "Permission denied";
        description = "You do not have permission to delete this listing.";
      }

      toast({
        title,
        description,
        variant: "destructive",
      });
    },
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>{kind === "dataset" ? "Dataset listings" : "Model listings"}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b">
                <th className="py-2 text-left">Title</th>
                <th className="py-2 text-left">Status</th>
                <th className="py-2 text-left">QC</th>
                <th className="py-2 text-left">Price</th>
                <th className="py-2 text-left">Robots</th>
                <th className="py-2 text-left">Updated</th>
                <th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((r) => (
                <tr key={r.publicId}>
                  <td className="py-3">
                    <div className="font-medium">{r.title}</div>
                    <div className="text-xs text-muted-foreground font-mono">{r.publicId}</div>
                  </td>
                  <td className="py-3">
                    <Badge variant={r.status === "published" ? "secondary" : "outline"}>{r.status}</Badge>
                  </td>
                  <td className="py-3">
                    <Badge variant={r.qcTier === "Validated" ? "secondary" : "outline"}>{r.qcTier}</Badge>
                  </td>
                  <td className="py-3 font-mono">{usdFromCents(r.priceCents ?? 0)}</td>
                  <td className="py-3 text-muted-foreground">{(r.robotsSupported ?? []).join(", ")}</td>
                  <td className="py-3 text-muted-foreground">{new Date(r.updatedAt).toLocaleString()}</td>
                  <td className="py-3 text-right">
                    <div className="flex justify-end gap-2">
                      {r.publicId?.startsWith("ds_") ? (
                        <Link href={`/marketplace/listing/${r.publicId}`}>
                          <Button size="sm" variant="outline">Preview</Button>
                        </Link>
                      ) : null}
                      <Link href={`/seller/listings/${r.publicId}/edit`}>
                        <Button size="sm">Edit</Button>
                      </Link>
                      {r.status !== "published" ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => publishMutation.mutate(r.publicId)}
                          disabled={publishMutation.isPending}
                        >
                          Publish
                        </Button>
                      ) : null}
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-destructive hover:text-destructive"
                        onClick={() => {
                          if (confirm(`Delete listing "${r.title}"? This cannot be undone.`)) {
                            deleteListingMutation.mutate(r.publicId);
                          }
                        }}
                        disabled={deleteListingMutation.isPending}
                        title="Delete listing"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
              {!rows.length ? (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-sm text-muted-foreground">
                    No {kind} listings yet.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}
