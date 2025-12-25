import { Link, useRoute } from "wouter";

import { SellerPortalLayout } from "@/components/seller-portal-layout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export default function SellerListingEditorPage() {
  const [matchNew] = useRoute("/seller/listings/new");
  const [matchEdit, editParams] = useRoute("/seller/listings/:id/edit");

  const id = matchNew ? "new" : matchEdit ? editParams.id : "unknown";

  return (
    <SellerPortalLayout title={id === "new" ? "Create listing" : `Edit listing: ${id}`}>
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Listing status</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Badge variant="outline">draft</Badge>
              <Badge variant="outline">QC gate: Validated recommended</Badge>
              <Badge variant="outline">Version: v0.1.0</Badge>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" disabled>
                Save draft
              </Button>
              <Button disabled>Publish</Button>
            </div>
          </CardContent>
        </Card>

        <Tabs defaultValue="details">
          <TabsList>
            <TabsTrigger value="details">Details</TabsTrigger>
            <TabsTrigger value="pricing">Pricing</TabsTrigger>
            <TabsTrigger value="compat">Compatibility</TabsTrigger>
            <TabsTrigger value="media">Media</TabsTrigger>
            <TabsTrigger value="compliance">Compliance</TabsTrigger>
          </TabsList>

          <TabsContent value="details" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>Basic info</CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <div className="text-sm font-medium">Title</div>
                  <Input placeholder="POV Hand-to-EE Retargeting: Kitchen Pick+Place" />
                </div>
                <div className="space-y-2">
                  <div className="text-sm font-medium">Subtitle</div>
                  <Input placeholder="Video → MANO → EE intent → IK trajectories" />
                </div>
                <div className="space-y-2 md:col-span-2">
                  <div className="text-sm font-medium">Description</div>
                  <Textarea
                    placeholder="Describe what’s inside, provenance, capture setup, and intended use…"
                    className="min-h-[120px]"
                  />
                </div>
                <div className="space-y-2">
                  <div className="text-sm font-medium">Skills</div>
                  <Input placeholder="pick, place, handoff" />
                </div>
                <div className="space-y-2">
                  <div className="text-sm font-medium">Tags</div>
                  <Input placeholder="pov, mano, retargeting, calibration" />
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="pricing" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>Pricing & license</CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div className="space-y-2">
                  <div className="text-sm font-medium">Price (USD)</div>
                  <Input placeholder="99" />
                </div>
                <div className="space-y-2">
                  <div className="text-sm font-medium">License</div>
                  <Input placeholder="Commercial research license" />
                </div>
                <div className="space-y-2">
                  <div className="text-sm font-medium">Refund policy</div>
                  <Input placeholder="Digital goods: case-by-case" />
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="compat" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>Robot compatibility</CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <div className="text-sm font-medium">Supported robots</div>
                  <Input placeholder="ur5e, franka" />
                </div>
                <div className="space-y-2">
                  <div className="text-sm font-medium">Control mode</div>
                  <Input placeholder="joint position, end-effector pose" />
                </div>
                <div className="space-y-2 md:col-span-2">
                  <div className="text-sm font-medium">Calibration tier requirement</div>
                  <Input placeholder="Validated requires tier>=metadata-assisted intrinsics" />
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="media" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>Media</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="text-sm text-muted-foreground">
                  Upload hero image / preview replay video / attach documentation.
                </div>
                <Button disabled>Upload assets (stub)</Button>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="compliance" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>Compliance checklist</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <div>• Rights to distribute raw video</div>
                <div>• No personal/sensitive data</div>
                <div>• QC tier accurately represented</div>
                <div>• Provenance & transforms documented</div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>

        <div className="flex justify-between">
          <Link href="/seller/listings">
            <Button variant="outline">Back</Button>
          </Link>
          <Link href="/marketplace/listing/ds_001">
            <Button variant="outline">Open buyer preview</Button>
          </Link>
        </div>
      </div>
    </SellerPortalLayout>
  );
}

