import { Link } from "wouter";

import { SellerPortalLayout } from "@/components/seller-portal-layout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export default function SellerListingsPage() {
  return (
    <SellerPortalLayout title="Listings">
      <div className="space-y-6">
        <div className="flex items-center justify-between gap-3">
          <div className="text-sm text-muted-foreground">
            Manage products derived from ProcessingRuns (datasets + models).
          </div>
          <Link href="/seller/listings/new">
            <Button>Create listing</Button>
          </Link>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Filters</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-3 md:grid-cols-4">
            <Input placeholder="Search title, tag, robot…" />
            <Input placeholder="QC tier (Validated/Unverified)" />
            <Input placeholder="Status (draft/published/unlisted)" />
            <Input placeholder="Robot (ur5e, franka…)" />
          </CardContent>
        </Card>

        <Tabs defaultValue="datasets">
          <TabsList>
            <TabsTrigger value="datasets">Datasets</TabsTrigger>
            <TabsTrigger value="models">Models</TabsTrigger>
          </TabsList>

          <TabsContent value="datasets" className="space-y-4">
            <ListingsTable kind="dataset" />
          </TabsContent>
          <TabsContent value="models" className="space-y-4">
            <ListingsTable kind="model" />
          </TabsContent>
        </Tabs>
      </div>
    </SellerPortalLayout>
  );
}

function ListingsTable({ kind }: { kind: "dataset" | "model" }) {
  const rows = kind === "dataset"
    ? [
        {
          id: "ds_001",
          title: "POV Hand-to-EE Retargeting: Kitchen Pick+Place",
          status: "published",
          qc: "Validated",
          price: "$99.00",
          robots: "UR5e, Franka, KUKA",
          updated: "today",
        },
        {
          id: "ds_002",
          title: "Warehouse Tote Sort",
          status: "draft",
          qc: "Unverified",
          price: "$149.00",
          robots: "Fetch, UR5e",
          updated: "3 days ago",
        },
      ]
    : [
        {
          id: "m_001",
          title: "Pick+Place Policy (baseline)",
          status: "draft",
          qc: "N/A",
          price: "$299.00",
          robots: "UR5e",
          updated: "yesterday",
        },
      ];

  return (
    <Card>
      <CardHeader>
        <CardTitle>{kind === "dataset" ? "Dataset listings" : "Model listings"}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b">
                <th className="py-2 text-left">Title</th>
                <th className="py-2 text-left">Status</th>
                <th className="py-2 text-left">QC</th>
                <th className="py-2 text-left">Price</th>
                <th className="py-2 text-left">Robots</th>
                <th className="py-2 text-left">Updated</th>
                <th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="py-3">
                    <div className="font-medium">{r.title}</div>
                    <div className="text-xs text-muted-foreground font-mono">{r.id}</div>
                  </td>
                  <td className="py-3">
                    <Badge variant={r.status === "published" ? "secondary" : "outline"}>{r.status}</Badge>
                  </td>
                  <td className="py-3">
                    <Badge variant={r.qc === "Validated" ? "secondary" : "outline"}>{r.qc}</Badge>
                  </td>
                  <td className="py-3 font-mono">{r.price}</td>
                  <td className="py-3 text-muted-foreground">{r.robots}</td>
                  <td className="py-3 text-muted-foreground">{r.updated}</td>
                  <td className="py-3 text-right">
                    <div className="flex justify-end gap-2">
                      {r.id.startsWith("ds_") ? (
                        <Link href={`/marketplace/listing/${r.id}`}>
                          <Button size="sm" variant="outline">Preview</Button>
                        </Link>
                      ) : null}
                      <Link href={`/seller/listings/${r.id}/edit`}>
                        <Button size="sm">Edit</Button>
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}

