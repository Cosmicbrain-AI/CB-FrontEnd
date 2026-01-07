import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";

import { SellerPortalLayout } from "@/components/seller-portal-layout";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";
import type { SellerMarketplaceOverview } from "@/types/sellerMarketplace";

export default function SellerAnalyticsPage() {
  const { data } = useQuery<SellerMarketplaceOverview>({
    queryKey: ["/api/seller/marketplace/overview"],
    retry: false,
    refetchInterval: 5000,
  });

  const series = useMemo(() => {
    return (data?.last30Days ?? []).map((d) => ({
      date: d.date.slice(5),
      views: d.views,
      previews: d.previewOpens,
      checkouts: d.checkoutStarts,
      purchases: d.purchases,
    }));
  }, [data]);

  const totals = data?.totals ?? {
    views: 0,
    previewOpens: 0,
    checkoutStarts: 0,
    purchases: 0,
    revenueCents: 0,
    previewRate: 0,
    checkoutRate: 0,
    purchaseRate: 0,
  };

  return (
    <SellerPortalLayout title="Analytics">
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Top demand</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Robot</span>
                <Badge variant="secondary">{data?.robots?.[0]?.name ?? "—"}</Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Skill</span>
                <Badge variant="secondary">{data?.topListings?.[0]?.title ? "top listing" : "—"}</Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Traffic source</span>
                <Badge variant="outline">direct</Badge>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Quality → sales</CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">
              Correlation between QC tier, IK success rate, and conversion rate. Available with more data.
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Geo breakdown</CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">
              Regional distribution (US, EU, APAC). Available with more data.
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Funnel over time</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="mb-4 grid grid-cols-2 gap-3 text-sm md:grid-cols-6">
              <Metric label="Views" value={totals.views} />
              <Metric label="Previews" value={totals.previewOpens} />
              <Metric label="Checkouts" value={totals.checkoutStarts} />
              <Metric label="Purchases" value={totals.purchases} />
              <Metric label="Preview rate" value={`${Math.round(totals.previewRate * 100)}%`} />
              <Metric label="Purchase rate" value={`${Math.round(totals.purchaseRate * 100)}%`} />
            </div>
            <ChartContainer
              className="h-[360px]"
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
          </CardContent>
        </Card>
      </div>
    </SellerPortalLayout>
  );
}

function Metric({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-lg border p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 text-lg font-bold tabular-nums">{value}</div>
    </div>
  );
}
