import { useMemo, useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useRoute } from "wouter";
import { useMutation } from "@tanstack/react-query";
import { Download, Film, ShoppingCart } from "lucide-react";

import type { BundleManifest, DatasetListing, ListingAnalytics } from "@shared/marketplace";
import { CAPTURE_VIEWS, isKnownCaptureViewTag } from "@shared/taxonomy";
import { BuyerLayout } from "@/components/site-header";
import { DatasetPreviewPlayer } from "@/components/dataset-preview-player";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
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
import { getListingThumbnailAlt, getListingThumbnailSrc } from "@/lib/listingThumbnails";

export default function ListingDetailPage() {
  const [match, params] = useRoute("/marketplace/listing/:listingId");
  const listingId = match ? params.listingId : null;

  // All hooks must be called unconditionally before any early returns
  const [selectedViewTag, setSelectedViewTag] = useState<string>("pov");
  const [selectedEpisodeId, setSelectedEpisodeId] = useState<string | null>(null);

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

  // Optional (buyer-auth only): if user is signed in, use purchases to determine ownership.
  // This lets the listing page show a "Download" CTA instead of "Buy" for owned listings.
  const { data: purchasesResp } = useQuery<{
    entitlements: { entitlement: { entitlementId: string }; listing: { publicId: string } | null }[]
  }>({
    enabled: true,
    queryKey: ["/api/me/purchases"],
    retry: false,
  });

  const listing = listingResp?.listing ?? null;
  const bundle = bundleResp?.bundle ?? null;
  const episodes = episodesResp?.episodes ?? [];
  const robots = episodesResp?.robots ?? [];
  const analytics = analyticsResp?.analytics ?? null;

  const availableViewTags = useMemo(() => getCaptureViewTagsFromBundle(bundle), [bundle]);

  useEffect(() => {
    if (!availableViewTags.length) return;
    if (!availableViewTags.includes(selectedViewTag)) {
      setSelectedViewTag(availableViewTags[0]);
    }
  }, [availableViewTags, selectedViewTag]);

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

  // NOW we can have conditional returns - all hooks are above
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

  const ownedEntitlementId =
    purchasesResp?.entitlements?.find((e) => e.listing?.publicId === listingId)?.entitlement?.entitlementId ?? null;

  const thumbnailSrc = getListingThumbnailSrc(listing?.thumbnailKey);
  const thumbnailAlt = getListingThumbnailAlt({ title: listing?.title, thumbnailKey: listing?.thumbnailKey });

  const selectedEpisode =
    (selectedEpisodeId ? episodes.find((e) => e.id === selectedEpisodeId) : null) ?? episodes[0] ?? null;

  const previewUrl = `/api/marketplace/listings/${listingId}/preview/replay.mp4${
    availableViewTags.length > 0 && selectedViewTag && isKnownCaptureViewTag(selectedViewTag)
      ? `?viewTag=${encodeURIComponent(selectedViewTag)}`
      : ""
  }`;

  return (
    <BuyerLayout>
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-[180px,1fr,auto] md:items-start">
          <div className="relative h-[140px] overflow-hidden rounded-lg border bg-muted md:h-[150px]">
            {thumbnailSrc ? (
              <img src={thumbnailSrc} alt={thumbnailAlt} className="h-full w-full object-cover" />
            ) : (
              <div className="h-full w-full bg-gradient-to-br from-purple-500/10 to-violet-500/10" />
            )}
          </div>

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
                {listing.status === "published" ? (
                  <Button
                    onClick={async () => {
                      // If already owned, skip the buy flow.
                      if (ownedEntitlementId) {
                        const url = await downloadMutation.mutateAsync(ownedEntitlementId);
                        window.location.href = url;
                        return;
                      }

                      const { order } = await checkoutMutation.mutateAsync();
                      const paid = await payMutation.mutateAsync(order.orderId);
                      const url = await downloadMutation.mutateAsync(paid.entitlement.entitlementId);
                      window.location.href = url;
                    }}
                    disabled={checkoutMutation.isPending || payMutation.isPending || downloadMutation.isPending}
                  >
                    {downloadMutation.isPending
                      ? "Preparing download…"
                      : checkoutMutation.isPending
                        ? "Starting checkout…"
                        : payMutation.isPending
                          ? "Paying…"
                          : ownedEntitlementId
                            ? "Download"
                            : "Buy & Download"}
                  </Button>
                ) : (
                  <Badge variant="outline" className="py-2 px-3">
                    Preview only (not published)
                  </Badge>
                )}
              </div>
              <div className="mt-2 text-xs text-muted-foreground">
                {ownedEntitlementId ? (
                  <span className="inline-flex items-center gap-2">
                    <Download className="h-3 w-3" /> Owned
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-2">
                    <ShoppingCart className="h-3 w-3" /> Secure checkout (demo)
                  </span>
                )}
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

            {availableViewTags.length ? (
              <Card className="glass border-purple-500/20">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Film className="h-4 w-4 text-purple-400" />
                    Preview selection
                  </CardTitle>
                </CardHeader>
                <CardContent className="grid gap-3 md:grid-cols-2">
                  <div className="space-y-2">
                    <div className="text-sm font-medium">View</div>
                    <Select value={selectedViewTag} onValueChange={setSelectedViewTag}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(availableViewTags.length ? availableViewTags : CAPTURE_VIEWS).map((tag) => (
                          <SelectItem key={tag} value={tag}>
                            {tag}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <div className="text-xs text-muted-foreground">
                      For capture-based listings, previews can be switched by camera viewpoint.
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="text-sm font-medium">Capture modalities</div>
                    <CaptureModalitiesSummary bundle={bundle} />
                  </div>
                </CardContent>
              </Card>
            ) : null}

            {selectedEpisode ? (
              <div className="glass rounded-lg border border-purple-500/20 p-1">
                <DatasetPreviewPlayer listingId={listingId} robots={robots} episode={selectedEpisode} previewUrl={previewUrl} />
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
        </div>
      </div>
    </BuyerLayout>
  );
}

function useQueryPreviewUrl(input: { listingId: string; viewTag: string; enabled: boolean }): string {
  const base = `/api/marketplace/listings/${input.listingId}/preview/replay.mp4`;
  if (!input.enabled) return base;
  if (!input.viewTag || !isKnownCaptureViewTag(input.viewTag)) return base;
  return `${base}?viewTag=${encodeURIComponent(input.viewTag)}`;
}

function getCaptureViewTagsFromBundle(bundle: BundleManifest | null): string[] {
  if (!bundle) return [];

  const tags = new Set<string>();
  for (const f of bundle.files) {
    if (!f.path.startsWith("capture/videos/")) continue;
    const filename = f.path.split("/").pop() ?? "";
    // Example: <videoPublicId>__pov.mp4
    const m = filename.match(/__([a-z0-9_\-]+)\.[a-z0-9]+$/i);
    if (m?.[1]) tags.add(m[1]);
  }

  // Preserve canonical ordering when possible.
  const ordered = CAPTURE_VIEWS.filter((t) => tags.has(t));
  const extras = Array.from(tags)
    .filter((t): t is (typeof CAPTURE_VIEWS)[number] => isKnownCaptureViewTag(t) && !ordered.includes(t))
    .sort();

  return [...ordered, ...extras];
}

function CaptureModalitiesSummary({ bundle }: { bundle: BundleManifest | null }) {
  const modalities = useMemo(() => {
    if (!bundle) return { glove: false, handPose: false, calibration: false, other: 0 };
    let glove = false;
    let handPose = false;
    let calibration = false;
    let other = 0;

    for (const f of bundle.files) {
      if (!f.path.startsWith("capture/modalities/")) continue;
      if (f.path.includes("/glove/")) glove = true;
      else if (f.path.includes("/hand_pose/")) handPose = true;
      else if (f.path.includes("/calibration/")) calibration = true;
      else other += 1;
    }
    return { glove, handPose, calibration, other };
  }, [bundle]);

  return (
    <div className="flex flex-wrap gap-2">
      <Badge variant={modalities.glove ? "secondary" : "outline"}>glove csv</Badge>
      <Badge variant={modalities.handPose ? "secondary" : "outline"}>hand pose npz</Badge>
      <Badge variant={modalities.calibration ? "secondary" : "outline"}>calibration</Badge>
      {modalities.other ? <Badge variant="outline">other +{modalities.other}</Badge> : null}
      {!bundle ? <span className="text-xs text-muted-foreground">Loading…</span> : null}
    </div>
  );
}

function BundleBrowser({ bundle }: { bundle: BundleManifest | null }) {
  const [search, setSearch] = useState("");

  const groups = useMemo(() => {
    if (!bundle) return [];
    const trimmed = search.trim().toLowerCase();
    const filtered = trimmed
      ? bundle.files.filter((f) => f.path.toLowerCase().includes(trimmed) || f.kind.toLowerCase().includes(trimmed))
      : bundle.files;

    const byPrefix = new Map<string, typeof filtered>();
    for (const f of filtered) {
      const prefix = f.path.split("/")[0] ?? "root";
      const arr = byPrefix.get(prefix) ?? [];
      arr.push(f);
      byPrefix.set(prefix, arr);
    }

    return Array.from(byPrefix.entries())
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([prefix, files]) => ({
        prefix,
        files: files.sort((a, b) => (a.path < b.path ? -1 : 1)),
      }));
  }, [bundle, search]);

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
        <CardTitle className="flex items-center justify-between">
          <span>Bundle Browser</span>
          <Badge variant="outline">{bundle.files.length} files</Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="text-sm text-muted-foreground">
            Version <span className="font-mono">{bundle.version}</span> • Total size {(bundle.totalBytes / 1_000_000).toFixed(1)} MB
          </div>
          <div className="w-full md:w-[320px]">
            <input
              className="h-9 w-full rounded-md border bg-background px-3 text-sm"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter files (path or kind)…"
            />
          </div>
        </div>

        <ScrollArea className="h-[420px] rounded-lg border">
          <div className="p-3">
            <div className="space-y-4">
              {groups.map((g) => (
                <div key={g.prefix} className="rounded-lg border">
                  <div className="flex items-center justify-between border-b px-3 py-2">
                    <div className="font-mono text-sm">{g.prefix}/</div>
                    <Badge variant="outline">{g.files.length}</Badge>
                  </div>
                  <div className="grid gap-2 p-3">
                    {g.files.map((f) => (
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
              ))}

              {!groups.length ? (
                <div className="py-8 text-center text-sm text-muted-foreground">No files match that filter.</div>
              ) : null}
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
        <CardTitle>Performance</CardTitle>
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
            <CardTitle className="text-base">Professional seller metrics</CardTitle>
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
