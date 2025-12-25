import { SellerPortalLayout } from "@/components/seller-portal-layout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

export default function SellerPayoutsPage() {
  return (
    <SellerPortalLayout title="Payouts">
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Available</CardTitle>
            </CardHeader>
            <CardContent className="text-3xl font-bold">$3,421.00</CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Pending</CardTitle>
            </CardHeader>
            <CardContent className="text-3xl font-bold">$1,122.00</CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Next payout</CardTitle>
            </CardHeader>
            <CardContent className="text-3xl font-bold">Jan 2</CardContent>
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
                  {[1, 2, 3].map((i) => (
                    <tr key={i}>
                      <td className="py-3 font-mono">po_{String(i).padStart(4, "0")}</td>
                      <td className="py-3 text-muted-foreground">2025-12-{20 + i}</td>
                      <td className="py-3 font-mono">${(900 + i * 120).toFixed(2)}</td>
                      <td className="py-3">
                        <Badge variant={i === 1 ? "secondary" : "outline"}>{i === 1 ? "paid" : "pending"}</Badge>
                      </td>
                      <td className="py-3 text-right">
                        <Button size="sm" variant="outline" disabled>
                          Receipt
                        </Button>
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

