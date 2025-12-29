import { useQuery } from "@tanstack/react-query";

import { SellerPortalLayout } from "@/components/seller-portal-layout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { SellerOrder } from "@/lib/sellerApi";
import { usdFromCents } from "@/lib/marketplaceApi";

export default function SellerOrdersPage() {
  const { data: ordersResp } = useQuery<{ orders: SellerOrder[] }>({
    queryKey: ["/api/seller/orders"],
  });

  const orders = ordersResp?.orders ?? [];

  return (
    <SellerPortalLayout title="Orders">
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Orders & entitlements</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <Input placeholder="Search buyer id / listing / order id…" />
            <Input placeholder="Status (paid/refunded/disputed)" />
            <Input placeholder="Time range (last 7d, 30d)" />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent orders</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b">
                    <th className="py-2 text-left">Order</th>
                    <th className="py-2 text-left">Listing</th>
                    <th className="py-2 text-left">Buyer</th>
                    <th className="py-2 text-left">Amount</th>
                    <th className="py-2 text-left">Status</th>
                    <th className="py-2 text-left">Downloads</th>
                    <th className="py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {orders.map((o) => (
                    <tr key={o.id}>
                      <td className="py-3">
                        <div className="font-mono">{o.orderId}</div>
                        <div className="text-xs text-muted-foreground">{new Date(o.createdAt).toLocaleDateString()}</div>
                      </td>
                      <td className="py-3">
                        <div className="font-medium">#{o.listingId}</div>
                      </td>
                      <td className="py-3 font-mono">{o.buyerUserId}</td>
                      <td className="py-3 font-mono">{usdFromCents(o.amountCents)}</td>
                      <td className="py-3">
                        <Badge variant={o.status === "paid" ? "secondary" : "outline"}>{o.status}</Badge>
                      </td>
                      <td className="py-3 font-mono">0</td>
                      <td className="py-3 text-right">
                        <div className="flex justify-end gap-2">
                          <Button size="sm" variant="outline" disabled>
                            View
                          </Button>
                          <Button size="sm" variant="outline" disabled>
                            Revoke entitlement
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {!orders.length ? (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-sm text-muted-foreground">
                        No orders yet.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>
    </SellerPortalLayout>
  );
}
