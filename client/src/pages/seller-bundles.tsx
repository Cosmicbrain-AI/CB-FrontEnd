import { useQuery } from "@tanstack/react-query";

import type { MarketplaceBundleResponse, MarketplaceEpisodesResponse } from "@/lib/marketplaceApi";
import { SellerPortalLayout } from "@/components/seller-portal-layout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { DatasetPreviewPlayer } from "@/components/dataset-preview-player";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export default function SellerBundlesPage() {
  // For now, demo uses ds_001 as the canonical "bundle".
  const listingId = "ds_001";

  const { data: bundleResp } = useQuery<MarketplaceBundleResponse>({
    queryKey: [`/api/marketplace/listings/${listingId}/bundle`],
  });

  const { data: episodesResp } = useQuery<MarketplaceEpisodesResponse>({
    queryKey: [`/api/marketplace/listings/${listingId}/episodes`],
  });

  const bundle = bundleResp?.bundle ?? null;
  const episodes = episodesResp?.episodes ?? [];
  const robots = episodesResp?.robots ?? [];

  return (
    <SellerPortalLayout title="Bundles">
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Bundle browser (seller view)</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            This is the same artifact browser buyers see, but sellers will additionally see pipeline provenance,
            upload inputs, and publish gating.
          </CardContent>
        </Card>

        <Tabs defaultValue="files">
          <TabsList>
            <TabsTrigger value="files">Files</TabsTrigger>
            <TabsTrigger value="episodes">Episodes</TabsTrigger>
          </TabsList>

          <TabsContent value="files">
            <Card>
              <CardHeader>
                <CardTitle>Manifest</CardTitle>
              </CardHeader>
              <CardContent>
                {bundle ? (
                  <div className="space-y-3">
                    <div className="text-sm text-muted-foreground">
                      Listing <span className="font-mono">{bundle.listingId}</span> • Version {bundle.version}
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
                                <span className="w-[110px] text-right font-mono text-xs text-muted-foreground">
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
                  </div>
                ) : (
                  <div className="text-sm text-muted-foreground">Loading…</div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="episodes" className="space-y-4">
            {episodes.length ? (
              <DatasetPreviewPlayer listingId={listingId} robots={robots} episode={episodes[0]} />
            ) : (
              <Card>
                <CardHeader>
                  <CardTitle>Loading…</CardTitle>
                </CardHeader>
              </Card>
            )}
          </TabsContent>
        </Tabs>
      </div>
    </SellerPortalLayout>
  );
}

