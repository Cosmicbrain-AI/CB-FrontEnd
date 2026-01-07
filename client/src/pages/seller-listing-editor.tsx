import { Link, useLocation, useRoute } from "wouter";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { useEffect, useState } from "react";

import { SellerPortalLayout } from "@/components/seller-portal-layout";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { publishListing, updateListing, type SellerListing } from "@/lib/sellerApi";
import { queryClient } from "@/lib/queryClient";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { CAPTURE_VIEWS, SCENES, SKILL_TAGS, PRIMARY_ROBOT_ID } from "@shared/taxonomy";
import { getListingThumbnailSrc } from "@/lib/listingThumbnails";

// Available thumbnail keys for Phase I
const THUMBNAIL_OPTIONS = [
  "Robot_cutting_onions_chef_7f1761b6",
  "Robot_assembling_PCB_electronics_de1d7aac",
  "Surgical_robot_operating_room_5e2d741e",
  "Warehouse_robot_on_wheels_7ded1ae9",
  "Robot_cleaning_floor_home_efd3621f",
  "Garden_robot_watering_plants_95d6461a",
] as const;

export default function SellerListingEditorPage() {
  const [matchEdit, editParams] = useRoute("/seller/listings/:id/edit");
  const publicId = matchEdit ? editParams.id : null;
  const [, setLocation] = useLocation();
  const [publishDialogOpen, setPublishDialogOpen] = useState(false);
  const { toast } = useToast();

  const { data: listingResp, isLoading } = useQuery<{ listing: SellerListing }>({
    enabled: !!publicId,
    queryKey: [`/api/seller/listings/${publicId}`],
  });

  const listing = listingResp?.listing;

  const form = useForm({
    defaultValues: {
      title: "",
      subtitle: "",
      description: "",
      priceCents: 0,
      includeOriginalVideo: true,
      robotsSupported: "",
      thumbnailKey: "Robot_cutting_onions_chef_7f1761b6",
      // Backward-compatible raw fields (comma-separated). We keep these because existing listings store tags/skills arrays.
      // New UI writes canonical values back into these strings so server receives arrays.
      tags: "",
      skills: "",

      // New structured fields
      captureView: "pov" as string,
      scene: "other" as string,
      skillIds: [] as string[],
    },
  });

  useEffect(() => {
    if (listing) {
      const tags = listing.tags ?? [];
      const captureView = tags.find((t) => (CAPTURE_VIEWS as readonly string[]).includes(t)) ?? "pov";
      const scene = tags.find((t) => (SCENES as readonly string[]).includes(t)) ?? "other";

      form.reset({
        title: listing.title,
        subtitle: listing.subtitle,
        description: listing.description,
        priceCents: listing.priceCents / 100, // Display as dollars
        includeOriginalVideo: listing.includeOriginalVideo,
        robotsSupported: listing.robotsSupported.join(", "),
        thumbnailKey: listing.thumbnailKey || "Robot_cutting_onions_chef_7f1761b6",
        tags: listing.tags.join(", "),
        skills: listing.skills.join(", "),

        captureView,
        scene,
        skillIds: listing.skills ?? [],
      });
    }
  }, [listing, form]);

  const saveMutation = useMutation({
    mutationFn: async (values: any) => {
      if (!publicId) return;

      // Merge structured taxonomy fields into the legacy arrays:
      // - tags must include one capture view + one scene (server enforces at publish time)
      // - skills is an array of skill IDs
      const baseTags = values.tags
        .split(",")
        .map((s: string) => s.trim())
        .filter(Boolean)
        // remove any existing scene/view tags so we can replace deterministically
        .filter((t: string) => !(CAPTURE_VIEWS as readonly string[]).includes(t))
        .filter((t: string) => !(SCENES as readonly string[]).includes(t));

      const mergedTags = Array.from(new Set([values.captureView, values.scene, ...baseTags]));

      return await updateListing(publicId, {
        ...values,
        priceCents: Math.round(Number(values.priceCents) * 100),
        robotsSupported: values.robotsSupported
          .split(",")
          .map((s: string) => s.trim())
          .filter(Boolean),
        tags: mergedTags,
        skills: Array.isArray(values.skillIds) ? values.skillIds : [],
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/seller/listings/${publicId}`] });
    },
  });

  const publishMutation = useMutation({
    mutationFn: async () => {
      if (!publicId) throw new Error("No listing ID");
      
      // First save the current form values to ensure tags/skills are persisted
      const values = form.getValues();
      const baseTags = values.tags
        .split(",")
        .map((s: string) => s.trim())
        .filter(Boolean)
        .filter((t: string) => !(CAPTURE_VIEWS as readonly string[]).includes(t))
        .filter((t: string) => !(SCENES as readonly string[]).includes(t));

      const mergedTags = Array.from(new Set([values.captureView, values.scene, ...baseTags]));

      await updateListing(publicId, {
        ...values,
        priceCents: Math.round(Number(values.priceCents) * 100),
        robotsSupported: values.robotsSupported
          .split(",")
          .map((s: string) => s.trim())
          .filter(Boolean),
        tags: mergedTags,
        skills: Array.isArray(values.skillIds) ? values.skillIds : [],
      });

      // Now publish
      return await publishListing(publicId);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/seller/listings/${publicId}`] });
      queryClient.invalidateQueries({ queryKey: ["/api/seller/listings"] });
      queryClient.invalidateQueries({ queryKey: ["/api/marketplace/listings"] });
      setPublishDialogOpen(false);
      toast({
        title: "Published!",
        description: "Your listing is now live on the marketplace.",
      });
      // Redirect to the listings page
      setLocation("/seller/listings");
    },
    onError: (error: Error) => {
      console.error("Publish failed:", error);
      setPublishDialogOpen(false);
      toast({
        title: "Publish failed",
        description: error.message || "Please check your listing details and try again.",
        variant: "destructive",
      });
    },
  });

  if (isLoading) {
    return (
      <SellerPortalLayout title="Loading…">
        <div className="text-muted-foreground">Fetching listing details…</div>
      </SellerPortalLayout>
    );
  }

  if (!listing) {
    return (
      <SellerPortalLayout title="Not found">
        <div className="text-muted-foreground">Listing not found.</div>
      </SellerPortalLayout>
    );
  }

  return (
    <SellerPortalLayout title={`Edit listing: ${listing.publicId}`}>
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Listing status</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Badge variant={listing.status === "published" ? "secondary" : "outline"}>
                {listing.status}
              </Badge>
              <Badge variant="outline">QC: {listing.qcTier}</Badge>
              <Badge variant="outline">Version: {listing.datasetVersion}</Badge>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                onClick={form.handleSubmit((v) => saveMutation.mutate(v))}
                disabled={saveMutation.isPending}
              >
                {saveMutation.isPending ? "Saving…" : "Save draft"}
              </Button>
              {listing.status !== "published" ? (
                <Button onClick={() => setPublishDialogOpen(true)} disabled={publishMutation.isPending}>
                  {publishMutation.isPending ? "Publishing…" : "Publish"}
                </Button>
              ) : null}
            </div>
          </CardContent>
        </Card>

        <Form {...form}>
          <form className="space-y-6">
            <Tabs defaultValue="details">
              <TabsList>
                <TabsTrigger value="details">Details</TabsTrigger>
                <TabsTrigger value="pricing">Pricing</TabsTrigger>
                <TabsTrigger value="compat">Compatibility</TabsTrigger>
              </TabsList>

              <TabsContent value="details" className="space-y-4">
                <Card>
                  <CardHeader>
                    <CardTitle>Basic info</CardTitle>
                  </CardHeader>
                  <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <FormField
                      control={form.control}
                      name="title"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Title</FormLabel>
                          <FormControl>
                            <Input {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="subtitle"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Subtitle</FormLabel>
                          <FormControl>
                            <Input {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <div className="md:col-span-2">
                      <FormField
                        control={form.control}
                        name="description"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Description</FormLabel>
                            <FormControl>
                              <Textarea {...field} className="min-h-[120px]" />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>

                    <FormField
                      control={form.control}
                      name="captureView"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Capture view</FormLabel>
                          <FormControl>
                            <select
                              className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                              value={field.value}
                              onChange={(e) => field.onChange(e.target.value)}
                            >
                              {CAPTURE_VIEWS.map((v) => (
                                <option key={v} value={v}>
                                  {v}
                                </option>
                              ))}
                            </select>
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="scene"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Scene</FormLabel>
                          <FormControl>
                            <select
                              className="h-10 w-full rounded-md border bg-background px-3 text-sm"
                              value={field.value}
                              onChange={(e) => field.onChange(e.target.value)}
                            >
                              {SCENES.map((s) => (
                                <option key={s} value={s}>
                                  {s.replace(/_/g, " ")}
                                </option>
                              ))}
                            </select>
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <div className="md:col-span-2 space-y-2">
                      <div className="text-sm font-medium">Skill tags</div>
                      <FormField
                        control={form.control}
                        name="skillIds"
                        render={({ field }) => (
                          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                            {SKILL_TAGS.map((t) => {
                              const checked = Array.isArray(field.value) && field.value.includes(t.id);
                              return (
                                <label key={t.id} className="flex items-center gap-2 rounded border p-2">
                                  <Checkbox
                                    checked={checked}
                                    onCheckedChange={(v) => {
                                      const next = new Set(Array.isArray(field.value) ? field.value : []);
                                      if (v === true) next.add(t.id);
                                      else next.delete(t.id);
                                      field.onChange(Array.from(next));
                                    }}
                                  />
                                  <span className="text-sm">{t.label}</span>
                                  <span className="ml-auto text-xs text-muted-foreground">{t.group}</span>
                                </label>
                              );
                            })}
                          </div>
                        )}
                      />
                      <div className="text-xs text-muted-foreground">
                        At publish time you must select at least one skill tag.
                      </div>
                    </div>

                    <FormField
                      control={form.control}
                      name="tags"
                      render={({ field }) => (
                        <FormItem className="md:col-span-2">
                          <FormLabel>Additional tags (optional, comma separated)</FormLabel>
                          <FormControl>
                            <Input {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    <div className="md:col-span-2 space-y-2">
                      <div className="text-sm font-medium">Listing thumbnail</div>
                      <FormField
                        control={form.control}
                        name="thumbnailKey"
                        render={({ field }) => (
                          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
                            {THUMBNAIL_OPTIONS.map((key) => {
                              const src = getListingThumbnailSrc(key);
                              const selected = field.value === key;
                              return (
                                <button
                                  key={key}
                                  type="button"
                                  className={`relative overflow-hidden rounded-lg border-2 transition-all ${
                                    selected
                                      ? "border-primary ring-2 ring-primary/50"
                                      : "border-border hover:border-primary/50"
                                  }`}
                                  onClick={() => field.onChange(key)}
                                >
                                  {src ? (
                                    <img
                                      src={src}
                                      alt={key.replace(/_/g, " ")}
                                      className="aspect-video w-full object-cover"
                                    />
                                  ) : (
                                    <div className="flex aspect-video items-center justify-center bg-muted text-xs text-muted-foreground">
                                      {key}
                                    </div>
                                  )}
                                  {selected && (
                                    <div className="absolute inset-0 flex items-center justify-center bg-primary/20">
                                      <span className="rounded bg-primary px-2 py-0.5 text-xs text-primary-foreground">
                                        Selected
                                      </span>
                                    </div>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      />
                      <div className="text-xs text-muted-foreground">
                        Choose a thumbnail image for your marketplace listing.
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="pricing" className="space-y-4">
                <Card>
                  <CardHeader>
                    <CardTitle>Pricing & policy</CardTitle>
                  </CardHeader>
                  <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-3">
                    <FormField
                      control={form.control}
                      name="priceCents"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Price (USD)</FormLabel>
                          <FormControl>
                            <Input type="number" step="0.01" {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <div className="flex items-center space-x-2 pt-8">
                      <FormField
                        control={form.control}
                        name="includeOriginalVideo"
                        render={({ field }) => (
                          <FormItem className="flex items-center space-x-2 space-y-0">
                            <FormControl>
                              <Switch checked={field.value} onCheckedChange={field.onChange} />
                            </FormControl>
                            <FormLabel>Include original video in bundle</FormLabel>
                          </FormItem>
                        )}
                      />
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
                    <FormField
                      control={form.control}
                      name="robotsSupported"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>
                            Supported robots (comma separated). Phase I requires including <code>{PRIMARY_ROBOT_ID}</code>
                            .
                          </FormLabel>
                          <FormControl>
                            <Input {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>
          </form>
        </Form>

        <div className="flex justify-between">
          <Link href="/seller/listings">
            <Button variant="outline">Back</Button>
          </Link>
          <Link href={`/marketplace/listing/${listing.publicId}`}>
            <Button variant="outline">Open buyer preview</Button>
          </Link>
        </div>

        <AlertDialog open={publishDialogOpen} onOpenChange={setPublishDialogOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Publish this listing?</AlertDialogTitle>
              <AlertDialogDescription>
                This will make your listing <strong>"{listing.title}"</strong> visible on the public marketplace.
                Buyers will be able to view and purchase it at <strong>${(listing.priceCents / 100).toFixed(2)}</strong>.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={publishMutation.isPending}>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => publishMutation.mutate()}
                disabled={publishMutation.isPending}
              >
                {publishMutation.isPending ? "Publishing…" : "Yes, publish"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </SellerPortalLayout>
  );
}
