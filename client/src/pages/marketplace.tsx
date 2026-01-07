import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";

import type { DatasetListing, RobotSpec } from "@shared/marketplace";
import { DevAuthSwitcher } from "@/components/dev-auth-switcher";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getListingThumbnailAlt, getListingThumbnailSrc } from "@/lib/listingThumbnails";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { usdFromCents, type MarketplaceListResponse } from "@/lib/marketplaceApi";

function formatDate(iso: string) {
  try {
    return new Date(iso).toLocaleDateString();
  } catch {
    return iso;
  }
}

export default function MarketplacePage() {
  const { data } = useQuery<MarketplaceListResponse>({
    queryKey: ["/api/marketplace/listings"],
    retry: false,
  });

  const listings = data?.listings ?? [];
  const robots = data?.robots ?? [];

  const [search, setSearch] = useState("");
  const [qcTier, setQcTier] = useState<"all" | "Validated" | "Unverified">("all");
  const [sortBy, setSortBy] = useState<"popular" | "price" | "rating">("popular");

  const filtered = useMemo(() => {
    const s = search.trim().toLowerCase();
    let res = listings.filter((l) => {
      const matchesSearch =
        !s ||
        l.title.toLowerCase().includes(s) ||
        l.subtitle.toLowerCase().includes(s) ||
        l.tags.some((t) => t.toLowerCase().includes(s)) ||
        l.skills.some((t) => t.toLowerCase().includes(s));
      const matchesTier = qcTier === "all" || l.qcTier === qcTier;
      return matchesSearch && matchesTier;
    });

    res = res.sort((a, b) => {
      if (sortBy === "price") return a.priceCents - b.priceCents;
      if (sortBy === "rating") return b.rating - a.rating;
      // popular
      return b.totalViews - a.totalViews;
    });

    return res;
  }, [listings, qcTier, search, sortBy]);

  return (
    <div className="relative min-h-screen overflow-hidden">
      <div className="absolute inset-0 gradient-mesh opacity-25" />
      <div className="relative p-6">
        <div className="mx-auto max-w-6xl space-y-6">
          <DevAuthSwitcher />

          <Card className="glass border-purple-500/20">
            <CardHeader>
              <CardTitle>Marketplace (Datasets + Models)</CardTitle>
              <div className="text-sm text-muted-foreground">
                Browse versioned datasets with robot replay previews and QC tiers.
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <div>
                <div className="text-sm font-medium">Search</div>
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="pov, mano, pick-place, warehouse…"
                />
              </div>
              <div>
                <div className="text-sm font-medium">QC Tier</div>
                <Select value={qcTier} onValueChange={(v) => setQcTier(v as any)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">all</SelectItem>
                    <SelectItem value="Validated">Validated</SelectItem>
                    <SelectItem value="Unverified">Unverified</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <div className="text-sm font-medium">Sort</div>
                <Select value={sortBy} onValueChange={(v) => setSortBy(v as any)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="popular">popular</SelectItem>
                    <SelectItem value="rating">rating</SelectItem>
                    <SelectItem value="price">price</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {filtered.map((l) => (
                <ListingCard key={l.id} listing={l} robots={robots} />
              ))}
            </div>
          </CardContent>
        </Card>
        </div>
      </div>
    </div>
  );
}

function ListingCard({ listing, robots }: { listing: DatasetListing; robots: RobotSpec[] }) {
  const supported = listing.robotsSupported
    .map((id) => robots.find((r) => r.id === id)?.name ?? id)
    .slice(0, 3);

  const thumbnailSrc = getListingThumbnailSrc(listing.thumbnailKey);
  const thumbnailAlt = getListingThumbnailAlt({ title: listing.title, thumbnailKey: listing.thumbnailKey });

  return (
    <Card className="glass border-purple-500/20 overflow-hidden">
      <div className="grid grid-cols-1 md:grid-cols-[180px,1fr]">
        <div className="relative h-[140px] w-full overflow-hidden bg-muted md:h-full">
          {thumbnailSrc ? (
            <img src={thumbnailSrc} alt={thumbnailAlt} className="h-full w-full object-cover" />
          ) : (
            <div className="h-full w-full bg-gradient-to-br from-purple-500/10 to-violet-500/10" />
          )}
          <div className="absolute left-3 top-3">
            <Badge variant={listing.qcTier === "Validated" ? "secondary" : "outline"}>{listing.qcTier}</Badge>
          </div>
        </div>

        <div>
          <CardHeader>
            <div className="flex items-start justify-between gap-2">
              <div>
                <CardTitle className="text-lg">{listing.title}</CardTitle>
                <div className="text-sm text-muted-foreground">{listing.subtitle}</div>
                <div className="mt-1 text-xs text-muted-foreground">
                  by <span className="font-medium">{listing.sellerName}</span> • updated {formatDate(listing.updatedAt)}
                </div>
              </div>
              <div className="text-right">
                <div className="text-lg font-bold">{usdFromCents(listing.priceCents)}</div>
                <Badge variant="outline">{listing.datasetVersion}</Badge>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
        <div className="text-sm text-muted-foreground line-clamp-2">{listing.description}</div>

        <div className="flex flex-wrap gap-2">
          {listing.tags.slice(0, 5).map((t) => (
            <Badge key={t} variant="outline">
              {t}
            </Badge>
          ))}
        </div>

        <div className="grid grid-cols-3 gap-2 text-sm">
          <div className="rounded border p-2">
            <div className="text-xs text-muted-foreground">Views</div>
            <div className="font-mono font-semibold">{listing.totalViews}</div>
          </div>
          <div className="rounded border p-2">
            <div className="text-xs text-muted-foreground">Purchases</div>
            <div className="font-mono font-semibold">{listing.totalPurchases}</div>
          </div>
          <div className="rounded border p-2">
            <div className="text-xs text-muted-foreground">Downloads</div>
            <div className="font-mono font-semibold">{listing.totalDownloads}</div>
          </div>
        </div>

        <div className="text-xs text-muted-foreground">
          Supported robots: <span className="font-medium">{supported.join(", ")}</span>
          {listing.robotsSupported.length > supported.length ? "…" : ""}
        </div>

        <div className="flex justify-end gap-2">
          <Link href={`/marketplace/listing/${listing.id}`}>
            <Button>Open</Button>
          </Link>
        </div>
          </CardContent>
        </div>
      </div>
    </Card>
  );
}
