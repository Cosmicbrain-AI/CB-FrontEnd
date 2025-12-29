import { useQuery, useMutation } from "@tanstack/react-query";
import { Link } from "wouter";
import { Download, Package } from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { DevAuthSwitcher } from "@/components/dev-auth-switcher";
import { getSignedDownload, type BuyerEntitlement } from "@/lib/buyerApi";
import type { SellerListing } from "@/lib/sellerApi";
import { usdFromCents } from "@/lib/marketplaceApi";

export default function BuyerPurchasesPage() {
  const { data, isLoading } = useQuery<{ entitlements: { entitlement: BuyerEntitlement; listing: SellerListing }[] }>({
    queryKey: ["/api/me/purchases"],
  });

  const purchases = data?.entitlements ?? [];

  return (
    <div className="min-h-screen bg-background relative overflow-hidden">
      <div className="absolute inset-0 gradient-mesh opacity-25" />
      
      <div className="relative z-10 mx-auto max-w-6xl px-6 py-8 space-y-8">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold">My Purchases</h1>
            <p className="text-muted-foreground mt-1">
              Manage your acquired datasets and models
            </p>
          </div>
          <div className="flex items-center gap-4">
            <DevAuthSwitcher />
            <Link href="/marketplace">
              <Button variant="outline">Browse Marketplace</Button>
            </Link>
          </div>
        </div>

        {isLoading ? (
          <Card className="glass border-purple-500/20">
            <CardHeader>
              <CardTitle>Loading purchases...</CardTitle>
            </CardHeader>
          </Card>
        ) : (
          <div className="grid gap-6">
            {purchases.length === 0 ? (
              <Card className="glass border-purple-500/20">
                <CardHeader>
                  <CardTitle>No purchases yet</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-muted-foreground mb-4">
                    You haven't purchased any datasets or models yet.
                  </p>
                  <Link href="/marketplace">
                    <Button>Explore Marketplace</Button>
                  </Link>
                </CardContent>
              </Card>
            ) : (
              purchases.map(({ entitlement, listing }) => (
                <PurchaseCard 
                  key={entitlement.id} 
                  entitlement={entitlement} 
                  listing={listing} 
                />
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function PurchaseCard({ 
  entitlement, 
  listing 
}: { 
  entitlement: BuyerEntitlement; 
  listing: SellerListing; 
}) {
  const downloadMutation = useMutation({
    mutationFn: async () => {
      const { url } = await getSignedDownload(entitlement.entitlementId);
      return url;
    },
    onSuccess: (url) => {
      window.location.href = url;
    },
  });

  return (
    <Card className="glass border-purple-500/20">
      <CardContent className="p-6">
        <div className="flex flex-col md:flex-row gap-6">
          <div className="h-32 w-32 shrink-0 overflow-hidden rounded-lg bg-muted border border-border/50">
            {/* Placeholder for thumbnail */}
            <div className="h-full w-full grid place-items-center bg-gradient-to-br from-purple-500/10 to-violet-500/10">
              <Package className="h-10 w-10 text-muted-foreground/50" />
            </div>
          </div>
          
          <div className="flex-1 min-w-0 space-y-2">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-xl font-semibold truncate">{listing.title}</h3>
                <div className="flex items-center gap-2 mt-1 text-sm text-muted-foreground">
                  <span>Purchased on {new Date(entitlement.createdAt).toLocaleDateString()}</span>
                  <span>•</span>
                  <span>Order #{entitlement.orderId}</span>
                </div>
              </div>
              <Badge variant="secondary">Owned</Badge>
            </div>

            <p className="text-sm text-muted-foreground line-clamp-2">
              {listing.description}
            </p>

            <div className="flex flex-wrap gap-2 mt-4">
              {listing.qcTier === "Validated" && (
                <Badge variant="outline" className="border-green-500/30 text-green-500">
                  QC Validated
                </Badge>
              )}
              <Badge variant="outline">{listing.datasetVersion}</Badge>
              {listing.robotsSupported.map(robot => (
                <Badge key={robot} variant="outline" className="font-mono text-xs">
                  {robot}
                </Badge>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-3 justify-center border-l border-border/50 pl-6 ml-2">
            <Button 
              onClick={() => downloadMutation.mutate()} 
              disabled={downloadMutation.isPending}
              className="w-full md:w-auto"
            >
              <Download className="mr-2 h-4 w-4" />
              {downloadMutation.isPending ? "Preparing..." : "Download Bundle"}
            </Button>
            <Link href={`/marketplace/listing/${listing.publicId}`}>
              <Button variant="outline" className="w-full md:w-auto">
                View Listing
              </Button>
            </Link>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
