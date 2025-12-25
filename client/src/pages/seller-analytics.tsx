import { useMemo } from "react";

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

function makeSeries() {
  return Array.from({ length: 30 }).map((_, i) => {
    const views = Math.round(120 + 40 * Math.sin(i / 4) + i * 3);
    const previews = Math.round(views * 0.55);
    const checkouts = Math.round(previews * 0.18);
    const purchases = Math.round(checkouts * 0.42);
    const date = `12-${String(i + 1).padStart(2, "0")}`;
    return { date, views, previews, checkouts, purchases };
  });
}

export default function SellerAnalyticsPage() {
  const series = useMemo(() => makeSeries(), []);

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
                <Badge variant="secondary">UR5e</Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Skill</span>
                <Badge variant="secondary">pick+place</Badge>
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
              Stub: correlation between QC tier / IK success rate and conversion.
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Geo breakdown</CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">
              Stub: US / EU / APAC distribution.
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Funnel over time (stub)</CardTitle>
          </CardHeader>
          <CardContent>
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

