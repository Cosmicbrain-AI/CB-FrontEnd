import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";

import { DevAuthSwitcher } from "@/components/dev-auth-switcher";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, XAxis, YAxis } from "recharts";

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

  const chartData = useMemo(() => {
    return (data?.last30Days ?? []).map((d) => ({
      date: d.date.slice(5),
      uploads: d.uploadsCompleted,
      jobs: d.jobsCreated,
    }));
  }, [data]);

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

        <Card>
          <CardHeader>
            <CardTitle>Last 30 days</CardTitle>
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

            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
              <Card className="border-dashed">
                <CardHeader>
                  <CardTitle className="text-base">GMV (coming soon)</CardTitle>
                </CardHeader>
                <CardContent className="text-sm text-muted-foreground">
                  Once listings/orders land, this will show revenue, conversion, and top products.
                </CardContent>
              </Card>
              <Card className="border-dashed">
                <CardHeader>
                  <CardTitle className="text-base">Top listings (coming soon)</CardTitle>
                </CardHeader>
                <CardContent className="text-sm text-muted-foreground">
                  Will rank listings by views, checkout starts, and purchases.
                </CardContent>
              </Card>
              <Card className="border-dashed">
                <CardHeader>
                  <CardTitle className="text-base">Quality / QC (Phase II)</CardTitle>
                </CardHeader>
                <CardContent className="text-sm text-muted-foreground">
                  Will show validated tier %, IK success, and replay violations.
                </CardContent>
              </Card>
            </div>
          </CardContent>
        </Card>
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
  value: number;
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

