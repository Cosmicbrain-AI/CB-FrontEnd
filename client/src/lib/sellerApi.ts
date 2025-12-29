import { apiRequest } from "./queryClient";

export type SellerRun = {
  id: number;
  runId: string;
  ownerUserId: string;
  sourceVideoId: number;
  status: string;
  qcTier: string;
  createdAt: string;
  updatedAt: string;
};

export type SellerListing = {
  id: number;
  publicId: string;
  sellerUserId: string;
  bundleId: number;
  kind: "dataset" | "model";
  status: "draft" | "published" | "unlisted";
  title: string;
  subtitle: string;
  description: string;
  priceCents: number;
  currency: "USD";
  qcTier: "Unverified" | "Validated";
  includeOriginalVideo: boolean;
  robotsSupported: string[];
  tags: string[];
  skills: string[];
  thumbnailKey: string;
  datasetVersion: string;
  createdAt: string;
  updatedAt: string;
};

export type SellerOrder = {
  id: number;
  orderId: string;
  listingId: number;
  buyerUserId: string;
  amountCents: number;
  currency: "USD";
  status: "created" | "paid" | "refunded" | "disputed";
  createdAt: string;
  updatedAt: string;
};

export async function createListingFromRun(input: {
  runId: string;
  title?: string;
  priceCents?: number;
}) {
  const res = await apiRequest("POST", "/api/seller/listings", input);
  return (await res.json()) as { listing: SellerListing };
}

export async function updateListing(publicId: string, patch: Partial<SellerListing>) {
  const res = await apiRequest("PATCH", `/api/seller/listings/${publicId}`, patch);
  return (await res.json()) as { listing: SellerListing | null };
}

export async function publishListing(publicId: string) {
  const res = await apiRequest("POST", `/api/seller/listings/${publicId}/publish`);
  return (await res.json()) as { listing: SellerListing | null };
}

