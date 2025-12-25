import { SellerPortalLayout } from "@/components/seller-portal-layout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

export default function SellerSettingsPage() {
  return (
    <SellerPortalLayout title="Settings">
      <div className="space-y-6">
        <Card className="glass border-purple-500/20">
          <CardHeader>
            <CardTitle>Seller profile (stub)</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <div className="text-sm font-medium">Display name</div>
              <Input placeholder="RoboTech Labs" />
            </div>
            <div className="space-y-2">
              <div className="text-sm font-medium">Website</div>
              <Input placeholder="https://robotech.example" />
            </div>
            <div className="space-y-2 md:col-span-2">
              <div className="text-sm font-medium">Seller status</div>
              <div className="flex items-center gap-2">
                <Badge variant="secondary">approved</Badge>
                <Badge variant="outline">tier: v0</Badge>
              </div>
            </div>
            <div className="md:col-span-2">
              <Button disabled>Save (stub)</Button>
            </div>
          </CardContent>
        </Card>

        <Card className="glass border-purple-500/20">
          <CardHeader>
            <CardTitle>Notifications (stub)</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            Next: alerts for pipeline failures, QC regressions, and sales events.
          </CardContent>
        </Card>
      </div>
    </SellerPortalLayout>
  );
}

