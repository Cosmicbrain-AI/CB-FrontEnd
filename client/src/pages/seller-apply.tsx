import { useMutation, useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";

import { apiRequest, queryClient } from "@/lib/queryClient";
import { isDevAuthEnabled } from "@/lib/devAuth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { DevAuthSwitcher } from "@/components/dev-auth-switcher";

type SellerApplication = {
  id: number;
  userId: string;
  status: "pending" | "approved" | "rejected";
  companyName: string | null;
  website: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
};

export default function SellerApplyPage() {
  const [, setLocation] = useLocation();

  const { data: existingApplication } = useQuery<SellerApplication>({
    queryKey: ["/api/seller/application"],
    retry: false,
  });

  const applyMutation = useMutation({
    mutationFn: async (payload: { companyName: string; website?: string; notes?: string }) => {
      const res = await apiRequest("POST", "/api/seller/apply", payload);
      return (await res.json()) as SellerApplication;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["/api/seller/application"] });
      setLocation("/seller/status");
    },
  });

  if (existingApplication) {
    return <SellerStatusPage application={existingApplication} />;
  }

  return (
    <div className="min-h-screen bg-background p-6">
      <div className="mx-auto max-w-2xl space-y-6">
        <DevAuthSwitcher />
        <Card>
          <CardHeader>
            <CardTitle>Apply to Sell</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {!isDevAuthEnabled() ? (
              <Alert>
                <AlertTitle>Auth not wired yet</AlertTitle>
                <AlertDescription>
                  To use this UI before SuperTokens web auth is wired, start the app with
                  <code className="mx-1 rounded bg-muted px-1 py-0.5">VITE_DEV_AUTH=true</code>
                  and configure dev user env vars.
                </AlertDescription>
              </Alert>
            ) : null}

            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget;
                const formData = new FormData(form);
                const companyName = String(formData.get("companyName") ?? "").trim();
                const websiteRaw = String(formData.get("website") ?? "").trim();
                const notesRaw = String(formData.get("notes") ?? "").trim();
                if (!companyName) return;
                applyMutation.mutate({
                  companyName,
                  ...(websiteRaw ? { website: websiteRaw } : {}),
                  ...(notesRaw ? { notes: notesRaw } : {}),
                });
              }}
            >
              <div className="space-y-2">
                <label className="text-sm font-medium">Company name</label>
                <Input name="companyName" placeholder="Acme Robotics" required />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Website</label>
                <Input name="website" placeholder="https://…" />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Notes</label>
                <Textarea name="notes" placeholder="What kind of datasets will you sell?" />
              </div>
              <Button type="submit" disabled={applyMutation.isPending}>
                {applyMutation.isPending ? "Submitting…" : "Submit application"}
              </Button>
              {applyMutation.isError ? (
                <Alert variant="destructive">
                  <AlertTitle>Failed to submit</AlertTitle>
                  <AlertDescription>{(applyMutation.error as Error).message}</AlertDescription>
                </Alert>
              ) : null}
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export function SellerStatusPage({ application }: { application: SellerApplication }) {
  return (
    <div className="min-h-screen bg-background p-6">
      <div className="mx-auto max-w-2xl space-y-6">
        <DevAuthSwitcher />
        <Card>
          <CardHeader>
            <CardTitle>Seller status</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm text-muted-foreground">Application</div>
                <div className="text-lg font-semibold">#{application.id}</div>
              </div>
              <Badge
                variant={
                  application.status === "approved"
                    ? "secondary"
                    : application.status === "rejected"
                      ? "destructive"
                      : "outline"
                }
              >
                {application.status}
              </Badge>
            </div>
            <div className="grid grid-cols-1 gap-3">
              <div className="rounded border p-3">
                <div className="text-sm text-muted-foreground">Company</div>
                <div className="font-medium">{application.companyName ?? "—"}</div>
              </div>
              <div className="rounded border p-3">
                <div className="text-sm text-muted-foreground">Website</div>
                <div className="font-medium">{application.website ?? "—"}</div>
              </div>
            </div>

            {application.status === "pending" ? (
              <Alert>
                <AlertTitle>Pending review</AlertTitle>
                <AlertDescription>
                  An admin needs to approve your application. If you’re demoing locally, open the
                  Admin page and click Approve.
                </AlertDescription>
              </Alert>
            ) : null}

            {application.status === "approved" ? (
              <Alert>
                <AlertTitle>Approved</AlertTitle>
                <AlertDescription>You can now access seller features.</AlertDescription>
              </Alert>
            ) : null}

            {application.status === "rejected" ? (
              <Alert variant="destructive">
                <AlertTitle>Rejected</AlertTitle>
                <AlertDescription>Please contact support if you think this is a mistake.</AlertDescription>
              </Alert>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
