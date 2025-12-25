import { SellerPortalLayout } from "@/components/seller-portal-layout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

export default function SellerOrdersPage() {
  return (
    <SellerPortalLayout title="Orders">
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Orders & entitlements (stub)</CardTitle>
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
                  {[1, 2, 3, 4, 5].map((i) => (
                    <tr key={i}>
                      <td className="py-3">
                        <div className="font-mono">ord_{String(i).padStart(4, "0")}</div>
                        <div className="text-xs text-muted-foreground">2025-12-24</div>
                      </td>
                      <td className="py-3">
                        <div className="font-medium">ds_001</div>
                        <div className="text-xs text-muted-foreground">Kitchen Pick+Place</div>
                      </td>
                      <td className="py-3 font-mono">buyer_{100 + i}</td>
                      <td className="py-3 font-mono">$99.00</td>
                      <td className="py-3">
                        <Badge variant={i % 5 === 0 ? "outline" : "secondary"}>{i % 5 === 0 ? "refunded" : "paid"}</Badge>
                      </td>
                      <td className="py-3 font-mono">{Math.min(3, i)}</td>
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
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>
    </SellerPortalLayout>
  );
}

