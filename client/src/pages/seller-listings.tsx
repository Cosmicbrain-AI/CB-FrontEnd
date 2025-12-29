import { Link } from "wouter";
import { useMutation, useQuery } from "@tanstack/react-query";

import { SellerPortalLayout } from "@/components/seller-portal-layout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { createListingFromRun } from "@/lib/sellerApi";
import { usdFromCents } from "@/lib/marketplaceApi";

export default function SellerListingsPage() {
  const { data: listingsResp } = useQuery<{ listings: any[] }>({
    queryKey: ["/api/seller/listings"],
  });

  const { data: runsResp } = useQuery<{ runs: any[] }>({
    queryKey: ["/api/seller/runs"],
  });

  const createFromLatestRun = useMutation({
    mutationFn: async () => {
      const runs = runsResp?.runs ?? [];
      const runId = runs[0]?.runId;
      if (!runId) throw new Error("No runs yet. Create a processing job first.");
      return await createListingFromRun({ runId });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["/api/seller/listings"] });
    },
  });

  return (
    <SellerPortalLayout title="Listings">
      <div className="space-y-6">
        <div className="flex items-center justify-between gap-3">
          <div className="text-sm text-muted-foreground">
            Manage products derived from ProcessingRuns (datasets + models).
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              onClick={() => createFromLatestRun.mutate()}
              disabled={createFromLatestRun.isPending}
            >
              {createFromLatestRun.isPending ? "Creating…" : "Create from latest run"}
            </Button>
            <Link href="/seller/listings/new">
              <Button variant="secondary">Manual create</Button>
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
