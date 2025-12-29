import { Link, useLocation, useRoute } from "wouter";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { useEffect } from "react";

import { SellerPortalLayout } from "@/components/seller-portal-layout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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

export default function SellerListingEditorPage() {
  const [matchEdit, editParams] = useRoute("/seller/listings/:id/edit");
  const publicId = matchEdit ? editParams.id : null;
  const [, setLocation] = useLocation();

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
      tags: "",
      skills: "",
    },
  });

  useEffect(() => {
    if (listing) {
      form.reset({
        title: listing.title,
        subtitle: listing.subtitle,
        description: listing.description,
        priceCents: listing.priceCents / 100, // Display as dollars
        includeOriginalVideo: listing.includeOriginalVideo,
        robotsSupported: listing.robotsSupported.join(", "),
        tags: listing.tags.join(", "),
        skills: listing.skills.join(", "),
      });
    }
  }, [listing, form]);

  const saveMutation = useMutation({
    mutationFn: async (values: any) => {
      if (!publicId) return;
      return await updateListing(publicId, {
        ...values,
        priceCents: Math.round(Number(values.priceCents) * 100),
        robotsSupported: values.robotsSupported.split(",").map((s: string) => s.trim()).filter(Boolean),
        tags: values.tags.split(",").map((s: string) => s.trim()).filter(Boolean),
        skills: values.skills.split(",").map((s: string) => s.trim()).filter(Boolean),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/seller/listings/${publicId}`] });
    },
  });

  const publishMutation = useMutation({
    mutationFn: async () => {
      if (!publicId) return;
      return await publishListing(publicId);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/seller/listings/${publicId}`] });
      setLocation("/seller/listings");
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
                <Button onClick={() => publishMutation.mutate()} disabled={publishMutation.isPending}>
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
                      name="skills"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Skills (comma separated)</FormLabel>
                          <FormControl>
                            <Input {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="tags"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Tags (comma separated)</FormLabel>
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
                          <FormLabel>Supported robots (comma separated)</FormLabel>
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
      </div>
    </SellerPortalLayout>
  );
}
