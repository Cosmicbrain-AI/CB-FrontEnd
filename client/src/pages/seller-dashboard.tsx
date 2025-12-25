import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";

import { DevAuthSwitcher } from "@/components/dev-auth-switcher";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";
import {
  ChartLegend,
  ChartLegendContent,
} from "@/components/ui/chart";
import type { SellerMarketplaceOverview } from "@/types/sellerMarketplace";
import { usdFromCents } from "@/lib/marketplaceApi";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";

type SellerDashboardSummary = {
  uploadsCompleted: number;
  jobsCreated: number;
  sellerApplied: number;
  sellerApproved: number;
  last30Days: {
    date: string;
    uploadsCompleted: number;
    jobsCreated: number;
  }[];
};

export default function SellerDashboardPage() {
  const { data, isLoading, error } = useQuery<SellerDashboardSummary>({
    queryKey: ["/api/seller/dashboard/summary"],
    retry: false,
    refetchInterval: 5000,
  });

  const { data: marketplaceOverview } = useQuery<SellerMarketplaceOverview>({
    queryKey: ["/api/seller/marketplace/overview"],
    retry: false,
    refetchInterval: 5000,
  });

  const chartData = useMemo(() => {
    return (data?.last30Days ?? []).map((d) => ({
      date: d.date.slice(5),
      uploads: d.uploadsCompleted,
      jobs: d.jobsCreated,
    }));
  }, [data]);

  const funnelSeries = useMemo(() => {
    return (marketplaceOverview?.last30Days ?? []).map((d) => ({
      date: d.date.slice(5),
      views: d.views,
      previews: d.previewOpens,
      checkouts: d.checkoutStarts,
      purchases: d.purchases,
    }));
  }, [marketplaceOverview]);

  return (
    <div className="min-h-screen bg-background p-6">
      <div className="mx-auto max-w-6xl space-y-6">
        <DevAuthSwitcher />

        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold">Seller Dashboard</h1>
            <p className="text-sm text-muted-foreground">Phase I: pipeline + marketplace visibility</p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
          <MetricCard title="Uploads" value={data?.uploadsCompleted ?? 0} loading={isLoading} />
          <MetricCard title="Jobs" value={data?.jobsCreated ?? 0} loading={isLoading} />
          <MetricCard title="Applied" value={data?.sellerApplied ?? 0} loading={isLoading} />
          <MetricCard title="Approved" value={data?.sellerApproved ?? 0} loading={isLoading} />
        </div>

        <Tabs defaultValue="pipeline">
          <TabsList>
            <TabsTrigger value="pipeline">Pipeline</TabsTrigger>
            <TabsTrigger value="marketplace">Marketplace</TabsTrigger>
            <TabsTrigger value="payouts">Payouts</TabsTrigger>
          </TabsList>

          <TabsContent value="pipeline" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>Last 30 days (pipeline events)</CardTitle>
              </CardHeader>
              <CardContent>
                {error ? (
                  <div className="text-sm text-destructive">{(error as Error).message}</div>
                ) : null}

                <ChartContainer
                  className="h-[320px] w-full"
                  config={{
                    uploads: { label: "Uploads", color: "hsl(var(--chart-1))" },
                    jobs: { label: "Jobs", color: "hsl(var(--chart-2))" },
                  }}
                >
                  <AreaChart data={chartData} margin={{ left: 12, right: 12 }}>
                    <CartesianGrid vertical={false} />
                    <XAxis dataKey="date" tickLine={false} axisLine={false} tickMargin={8} />
                    <YAxis tickLine={false} axisLine={false} tickMargin={8} width={40} />
                    <ChartTooltip cursor={false} content={<ChartTooltipContent />} />
                    <Area
                      type="monotone"
                      dataKey="uploads"
                      stroke="var(--color-uploads)"
                      fill="var(--color-uploads)"
                      fillOpacity={0.2}
                    />
                    <Area
                      type="monotone"
                      dataKey="jobs"
                      stroke="var(--color-jobs)"
                      fill="var(--color-jobs)"
                      fillOpacity={0.12}
                    />
                  </AreaChart>
                </ChartContainer>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="marketplace" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>Sales funnel (stub)</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-6">
                  <MetricCard title="Views" value={marketplaceOverview?.totals.views ?? 0} loading={!marketplaceOverview} />
                  <MetricCard title="Previews" value={marketplaceOverview?.totals.previewOpens ?? 0} loading={!marketplaceOverview} />
                  <MetricCard title="Checkouts" value={marketplaceOverview?.totals.checkoutStarts ?? 0} loading={!marketplaceOverview} />
                  <MetricCard title="Purchases" value={marketplaceOverview?.totals.purchases ?? 0} loading={!marketplaceOverview} />
                  <MetricCard title="Revenue" value={usdFromCents(marketplaceOverview?.totals.revenueCents ?? 0)} loading={!marketplaceOverview} />
                  <MetricCard title="Purchase rate" value={`${Math.round((marketplaceOverview?.totals.purchaseRate ?? 0) * 100)}%`} loading={!marketplaceOverview} />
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
                  <AreaChart data={funnelSeries} margin={{ left: 12, right: 12 }}>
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
                    <CardTitle className="text-base">Top listings (stub)</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="grid gap-2">
                      {(marketplaceOverview?.topListings ?? []).map((l) => (
                        <div key={l.listingId} className="flex items-center justify-between rounded border p-2 text-sm">
                          <div className="min-w-0">
                            <div className="truncate font-medium">{l.title}</div>
                            <div className="text-xs text-muted-foreground">{l.listingId}</div>
                          </div>
                          <div className="flex items-center gap-2">
                            <Badge variant={l.qcTier === "Validated" ? "secondary" : "outline"}>{l.qcTier}</Badge>
                            <span className="font-mono text-xs text-muted-foreground">views {l.views}</span>
                            <span className="font-mono text-xs text-muted-foreground">purchases {l.purchases}</span>
                            <span className="font-mono text-xs">{usdFromCents(l.revenueCents)}</span>
                            <Link href={`/marketplace/listing/${l.listingId}`} className="text-xs underline">
                              Open
                            </Link>
                          </div>
                        </div>
                      ))}
                      {!marketplaceOverview?.topListings?.length ? (
                        <div className="text-sm text-muted-foreground">No listings yet (stub data depends on sellerUserId).</div>
                      ) : null}
                    </div>
                  </CardContent>
                </Card>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="payouts" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>Payouts (stub)</CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-4">
                <MetricCard title="Available" value={usdFromCents(marketplaceOverview?.payouts.availableCents ?? 0)} loading={!marketplaceOverview} />
                <MetricCard title="Pending" value={usdFromCents(marketplaceOverview?.payouts.pendingCents ?? 0)} loading={!marketplaceOverview} />
                <MetricCard title="Paid" value={usdFromCents(marketplaceOverview?.payouts.paidCents ?? 0)} loading={!marketplaceOverview} />
                <MetricCard
                  title="Next payout"
                  value={marketplaceOverview?.payouts.nextPayoutDate ? new Date(marketplaceOverview.payouts.nextPayoutDate).toLocaleDateString() : "—"}
                  loading={!marketplaceOverview}
                />
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>

      </div>
    </div>
  );
}

function MetricCard({
  title,
  value,
  loading,
}: {
  title: string;
  value: number | string;
  loading: boolean;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm text-muted-foreground">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="text-3xl font-bold tabular-nums">{loading ? "…" : value}</div>
      </CardContent>
    </Card>
  );
}
