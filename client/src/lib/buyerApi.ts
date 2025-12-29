import { apiRequest } from "./queryClient";
import type { SellerListing } from "./sellerApi";

export type BuyerOrder = {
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

export type BuyerEntitlement = {
  id: number;
  entitlementId: string;
  orderId: number;
  buyerUserId: string;
  listingId: number;
  bundleId: number;
  createdAt: string;
};

export async function startCheckout(listingPublicId: string) {
  const res = await apiRequest("POST", `/api/checkout/${listingPublicId}`);
  return (await res.json()) as { order: BuyerOrder };
}

export async function payOrder(orderId: string) {
  const res = await apiRequest("POST", `/api/checkout/${orderId}/pay`);
  return (await res.json()) as { order: BuyerOrder; entitlement: BuyerEntitlement };
}

export async function getSignedDownload(entitlementId: string) {
  const res = await apiRequest("POST", `/api/entitlements/${entitlementId}/signed-download`);
  return (await res.json()) as { url: string };
}

export type MyPurchasesResponse = {
  entitlements: {
    entitlement: BuyerEntitlement;
    listing: SellerListing | null;
  }[];
};

