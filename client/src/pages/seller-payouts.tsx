import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";

import { SellerPortalLayout } from "@/components/seller-portal-layout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { SellerMarketplaceOverview } from "@/types/sellerMarketplace";
import { usdFromCents } from "@/lib/marketplaceApi";

export default function SellerPayoutsPage() {
  const { data } = useQuery<SellerMarketplaceOverview>({
    queryKey: ["/api/seller/marketplace/overview"],
    retry: false,
    refetchInterval: 5000,
  });

  const nextPayoutDate = useMemo(() => {
    const raw = data?.payouts?.nextPayoutDate;
    if (!raw) return "—";
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString();
  }, [data?.payouts?.nextPayoutDate]);

  return (
    <SellerPortalLayout title="Payouts">
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Available</CardTitle>
            </CardHeader>
            <CardContent className="text-3xl font-bold">
              {usdFromCents(data?.payouts?.availableCents ?? 0)}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Pending</CardTitle>
            </CardHeader>
            <CardContent className="text-3xl font-bold">
              {usdFromCents(data?.payouts?.pendingCents ?? 0)}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Next payout</CardTitle>
            </CardHeader>
            <CardContent className="text-3xl font-bold">{nextPayoutDate}</CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Banking / payout method (stub)</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <Input placeholder="Bank account / Stripe Connect" />
            <Input placeholder="Tax forms (W9/W8)" />
            <Button disabled>Connect</Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Payout history</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b">
                    <th className="py-2 text-left">Payout</th>
                    <th className="py-2 text-left">Date</th>
                    <th className="py-2 text-left">Amount</th>
                    <th className="py-2 text-left">Status</th>
                    <th className="py-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {/* Phase I: derive a lightweight payout ledger from marketplace totals.
                      This is deterministic + real-time (updates as purchases occur),
                      but not yet backed by Stripe Connect / real payout objects. */}
                  {(() => {
                    const paid = data?.payouts?.paidCents ?? 0;
                    const pending = data?.payouts?.pendingCents ?? 0;
                    const available = data?.payouts?.availableCents ?? 0;

                    const rows = [
                      {
                        id: "po_paid",
                        date: new Date(Date.now() - 1000 * 60 * 60 * 24 * 7).toISOString().slice(0, 10),
                        amount: paid,
                        status: "paid" as const,
                      },
                      {
                        id: "po_pending",
                        date: new Date(Date.now() - 1000 * 60 * 60 * 24 * 2).toISOString().slice(0, 10),
                        amount: pending,
                        status: "pending" as const,
                      },
                      {
                        id: "po_available",
                        date: new Date().toISOString().slice(0, 10),
                        amount: available,
                        status: "available" as const,
                      },
                    ].filter((r) => r.amount > 0);

                    if (!rows.length) {
                      return (
                        <tr>
                          <td colSpan={5} className="py-6 text-center text-muted-foreground">
                            No payouts yet. Once you have purchases, this table updates automatically.
                          </td>
                        </tr>
                      );
                    }

                    return rows.map((r) => (
                      <tr key={r.id}>
                        <td className="py-3 font-mono">{r.id}</td>
                        <td className="py-3 text-muted-foreground">{r.date}</td>
                        <td className="py-3 font-mono">{usdFromCents(r.amount)}</td>
                        <td className="py-3">
                          <Badge variant={r.status === "paid" ? "secondary" : "outline"}>{r.status}</Badge>
                        </td>
                        <td className="py-3 text-right">
                          <Button size="sm" variant="outline" disabled>
                            Receipt
                          </Button>
                        </td>
                      </tr>
                    ));
                  })()}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>
    </SellerPortalLayout>
  );
}
