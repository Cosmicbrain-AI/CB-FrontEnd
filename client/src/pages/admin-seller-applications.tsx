import { useMutation, useQuery } from "@tanstack/react-query";

import { apiRequest, queryClient } from "@/lib/queryClient";
import { isDevAuthEnabled } from "@/lib/devAuth";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { DevAuthSwitcher } from "@/components/dev-auth-switcher";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { QC_TIERS } from "@shared/taxonomy";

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

type SellerAuthMe = {
  userId: string;
  role: "buyer" | "seller" | "admin";
  sellerStatus: "unapproved" | "approved" | "suspended";
  minPublishQcTier: QcTier;
};

type QcTier = "Unverified" | "Validated";

function statusVariant(status: SellerApplication["status"]) {
  if (status === "approved") return "secondary";
  if (status === "rejected") return "destructive";
  return "outline";
}

export default function AdminSellerApplicationsPage() {
  const { data: me } = useQuery<SellerAuthMe | null>({
    queryKey: ["/api/auth/me"],
    retry: false,
  });

  const {
    data: applications = [],
    isLoading,
    error,
  } = useQuery<SellerApplication[]>({
    queryKey: ["/api/admin/seller-applications"],
    retry: false,
  });

  const approveMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiRequest("POST", `/api/admin/seller-applications/${id}/approve`, {});
      return res.json();
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["/api/admin/seller-applications"] });
      await queryClient.invalidateQueries({ queryKey: ["/api/seller/application"] });
    },
  });

  const updatePublishPolicyMutation = useMutation({
    mutationFn: async (input: { sellerUserId: string; minPublishQcTier: QcTier }) => {
      const res = await apiRequest(
        "POST",
        `/api/admin/sellers/${encodeURIComponent(input.sellerUserId)}/publish-policy`,
        { minPublishQcTier: input.minPublishQcTier },
      );
      return res.json();
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["/api/auth/me"] });
      await queryClient.invalidateQueries({ queryKey: ["/api/admin/seller-applications"] });
    },
  });

  const rejectMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiRequest("POST", `/api/admin/seller-applications/${id}/reject`, {});
      return res.json();
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["/api/admin/seller-applications"] });
      await queryClient.invalidateQueries({ queryKey: ["/api/seller/application"] });
    },
  });

  return (
    <div className="min-h-screen bg-background p-6">
      <div className="mx-auto max-w-5xl space-y-6">
        <DevAuthSwitcher />
        <Card>
          <CardHeader>
            <CardTitle>Admin: Seller Applications</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {!isDevAuthEnabled() ? (
              <Alert>
                <AlertTitle>Auth not wired yet</AlertTitle>
                <AlertDescription>
                  To use this UI before SuperTokens web auth is wired, start the app with
                  <code className="mx-1 rounded bg-muted px-1 py-0.5">VITE_DEV_AUTH=true</code>
                  and set
                  <code className="mx-1 rounded bg-muted px-1 py-0.5">VITE_DEV_AUTH_ROLE=admin</code>.
                </AlertDescription>
              </Alert>
            ) : null}

            {error ? (
              <Alert variant="destructive">
                <AlertTitle>Failed to load</AlertTitle>
                <AlertDescription>{(error as Error).message}</AlertDescription>
              </Alert>
            ) : null}

            {me?.role === "admin" ? (
              <Alert>
                <AlertTitle>Publish policy</AlertTitle>
                <AlertDescription>
                  Approved sellers can be assigned a minimum QC tier required to publish.
                  Current admin user: <code className="mx-1 rounded bg-muted px-1 py-0.5">{me.userId}</code>
                </AlertDescription>
              </Alert>
            ) : null}

            <div className="rounded border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>ID</TableHead>
                    <TableHead>User</TableHead>
                    <TableHead>Company</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isLoading ? (
                    <TableRow>
                      <TableCell colSpan={5} className="text-muted-foreground">
                        Loading…
                      </TableCell>
                    </TableRow>
                  ) : applications.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="text-muted-foreground">
                        No applications yet.
                      </TableCell>
                    </TableRow>
                  ) : (
                    applications.map((app) => (
                      <TableRow key={app.id}>
                        <TableCell className="font-medium">{app.id}</TableCell>
                        <TableCell className="font-mono text-xs">{app.userId}</TableCell>
                        <TableCell>{app.companyName ?? "—"}</TableCell>
                        <TableCell>
                          <Badge variant={statusVariant(app.status)}>{app.status}</Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="inline-flex gap-2">
                            <Button
                              size="sm"
                              disabled={
                                approveMutation.isPending ||
                                app.status === "approved" ||
                                app.status === "rejected"
                              }
                              onClick={() => approveMutation.mutate(app.id)}
                            >
                              Approve
                            </Button>
                            <Button
                              size="sm"
                              variant="destructive"
                              disabled={
                                rejectMutation.isPending ||
                                app.status === "approved" ||
                                app.status === "rejected"
                              }
                              onClick={() => rejectMutation.mutate(app.id)}
                            >
                              Reject
                            </Button>
                          </div>

                          {app.status === "approved" ? (
                            <div className="mt-2 flex items-center justify-end gap-2">
                              <span className="text-xs text-muted-foreground">Min QC to publish</span>
                              <Select
                                defaultValue={"Unverified"}
                                onValueChange={(v) =>
                                  updatePublishPolicyMutation.mutate({
                                    sellerUserId: app.userId,
                                    minPublishQcTier: (v === "Validated" ? "Validated" : "Unverified") as QcTier,
                                  })
                                }
                              >
                                <SelectTrigger className="h-8 w-[160px]">
                                  <SelectValue placeholder="Select tier" />
                                </SelectTrigger>
                                <SelectContent>
                                  {QC_TIERS.map((tier) => (
                                    <SelectItem key={tier} value={tier}>
                                      {tier}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                          ) : null}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
