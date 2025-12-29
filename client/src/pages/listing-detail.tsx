import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useRoute } from "wouter";
import { useMutation } from "@tanstack/react-query";

import type { BundleManifest, DatasetListing, ListingAnalytics } from "@shared/marketplace";
import { DevAuthSwitcher } from "@/components/dev-auth-switcher";
import { DatasetPreviewPlayer } from "@/components/dataset-preview-player";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  ChartLegend,
  ChartLegendContent,
} from "@/components/ui/chart";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";
import {
  type MarketplaceAnalyticsResponse,
  type MarketplaceBundleResponse,
  type MarketplaceEpisodesResponse,
  type MarketplaceListingResponse,
  usdFromCents,
} from "@/lib/marketplaceApi";
import { getSignedDownload, payOrder, startCheckout } from "@/lib/buyerApi";
import { queryClient } from "@/lib/queryClient";

export default function ListingDetailPage() {
  const [match, params] = useRoute("/marketplace/listing/:listingId");
  const listingId = match ? params.listingId : null;

  const { data: listingResp } = useQuery<MarketplaceListingResponse>({
    enabled: !!listingId,
    queryKey: [`/api/marketplace/listings/${listingId}`],
  });

  const { data: bundleResp } = useQuery<MarketplaceBundleResponse>({
    enabled: !!listingId,
    queryKey: [`/api/marketplace/listings/${listingId}/bundle`],
  });

  const { data: episodesResp } = useQuery<MarketplaceEpisodesResponse>({
    enabled: !!listingId,
    queryKey: [`/api/marketplace/listings/${listingId}/episodes`],
  });

  const { data: analyticsResp } = useQuery<MarketplaceAnalyticsResponse>({
    enabled: !!listingId,
    queryKey: [`/api/marketplace/listings/${listingId}/analytics`],
  });

  if (!listingId) {
    return (
      <div className="relative min-h-screen overflow-hidden p-6">
        <div className="absolute inset-0 gradient-mesh opacity-25" />
        <div className="relative mx-auto max-w-3xl">
          <Card>
            <CardHeader>
              <CardTitle>Not found</CardTitle>
            </CardHeader>
          </Card>
        </div>
      </div>
    );
  }

  const listing = listingResp?.listing ?? null;
  const bundle = bundleResp?.bundle ?? null;
  const episodes = episodesResp?.episodes ?? [];
  const robots = episodesResp?.robots ?? [];
  const analytics = analyticsResp?.analytics ?? null;

  const [selectedEpisodeId, setSelectedEpisodeId] = useState<string | null>(null);
  const selectedEpisode =
    (selectedEpisodeId ? episodes.find((e) => e.id === selectedEpisodeId) : null) ?? episodes[0] ?? null;

  const checkoutMutation = useMutation({
    mutationFn: async () => {
      if (!listingId) throw new Error("Missing listing id");
      return await startCheckout(listingId);
    },
  });

  const payMutation = useMutation({
    mutationFn: async (orderId: string) => {
      return await payOrder(orderId);
    },
  });

  const downloadMutation = useMutation({
    mutationFn: async (entitlementId: string) => {
      const { url } = await getSignedDownload(entitlementId);
      return url;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["/api/marketplace/listings"] });
    },
  });

  return (
    <div className="relative min-h-screen overflow-hidden p-6">
      <div className="absolute inset-0 gradient-mesh opacity-25" />
      <div className="relative mx-auto max-w-6xl space-y-6">
        <DevAuthSwitcher />

        <div className="flex items-center justify-between">
          <div className="space-y-1">
            <div className="text-sm text-muted-foreground">Marketplace / Listing</div>
            <h1 className="text-2xl font-bold">{listing?.title ?? listingId}</h1>
            {listing ? (
              <div className="text-sm text-muted-foreground">
                {listing.subtitle} • by <span className="font-medium">{listing.sellerName}</span>
              </div>
            ) : null}
          </div>
          {listing ? (
            <div className="text-right">
              <div className="text-2xl font-bold">{usdFromCents(listing.priceCents)}</div>
              <div className="flex justify-end gap-2">
                <Badge variant={listing.qcTier === "Validated" ? "secondary" : "outline"}>
                  {listing.qcTier}
                </Badge>
                <Badge variant="outline">{listing.datasetVersion}</Badge>
              </div>
              <div className="mt-2 flex justify-end gap-2">
                <Button
                  onClick={async () => {
                    const { order } = await checkoutMutation.mutateAsync();
                    const paid = await payMutation.mutateAsync(order.orderId);
                    const url = await downloadMutation.mutateAsync(paid.entitlement.entitlementId);
                    window.location.href = url;
                  }}
                  disabled={checkoutMutation.isPending || payMutation.isPending || downloadMutation.isPending}
                >
                  {checkoutMutation.isPending
                    ? "Starting checkout…"
                    : payMutation.isPending
                      ? "Paying…"
                      : downloadMutation.isPending
                        ? "Preparing download…"
                        : "Buy & Download"}
                </Button>
              </div>
            </div>
          ) : null}
        </div>

        <Tabs defaultValue="preview">
          <TabsList>
            <TabsTrigger value="preview">Preview</TabsTrigger>
            <TabsTrigger value="bundle">Bundle browser</TabsTrigger>
            <TabsTrigger value="analytics">Analytics</TabsTrigger>
          </TabsList>

          <TabsContent value="preview" className="space-y-4">
            {listing ? (
              <Card className="glass border-purple-500/20">
                <CardHeader>
                  <CardTitle>About</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="text-sm text-muted-foreground">{listing.description}</div>
                  <div className="flex flex-wrap gap-2">
                    {listing.tags.map((t) => (
                      <Badge key={t} variant="outline">
                        {t}
                      </Badge>
                    ))}
                    {listing.skills.map((t) => (
                      <Badge key={t} variant="secondary">
                        {t}
                      </Badge>
                    ))}
                  </div>
                </CardContent>
              </Card>
            ) : null}

            {selectedEpisode ? (
              <div className="glass rounded-lg border border-purple-500/20 p-1">
                <DatasetPreviewPlayer listingId={listingId} robots={robots} episode={selectedEpisode} />
              </div>
            ) : (
              <Card className="glass border-purple-500/20">
                <CardHeader>
                  <CardTitle>Loading preview…</CardTitle>
                </CardHeader>
              </Card>
            )}

            <Card className="glass border-purple-500/20">
              <CardHeader>
                <CardTitle className="flex items-center justify-between">
                  <span>Episodes in this bundle</span>
                  <Badge variant="outline">{episodes.length}</Badge>
                </CardTitle>
              </CardHeader>
              <CardContent>
                {episodes.length === 0 ? (
                  <div className="text-sm text-muted-foreground">
                    This bundle does not publish any episode index yet.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                    {episodes.map((e) => (
                      <div key={e.id} className="rounded-lg border p-3">
                        <div className="flex items-center justify-between">
                          <div className="font-medium">Episode {e.index}</div>
                          <Badge variant="outline">{e.scene}</Badge>
                        </div>
                        <div className="mt-1 text-sm text-muted-foreground">
                          {e.durationSec}s • {e.frames} frames • {e.fps} fps
                        </div>
                        <div className="mt-2 flex flex-wrap gap-1">
                          {e.skillTags.slice(0, 4).map((t) => (
                            <Badge key={t} variant="secondary">
                              {t}
                            </Badge>
                          ))}
                        </div>
                        <div className="mt-3 flex justify-end">
                          <Button
                            size="sm"
                            variant={selectedEpisodeId === e.id ? "secondary" : "outline"}
                            onClick={() => setSelectedEpisodeId(e.id)}
                          >
                            Preview
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="bundle" className="space-y-4">
            <BundleBrowser bundle={bundle} />
          </TabsContent>

          <TabsContent value="analytics" className="space-y-4">
            <ListingAnalyticsPanel listing={listing} analytics={analytics} />
          </TabsContent>
        </Tabs>

        <div className="flex justify-between">
          <Link href="/marketplace">
            <Button variant="outline">Back to marketplace</Button>
          </Link>
          <Button variant="outline" disabled>
            Seller view (stub)
          </Button>
        </div>
      </div>
    </div>
  );
}

function BundleBrowser({ bundle }: { bundle: BundleManifest | null }) {
  if (!bundle) {
    return (
      <Card className="glass border-purple-500/20">
        <CardHeader>
          <CardTitle>Loading bundle…</CardTitle>
        </CardHeader>
      </Card>
    );
  }

  return (
    <Card className="glass border-purple-500/20">
      <CardHeader>
        <CardTitle>Bundle Browser</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="text-sm text-muted-foreground">
          Version <span className="font-mono">{bundle.version}</span> • Files: {bundle.files.length}
        </div>

        <ScrollArea className="h-[420px] rounded-lg border">
          <div className="p-3">
            <div className="grid gap-2">
              {bundle.files.map((f) => (
                <div key={f.path} className="flex items-center justify-between rounded border p-2 text-sm">
                  <div className="min-w-0">
                    <div className="truncate font-mono">{f.path}</div>
                    <div className="text-xs text-muted-foreground">sha256: {f.checksumSha256}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline">{f.kind}</Badge>
                    <span className="w-[120px] text-right font-mono text-xs text-muted-foreground">
                      {(f.bytes / 1_000_000).toFixed(1)} MB
                    </span>
                    <Button size="sm" variant="outline" disabled>
                      Download
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </ScrollArea>
      </CardContent>
    </Card>
  );
}

function ListingAnalyticsPanel({
  listing,
  analytics,
}: {
  listing: DatasetListing | null;
  analytics: ListingAnalytics | null;
}) {
  if (!listing || !analytics) {
    return (
      <Card className="glass border-purple-500/20">
        <CardHeader>
          <CardTitle>Loading analytics…</CardTitle>
        </CardHeader>
      </Card>
    );
  }

  const series = analytics.last30Days.map((d) => ({
    date: d.date.slice(5),
    views: d.views,
    previews: d.previewOpens,
    checkouts: d.checkoutStarts,
    purchases: d.purchases,
  }));

  const totals = analytics.last30Days.reduce(
    (acc, d) => {
      acc.views += d.views;
      acc.previewOpens += d.previewOpens;
      acc.checkoutStarts += d.checkoutStarts;
      acc.purchases += d.purchases;
      acc.revenueCents += d.revenueCents;
      return acc;
    },
    { views: 0, previewOpens: 0, checkoutStarts: 0, purchases: 0, revenueCents: 0 },
  );

  return (
    <Card className="glass border-purple-500/20">
      <CardHeader>
        <CardTitle>Performance (stub)</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-5">
          <Metric title="Views" value={totals.views} />
          <Metric title="Previews" value={totals.previewOpens} />
          <Metric title="Checkouts" value={totals.checkoutStarts} />
          <Metric title="Purchases" value={totals.purchases} />
          <Metric title="Revenue" value={usdFromCents(totals.revenueCents)} />
        </div>

        <ChartContainer
          className="h-[320px]"
          config={{
            views: { label: "Views", color: "hsl(var(--chart-1))" },
            previews: { label: "Previews", color: "hsl(var(--chart-2))" },
            checkouts: { label: "Checkouts", color: "hsl(var(--chart-3))" },
            purchases: { label: "Purchases", color: "hsl(var(--chart-4))" },
          }}
        >
          <AreaChart data={series} margin={{ left: 12, right: 12 }}>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="date" tickLine={false} axisLine={false} tickMargin={8} />
            <YAxis tickLine={false} axisLine={false} tickMargin={8} width={40} />
            <ChartTooltip cursor={false} content={<ChartTooltipContent />} />
            <ChartLegend content={<ChartLegendContent />} />
            <Area type="monotone" dataKey="views" stroke="var(--color-views)" fill="var(--color-views)" fillOpacity={0.12} />
            <Area type="monotone" dataKey="previews" stroke="var(--color-previews)" fill="var(--color-previews)" fillOpacity={0.12} />
            <Area type="monotone" dataKey="checkouts" stroke="var(--color-checkouts)" fill="var(--color-checkouts)" fillOpacity={0.12} />
            <Area type="monotone" dataKey="purchases" stroke="var(--color-purchases)" fill="var(--color-purchases)" fillOpacity={0.12} />
          </AreaChart>
        </ChartContainer>

        <Card className="border-dashed">
          <CardHeader>
            <CardTitle className="text-base">Professional seller metrics (stubs)</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            Next: conversion rates, cohort retention, refunds/chargebacks, payout schedule, top geos,
            per-robot demand, and quality-to-sales correlation.
          </CardContent>
        </Card>
      </CardContent>
    </Card>
  );
}

function Metric({ title, value }: { title: string; value: number | string }) {
  return (
    <div className="rounded-lg border p-3">
      <div className="text-xs text-muted-foreground">{title}</div>
      <div className="mt-1 text-lg font-bold tabular-nums">{value}</div>
    </div>
  );
}
