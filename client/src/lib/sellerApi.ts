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

export type SellerCapture = {
  id: number;
  publicId: string;
  sellerUserId: string;
  title: string;
  description: string | null;
  createdAt: string;
  updatedAt: string;
};

export type SellerCaptureVideo = {
  id: number;
  captureId: number;
  videoId: number;
  viewTag: string;
  orderIndex: number;
  createdAt: string;
};

export type SellerCaptureModality = {
  id: number;
  captureId: number;
  kind: string;
  originalName: string;
  bytes: number | null;
  contentType: string | null;
  blobKey: string | null;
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

export async function createListingFromCapture(input: {
  capturePublicId: string;
  title?: string;
  priceCents?: number;
  description?: string;
  robotsSupported?: string[];
  tags?: string[];
  skills?: string[];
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

// PR0029: Capture model

export async function createCapture(input: { title: string; description?: string }) {
  const res = await apiRequest("POST", "/api/seller/captures", input);
  return (await res.json()) as { capture: SellerCapture };
}

export async function listCaptures() {
  const res = await apiRequest("GET", "/api/seller/captures");
  return (await res.json()) as { captures: SellerCapture[] };
}

export async function getCapture(publicId: string) {
  const res = await apiRequest("GET", `/api/seller/captures/${publicId}`);
  return (await res.json()) as {
    capture: SellerCapture;
    videos: SellerCaptureVideo[];
    modalities: SellerCaptureModality[];
  };
}

export async function attachVideoToCapture(input: {
  capturePublicId: string;
  videoId: number;
  viewTag: string;
  orderIndex?: number;
}) {
  const res = await apiRequest("POST", `/api/seller/captures/${input.capturePublicId}/videos`, {
    videoId: input.videoId,
    viewTag: input.viewTag,
    orderIndex: input.orderIndex,
  });
  return (await res.json()) as { captureVideo: SellerCaptureVideo };
}

export async function presignCaptureModalityUpload(input: {
  capturePublicId: string;
  kind: string;
  originalName: string;
  contentType?: string;
}) {
  const res = await apiRequest("POST", `/api/seller/captures/${input.capturePublicId}/modalities/presign`, {
    kind: input.kind,
    originalName: input.originalName,
    contentType: input.contentType,
  });
  return (await res.json()) as { modalityId: number; key: string; putUrl: string; expiresAt: string };
}

export async function completeCaptureModalityUpload(input: { capturePublicId: string; modalityId: number }) {
  const res = await apiRequest(
    "POST",
    `/api/seller/captures/${input.capturePublicId}/modalities/${input.modalityId}/complete`,
  );
  return (await res.json()) as { modality: SellerCaptureModality };
}

export async function generateRawBundleForCapture(input: { capturePublicId: string; version?: string }) {
  const res = await apiRequest("POST", `/api/seller/captures/${input.capturePublicId}/bundles`, {
    version: input.version ?? "v0.1.0",
  });
  return (await res.json()) as { bundle: any; reused: boolean };
}

export async function importVideoFromPresignedGet(input: {
  url: string;
  originalName?: string;
  contentType?: string;
}) {
  const res = await apiRequest("POST", "/api/seller/uploads/import/presigned-get", input);
  return (await res.json()) as { video: any };
}

export async function importVideosFromPresignedGet(input: {
  urls: string[];
  originalName?: string;
  contentType?: string;
}) {
  const res = await apiRequest("POST", "/api/seller/uploads/import/presigned-get", input);
  return (await res.json()) as { results: Array<{ ok: boolean; video?: any; url?: string; message?: string }> };
}
