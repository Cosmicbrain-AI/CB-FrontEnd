import { 
  users,
  sellerApplications,
  videos,
  captures,
  captureVideos,
  captureModalities,
  processingJobs, 
  processingRuns,
  bundles,
  listings,
  orders,
  entitlements,
  syntheticVariations, 
  vlaOutputs,
  type Video, 
  type InsertVideo,
  type Capture,
  type InsertCapture,
  type CaptureVideo,
  type InsertCaptureVideo,
  type CaptureModality,
  type InsertCaptureModality,
  type UpdateCaptureModality,
  type ProcessingJob,
  type InsertProcessingJob,
  type ProcessingRun,
  type InsertProcessingRun,
  type Bundle,
  type InsertBundle,
  type Listing,
  type InsertListing,
  type Order,
  type InsertOrder,
  type Entitlement,
  type InsertEntitlement,
  type SyntheticVariation,
  type InsertSyntheticVariation,
  type VlaOutput,
  type InsertVlaOutput
} from "@shared/schema";
import type { InsertSellerApplication, InsertUser, SellerApplication, User } from "@shared/schema";
import { getDb } from "./db";
import { and, asc, desc, eq, inArray, isNotNull, or } from "drizzle-orm";

type StorageBackend = "memory" | "db";

function getStorageBackend(): StorageBackend {
  const raw = process.env.STORAGE_BACKEND;
  if (!raw) return "db";
  if (raw === "memory" || raw === "db") return raw;
  throw new Error(`Invalid STORAGE_BACKEND: ${raw}`);
}

export interface IStorage {
  // User operations
  upsertUserBySuperTokensId(user: InsertUser): Promise<User>;
  getUserBySuperTokensId(supertokensUserId: string): Promise<User | undefined>;
  updateUserAuthorizationBySuperTokensId(input: {
    supertokensUserId: string;
    role?: "buyer" | "seller" | "admin";
    sellerStatus?: "unapproved" | "approved" | "suspended";
    minPublishQcTier?: "Unverified" | "Validated";
  }): Promise<User>;

  // Seller application operations
  createSellerApplication(application: InsertSellerApplication): Promise<SellerApplication>;
  getSellerApplicationByUserId(userId: string): Promise<SellerApplication | undefined>;
  getSellerApplicationById(id: number): Promise<SellerApplication | undefined>;
  listSellerApplications(): Promise<SellerApplication[]>;
  updateSellerApplicationStatusById(input: {
    id: number;
    status: "pending" | "approved" | "rejected";
  }): Promise<SellerApplication | undefined>;

  // Video operations
  createVideo(video: InsertVideo): Promise<Video>;
  updateVideoById(id: number, updates: Partial<Video>): Promise<Video | undefined>;
  getVideo(id: number): Promise<Video | undefined>;
  getAllVideos(): Promise<Video[]>;
  deleteVideo(id: number): Promise<void>;
  listVideosByOwner(ownerUserId: string): Promise<Video[]>;

  // Capture operations (PR0029)
  createCapture(capture: InsertCapture): Promise<Capture>;
  getCaptureById(id: number): Promise<Capture | undefined>;
  getCaptureByPublicId(publicId: string): Promise<Capture | undefined>;
  listCapturesBySeller(sellerUserId: string): Promise<Capture[]>;
  updateCaptureById(id: number, updates: Partial<Capture>): Promise<Capture | undefined>;
  deleteCaptureById(id: number): Promise<void>;

  addVideoToCapture(input: InsertCaptureVideo): Promise<CaptureVideo>;
  getCaptureVideoById(id: number): Promise<CaptureVideo | undefined>;
  updateCaptureVideoById(id: number, updates: Partial<CaptureVideo>): Promise<CaptureVideo | undefined>;
  removeVideoFromCapture(input: { captureId: number; videoId: number }): Promise<void>;
  listCaptureVideos(captureId: number): Promise<CaptureVideo[]>;

  createCaptureModality(input: InsertCaptureModality): Promise<CaptureModality>;
  updateCaptureModalityById(id: number, updates: UpdateCaptureModality): Promise<CaptureModality | undefined>;
  getCaptureModalityById(id: number): Promise<CaptureModality | undefined>;
  listCaptureModalities(captureId: number): Promise<CaptureModality[]>;

  // Marketplace core entities
  createProcessingRun(run: InsertProcessingRun): Promise<ProcessingRun>;
  getProcessingRun(id: number): Promise<ProcessingRun | undefined>;
  getProcessingRunByRunId(runId: string): Promise<ProcessingRun | undefined>;
  listProcessingRunsByOwner(ownerUserId: string): Promise<ProcessingRun[]>;

  createBundle(bundle: InsertBundle): Promise<Bundle>;
  getBundle(id: number): Promise<Bundle | undefined>;
  getBundleByRunId(runDbId: number): Promise<Bundle | undefined>;
  getBundleByCaptureId(captureDbId: number): Promise<Bundle | undefined>;
  updateBundleById(id: number, updates: Partial<Bundle>): Promise<Bundle | undefined>;
  deleteBundleById(id: number): Promise<void>;

  /**
   * Seller Asset Library helper: list bundle records owned by a seller.
   *
   * Bundles do not directly store ownerUserId; ownership is derived via:
   * - run_processed: processing_runs.ownerUserId
   * - capture_raw: captures.sellerUserId
   */
  listBundlesBySellerUserId(sellerUserId: string): Promise<
    Array<
      Bundle & {
        runRunId: string | null;
        capturePublicId: string | null;
        captureTitle: string | null;
      }
    >
  >;

  createListing(listing: InsertListing): Promise<Listing>;
  updateListingById(id: number, updates: Partial<Listing>): Promise<Listing | undefined>;
  getListingByPublicId(publicId: string): Promise<Listing | undefined>;
  getListingById(id: number): Promise<Listing | undefined>;
  listListingsBySeller(sellerUserId: string): Promise<Listing[]>;
  listPublishedListings(): Promise<Listing[]>;
  deleteListingById(id: number): Promise<void>;

  createOrder(order: InsertOrder): Promise<Order>;
  updateOrderById(id: number, updates: Partial<Order>): Promise<Order | undefined>;
  getOrderByOrderId(orderId: string): Promise<Order | undefined>;
  listOrdersBySeller(sellerUserId: string): Promise<Order[]>;
  listOrdersByBuyer(buyerUserId: string): Promise<Order[]>;

  createEntitlement(entitlement: InsertEntitlement): Promise<Entitlement>;
  listEntitlementsByBuyer(buyerUserId: string): Promise<Entitlement[]>;
  getEntitlementByEntitlementId(entitlementId: string): Promise<Entitlement | undefined>;

  // Processing job operations
  createProcessingJob(job: InsertProcessingJob): Promise<ProcessingJob>;
  getProcessingJob(id: number): Promise<ProcessingJob | undefined>;
  getAllProcessingJobs(): Promise<ProcessingJob[]>;
  updateProcessingJob(id: number, updates: Partial<ProcessingJob>): Promise<ProcessingJob | undefined>;
  getJobsByVideoId(videoId: number): Promise<ProcessingJob[]>;
  listJobsByOwner(ownerUserId: string): Promise<ProcessingJob[]>;

  // Synthetic variation operations
  createSyntheticVariation(variation: InsertSyntheticVariation): Promise<SyntheticVariation>;
  getVariationsByJobId(jobId: number): Promise<SyntheticVariation[]>;

  // VLA output operations
  createVlaOutput(output: InsertVlaOutput): Promise<VlaOutput>;
  getVlaOutputsByJobId(jobId: number): Promise<VlaOutput[]>;
}

export class MemStorage implements IStorage {
  private users: Map<string, User>;
  private videos: Map<number, Video>;
  private captures: Map<number, Capture>;
  private captureVideos: Map<number, CaptureVideo>;
  private captureModalities: Map<number, CaptureModality>;
  private processingJobs: Map<number, ProcessingJob>;
  private sellerApplications: Map<string, SellerApplication>;
  private syntheticVariations: Map<number, SyntheticVariation>;
  private vlaOutputs: Map<number, VlaOutput>;
  private processingRuns: Map<number, ProcessingRun>;
  private bundles: Map<number, Bundle>;
  private listings: Map<number, Listing>;
  private orders: Map<number, Order>;
  private entitlements: Map<number, Entitlement>;
  private currentVideoId: number;
  private currentCaptureId: number;
  private currentCaptureVideoId: number;
  private currentCaptureModalityId: number;
  private currentJobId: number;
  private currentVariationId: number;
  private currentVlaOutputId: number;
  private currentRunDbId: number;
  private currentBundleId: number;
  private currentListingId: number;
  private currentOrderId: number;
  private currentEntitlementId: number;

  constructor() {
    this.users = new Map();
    this.sellerApplications = new Map();
    this.videos = new Map();
    this.captures = new Map();
    this.captureVideos = new Map();
    this.captureModalities = new Map();
    this.processingJobs = new Map();
    this.syntheticVariations = new Map();
    this.vlaOutputs = new Map();
    this.processingRuns = new Map();
    this.bundles = new Map();
    this.listings = new Map();
    this.orders = new Map();
    this.entitlements = new Map();
    this.currentVideoId = 1;
    this.currentCaptureId = 1;
    this.currentCaptureVideoId = 1;
    this.currentCaptureModalityId = 1;
    this.currentJobId = 1;
    this.currentVariationId = 1;
    this.currentVlaOutputId = 1;
    this.currentRunDbId = 1;
    this.currentBundleId = 1;
    this.currentListingId = 1;
    this.currentOrderId = 1;
    this.currentEntitlementId = 1;
  }

  async createSellerApplication(application: InsertSellerApplication): Promise<SellerApplication> {
    const now = new Date();
    const existing = this.sellerApplications.get(application.userId);
    if (existing) {
      // Only one active application per user; keep id stable.
      const updated: SellerApplication = {
        ...existing,
        companyName: application.companyName ?? existing.companyName,
        website: application.website ?? existing.website,
        notes: application.notes ?? existing.notes,
        updatedAt: now,
      };
      this.sellerApplications.set(application.userId, updated);
      return updated;
    }

    const id = this.sellerApplications.size + 1;
    const created: SellerApplication = {
      id,
      userId: application.userId,
      status: "pending",
      companyName: application.companyName ?? null,
      website: application.website ?? null,
      notes: application.notes ?? null,
      createdAt: now,
      updatedAt: now,
    };
    this.sellerApplications.set(application.userId, created);
    return created;
  }

  async getSellerApplicationByUserId(userId: string): Promise<SellerApplication | undefined> {
    return this.sellerApplications.get(userId);
  }

  async getSellerApplicationById(id: number): Promise<SellerApplication | undefined> {
    for (const application of Array.from(this.sellerApplications.values())) {
      if (application.id === id) return application;
    }
    return undefined;
  }

  async listSellerApplications(): Promise<SellerApplication[]> {
    return Array.from(this.sellerApplications.values()).sort(
      (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
    );
  }

  async updateSellerApplicationStatusById(input: {
    id: number;
    status: "pending" | "approved" | "rejected";
  }): Promise<SellerApplication | undefined> {
    const existing = await this.getSellerApplicationById(input.id);
    if (!existing) return undefined;

    const updated: SellerApplication = {
      ...existing,
      status: input.status,
      updatedAt: new Date(),
    };
    this.sellerApplications.set(existing.userId, updated);
    return updated;
  }

  async upsertUserBySuperTokensId(insertUser: InsertUser): Promise<User> {
    const now = new Date();
    const existing = this.users.get(insertUser.supertokensUserId);
    if (existing) {
      const updated: User = {
        ...existing,
        email: insertUser.email ?? existing.email,
        minPublishQcTier: (insertUser as any).minPublishQcTier ?? (existing as any).minPublishQcTier ?? "Unverified",
        updatedAt: now,
      };
      this.users.set(insertUser.supertokensUserId, updated);
      return updated;
    }

    // For MemStorage, we fabricate a numeric id.
    const id = this.users.size + 1;
    const created: User = {
      id,
      supertokensUserId: insertUser.supertokensUserId,
      email: insertUser.email ?? null,
      role: insertUser.role ?? "buyer",
      sellerStatus: insertUser.sellerStatus ?? "unapproved",
      minPublishQcTier: (insertUser as any).minPublishQcTier ?? "Unverified",
      createdAt: now,
      updatedAt: now,
    };
    this.users.set(insertUser.supertokensUserId, created);
    return created;
  }

  async getUserBySuperTokensId(supertokensUserId: string): Promise<User | undefined> {
    return this.users.get(supertokensUserId);
  }

  async updateUserAuthorizationBySuperTokensId(input: {
    supertokensUserId: string;
    role?: "buyer" | "seller" | "admin";
    sellerStatus?: "unapproved" | "approved" | "suspended";
    minPublishQcTier?: "Unverified" | "Validated";
  }): Promise<User> {
    const now = new Date();
    const existing = this.users.get(input.supertokensUserId);
    const base: User =
      existing ??
      ({
        id: this.users.size + 1,
        supertokensUserId: input.supertokensUserId,
        email: null,
        role: "buyer",
        sellerStatus: "unapproved",
        minPublishQcTier: "Unverified",
        createdAt: now,
        updatedAt: now,
      } satisfies User);

    const updated: User = {
      ...base,
      role: input.role ?? base.role,
      sellerStatus: input.sellerStatus ?? base.sellerStatus,
      minPublishQcTier: input.minPublishQcTier ?? (base as any).minPublishQcTier ?? "Unverified",
      updatedAt: now,
    };

    this.users.set(input.supertokensUserId, updated);
    return updated;
  }

  async createVideo(insertVideo: InsertVideo): Promise<Video> {
    const id = this.currentVideoId++;
    const video: Video = {
      ...insertVideo,
      id,
      ownerUserId: insertVideo.ownerUserId ?? null,
      blobKey: (insertVideo as any).blobKey ?? null,
      uploadedAt: new Date(),
    };
    this.videos.set(id, video);
    return video;
  }

  async createCapture(insertCapture: InsertCapture): Promise<Capture> {
    const id = this.currentCaptureId++;
    const now = new Date();
    const row: Capture = {
      id,
      publicId: insertCapture.publicId,
      sellerUserId: insertCapture.sellerUserId,
      title: insertCapture.title,
      description: (insertCapture as any).description ?? null,
      createdAt: now,
      updatedAt: now,
    };
    this.captures.set(id, row);
    return row;
  }

  async getCaptureById(id: number): Promise<Capture | undefined> {
    return this.captures.get(id);
  }

  async getCaptureByPublicId(publicId: string): Promise<Capture | undefined> {
    return Array.from(this.captures.values()).find((c) => c.publicId === publicId);
  }

  async listCapturesBySeller(sellerUserId: string): Promise<Capture[]> {
    return Array.from(this.captures.values())
      .filter((c) => c.sellerUserId === sellerUserId)
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  }

  async updateCaptureById(id: number, updates: Partial<Capture>): Promise<Capture | undefined> {
    const existing = this.captures.get(id);
    if (!existing) return undefined;
    const updated: Capture = {
      ...existing,
      ...updates,
      description: (updates as any).description === undefined ? existing.description ?? null : (updates as any).description ?? null,
      updatedAt: new Date(),
    };
    this.captures.set(id, updated);
    return updated;
  }

  async addVideoToCapture(input: InsertCaptureVideo): Promise<CaptureVideo> {
    const id = this.currentCaptureVideoId++;
    const row: CaptureVideo = {
      id,
      captureId: input.captureId,
      videoId: input.videoId,
      viewTag: input.viewTag,
      orderIndex: input.orderIndex ?? 0,
      createdAt: new Date(),
    };
    this.captureVideos.set(id, row);
    return row;
  }

  async getCaptureVideoById(id: number): Promise<CaptureVideo | undefined> {
    return this.captureVideos.get(id);
  }

  async updateCaptureVideoById(id: number, updates: Partial<CaptureVideo>): Promise<CaptureVideo | undefined> {
    const existing = this.captureVideos.get(id);
    if (!existing) return undefined;
    const updated: CaptureVideo = {
      ...existing,
      ...updates,
      orderIndex:
        (updates as any).orderIndex === undefined ? (existing.orderIndex ?? 0) : ((updates as any).orderIndex ?? 0),
      viewTag: (updates as any).viewTag === undefined ? existing.viewTag : String((updates as any).viewTag),
    };
    this.captureVideos.set(id, updated);
    return updated;
  }

  async removeVideoFromCapture(input: { captureId: number; videoId: number }): Promise<void> {
    for (const [id, row] of Array.from(this.captureVideos.entries())) {
      if (row.captureId === input.captureId && row.videoId === input.videoId) {
        this.captureVideos.delete(id);
      }
    }
  }

  async listCaptureVideos(captureId: number): Promise<CaptureVideo[]> {
    return Array.from(this.captureVideos.values())
      .filter((cv) => cv.captureId === captureId)
      .sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0));
  }

  async createCaptureModality(input: InsertCaptureModality): Promise<CaptureModality> {
    const id = this.currentCaptureModalityId++;
    const now = new Date();
    const row: CaptureModality = {
      id,
      captureId: input.captureId,
      kind: input.kind,
      originalName: input.originalName,
      bytes: null,
      contentType: null,
      blobKey: null,
      createdAt: now,
      updatedAt: now,
    };
    this.captureModalities.set(id, row);
    return row;
  }

  async updateCaptureModalityById(id: number, updates: UpdateCaptureModality): Promise<CaptureModality | undefined> {
    const existing = this.captureModalities.get(id);
    if (!existing) return undefined;
    const updated: CaptureModality = {
      ...existing,
      ...updates,
      bytes: (updates as any).bytes === undefined ? existing.bytes : (updates as any).bytes ?? null,
      contentType:
        (updates as any).contentType === undefined ? existing.contentType : (updates as any).contentType ?? null,
      blobKey: (updates as any).blobKey === undefined ? existing.blobKey : (updates as any).blobKey ?? null,
      updatedAt: new Date(),
    };
    this.captureModalities.set(id, updated);
    return updated;
  }

  async getCaptureModalityById(id: number): Promise<CaptureModality | undefined> {
    return this.captureModalities.get(id);
  }

  async listCaptureModalities(captureId: number): Promise<CaptureModality[]> {
    return Array.from(this.captureModalities.values())
      .filter((m) => m.captureId === captureId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  async deleteCaptureById(id: number): Promise<void> {
    // Delete related capture videos
    for (const [cvId, cv] of Array.from(this.captureVideos.entries())) {
      if (cv.captureId === id) {
        this.captureVideos.delete(cvId);
      }
    }
    // Delete related capture modalities
    for (const [cmId, cm] of Array.from(this.captureModalities.entries())) {
      if (cm.captureId === id) {
        this.captureModalities.delete(cmId);
      }
    }
    // Delete the capture
    this.captures.delete(id);
  }

  async updateVideoById(id: number, updates: Partial<Video>): Promise<Video | undefined> {
    const existing = this.videos.get(id);
    if (!existing) return undefined;
    const updated: Video = {
      ...existing,
      ...updates,
      blobKey: (updates as any).blobKey === undefined ? (existing as any).blobKey ?? null : (updates as any).blobKey ?? null,
    };
    this.videos.set(id, updated);
    return updated;
  }

  async createProcessingRun(insertRun: InsertProcessingRun): Promise<ProcessingRun> {
    const id = this.currentRunDbId++;
    const now = new Date();
    const run: ProcessingRun = {
      id,
      runId: insertRun.runId,
      ownerUserId: insertRun.ownerUserId,
      sourceVideoId: insertRun.sourceVideoId,
      status: (insertRun.status ?? "completed") as any,
      qcTier: (insertRun.qcTier ?? "Unverified") as any,
      createdAt: now,
      updatedAt: now,
    };
    this.processingRuns.set(id, run);
    return run;
  }

  async getProcessingRun(id: number): Promise<ProcessingRun | undefined> {
    return this.processingRuns.get(id);
  }

  async getProcessingRunByRunId(runId: string): Promise<ProcessingRun | undefined> {
    return Array.from(this.processingRuns.values()).find((r) => r.runId === runId);
  }

  async listProcessingRunsByOwner(ownerUserId: string): Promise<ProcessingRun[]> {
    return Array.from(this.processingRuns.values())
      .filter((r) => r.ownerUserId === ownerUserId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  async createBundle(insertBundle: InsertBundle): Promise<Bundle> {
    const id = this.currentBundleId++;
    const now = new Date();
    const bundle: Bundle = {
      id,
      runId: (insertBundle as any).runId ?? null,
      captureId: (insertBundle as any).captureId ?? null,
      sourceType: (insertBundle as any).sourceType ?? "run_processed",
      version: insertBundle.version,
      manifest: insertBundle.manifest,
      blobKey: (insertBundle as any).blobKey ?? null,
      totalBytes: insertBundle.totalBytes ?? 0,
      createdAt: now,
    };
    this.bundles.set(id, bundle);
    return bundle;
  }

  async getBundle(id: number): Promise<Bundle | undefined> {
    return this.bundles.get(id);
  }

  async getBundleByRunId(runDbId: number): Promise<Bundle | undefined> {
    return Array.from(this.bundles.values()).find((b) => b.runId === runDbId);
  }

  async getBundleByCaptureId(captureDbId: number): Promise<Bundle | undefined> {
    return Array.from(this.bundles.values()).find((b) => b.captureId === captureDbId);
  }

  async updateBundleById(id: number, updates: Partial<Bundle>): Promise<Bundle | undefined> {
    const existing = this.bundles.get(id);
    if (!existing) return undefined;
    const updated: Bundle = { ...existing, ...updates };
    this.bundles.set(id, updated);
    return updated;
  }

  async deleteBundleById(id: number): Promise<void> {
    this.bundles.delete(id);
  }

  async listBundlesBySellerUserId(sellerUserId: string): Promise<
    Array<
      Bundle & {
        runRunId: string | null;
        capturePublicId: string | null;
        captureTitle: string | null;
      }
    >
  > {
    const rows = Array.from(this.bundles.values())
      .map((b) => {
        const run = b.runId ? this.processingRuns.get(b.runId) ?? null : null;
        const capture = b.captureId ? this.captures.get(b.captureId) ?? null : null;

        const ownedBySeller =
          (run && run.ownerUserId === sellerUserId) || (capture && capture.sellerUserId === sellerUserId);

        if (!ownedBySeller) return null;

        return {
          ...b,
          runRunId: run?.runId ?? null,
          capturePublicId: capture?.publicId ?? null,
          captureTitle: capture?.title ?? null,
        };
      })
      .filter(Boolean) as Array<
      Bundle & {
        runRunId: string | null;
        capturePublicId: string | null;
        captureTitle: string | null;
      }
    >;

    return rows.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  async createListing(insertListing: InsertListing): Promise<Listing> {
    const id = this.currentListingId++;
    const now = new Date();
    const listing: Listing = {
      id,
      publicId: insertListing.publicId,
      sellerUserId: insertListing.sellerUserId,
      bundleId: insertListing.bundleId,
      kind: (insertListing.kind ?? "dataset") as any,
      status: (insertListing.status ?? "draft") as any,
      title: insertListing.title,
      subtitle: insertListing.subtitle,
      description: insertListing.description,
      priceCents: insertListing.priceCents ?? 0,
      currency: (insertListing.currency ?? "USD") as any,
      qcTier: (insertListing.qcTier ?? "Unverified") as any,
      includeOriginalVideo: insertListing.includeOriginalVideo ?? true,
      robotsSupported: (insertListing.robotsSupported ?? []) as any,
      tags: (insertListing.tags ?? []) as any,
      skills: (insertListing.skills ?? []) as any,
      thumbnailKey: insertListing.thumbnailKey ?? "Robot_cutting_onions_chef_7f1761b6",
      datasetVersion: insertListing.datasetVersion ?? "v0.1.0",
      createdAt: now,
      updatedAt: now,
    };
    this.listings.set(id, listing);
    return listing;
  }

  async updateListingById(id: number, updates: Partial<Listing>): Promise<Listing | undefined> {
    const existing = this.listings.get(id);
    if (!existing) return undefined;
    const updated: Listing = { ...existing, ...updates, updatedAt: new Date() };
    this.listings.set(id, updated);
    return updated;
  }

  async getListingByPublicId(publicId: string): Promise<Listing | undefined> {
    return Array.from(this.listings.values()).find((l) => l.publicId === publicId);
  }

  async getListingById(id: number): Promise<Listing | undefined> {
    return this.listings.get(id);
  }

  async listListingsBySeller(sellerUserId: string): Promise<Listing[]> {
    return Array.from(this.listings.values())
      .filter((l) => l.sellerUserId === sellerUserId)
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  }

  async listPublishedListings(): Promise<Listing[]> {
    return Array.from(this.listings.values())
      .filter((l) => l.status === "published")
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  }

  async deleteListingById(id: number): Promise<void> {
    this.listings.delete(id);
  }

  async createOrder(insertOrder: InsertOrder): Promise<Order> {
    const id = this.currentOrderId++;
    const now = new Date();
    const order: Order = {
      id,
      orderId: insertOrder.orderId,
      listingId: insertOrder.listingId,
      buyerUserId: insertOrder.buyerUserId,
      amountCents: insertOrder.amountCents,
      currency: (insertOrder.currency ?? "USD") as any,
      status: (insertOrder.status ?? "created") as any,
      createdAt: now,
      updatedAt: now,
    };
    this.orders.set(id, order);
    return order;
  }

  async updateOrderById(id: number, updates: Partial<Order>): Promise<Order | undefined> {
    const existing = this.orders.get(id);
    if (!existing) return undefined;
    const updated: Order = { ...existing, ...updates, updatedAt: new Date() };
    this.orders.set(id, updated);
    return updated;
  }

  async getOrderByOrderId(orderId: string): Promise<Order | undefined> {
    return Array.from(this.orders.values()).find((o) => o.orderId === orderId);
  }

  async listOrdersBySeller(sellerUserId: string): Promise<Order[]> {
    const sellerListings = new Set(
      Array.from(this.listings.values())
        .filter((l) => l.sellerUserId === sellerUserId)
        .map((l) => l.id),
    );
    return Array.from(this.orders.values())
      .filter((o) => sellerListings.has(o.listingId))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  async listOrdersByBuyer(buyerUserId: string): Promise<Order[]> {
    return Array.from(this.orders.values())
      .filter((o) => o.buyerUserId === buyerUserId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  async createEntitlement(insertEnt: InsertEntitlement): Promise<Entitlement> {
    const id = this.currentEntitlementId++;
    const now = new Date();
    const ent: Entitlement = {
      id,
      entitlementId: insertEnt.entitlementId,
      orderId: insertEnt.orderId,
      buyerUserId: insertEnt.buyerUserId,
      listingId: insertEnt.listingId,
      bundleId: insertEnt.bundleId,
      createdAt: now,
    };
    this.entitlements.set(id, ent);
    return ent;
  }

  async listEntitlementsByBuyer(buyerUserId: string): Promise<Entitlement[]> {
    return Array.from(this.entitlements.values())
      .filter((e) => e.buyerUserId === buyerUserId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  async getEntitlementByEntitlementId(entitlementId: string): Promise<Entitlement | undefined> {
    return Array.from(this.entitlements.values()).find((e) => e.entitlementId === entitlementId);
  }

  async getVideo(id: number): Promise<Video | undefined> {
    return this.videos.get(id);
  }

  async getAllVideos(): Promise<Video[]> {
    return Array.from(this.videos.values());
  }

  async listVideosByOwner(ownerUserId: string): Promise<Video[]> {
    return Array.from(this.videos.values())
      .filter((v) => v.ownerUserId === ownerUserId)
      .sort((a, b) => b.uploadedAt.getTime() - a.uploadedAt.getTime());
  }

  async deleteVideo(id: number): Promise<void> {
    this.videos.delete(id);
  }

  async createProcessingJob(insertJob: InsertProcessingJob): Promise<ProcessingJob> {
    const id = this.currentJobId++;
    const now = new Date();
    // Drizzle types for nullable columns are `T | null` (not `undefined`).
    // Zod insert schemas may leave optional fields undefined.
    // Normalize here to satisfy strict TS.
    const normalizedProgress = insertJob.progress ?? null;
    const normalizedStatus = insertJob.status ?? "pending";
    const normalizedParameters = insertJob.parameters ?? null;
    const normalizedResult = insertJob.result ?? null;
    const job: ProcessingJob = { 
      ...insertJob,
      id, 
      ownerUserId: insertJob.ownerUserId ?? null,
      progress: normalizedProgress,
      status: normalizedStatus,
      parameters: normalizedParameters,
      result: normalizedResult,
      createdAt: now,
      updatedAt: now
    };
    this.processingJobs.set(id, job);
    return job;
  }

  async getProcessingJob(id: number): Promise<ProcessingJob | undefined> {
    return this.processingJobs.get(id);
  }

  async getAllProcessingJobs(): Promise<ProcessingJob[]> {
    return Array.from(this.processingJobs.values());
  }

  async listJobsByOwner(ownerUserId: string): Promise<ProcessingJob[]> {
    return Array.from(this.processingJobs.values())
      .filter((j) => j.ownerUserId === ownerUserId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  async updateProcessingJob(id: number, updates: Partial<ProcessingJob>): Promise<ProcessingJob | undefined> {
    const job = this.processingJobs.get(id);
    if (!job) return undefined;
    
    const updatedJob = { 
      ...job, 
      ...updates, 
      updatedAt: new Date() 
    };
    this.processingJobs.set(id, updatedJob);
    return updatedJob;
  }

  async getJobsByVideoId(videoId: number): Promise<ProcessingJob[]> {
    return Array.from(this.processingJobs.values()).filter(job => job.videoId === videoId);
  }

  async createSyntheticVariation(insertVariation: InsertSyntheticVariation): Promise<SyntheticVariation> {
    const id = this.currentVariationId++;
    const normalizedDescription = insertVariation.description ?? null;
    const variation: SyntheticVariation = { 
      ...insertVariation, 
      id, 
      description: normalizedDescription,
      createdAt: new Date() 
    };
    this.syntheticVariations.set(id, variation);
    return variation;
  }

  async getVariationsByJobId(jobId: number): Promise<SyntheticVariation[]> {
    return Array.from(this.syntheticVariations.values()).filter(variation => variation.jobId === jobId);
  }

  async createVlaOutput(insertOutput: InsertVlaOutput): Promise<VlaOutput> {
    const id = this.currentVlaOutputId++;
    const normalizedEpisodes = insertOutput.episodes ?? null;
    const normalizedActions = insertOutput.actions ?? null;
    const normalizedDuration = insertOutput.duration ?? null;
    const output: VlaOutput = { 
      ...insertOutput, 
      id, 
      episodes: normalizedEpisodes,
      actions: normalizedActions,
      duration: normalizedDuration,
      createdAt: new Date() 
    };
    this.vlaOutputs.set(id, output);
    return output;
  }

  async getVlaOutputsByJobId(jobId: number): Promise<VlaOutput[]> {
    return Array.from(this.vlaOutputs.values()).filter(output => output.jobId === jobId);
  }
}

export class DbStorage implements IStorage {
  async upsertUserBySuperTokensId(insertUser: InsertUser): Promise<User> {
    const db = getDb();

    const [user] = await db
      .insert(users)
      .values({
        ...insertUser,
        email: insertUser.email ?? null,
        role: insertUser.role ?? "buyer",
        sellerStatus: insertUser.sellerStatus ?? "unapproved",
        minPublishQcTier: (insertUser as any).minPublishQcTier ?? "Unverified",
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: users.supertokensUserId,
        set: {
          email: insertUser.email ?? null,
          // DEV_AUTH_BYPASS: when switching roles via DevAuthSwitcher, we must update the role too.
          role: insertUser.role ?? "buyer",
          sellerStatus: insertUser.sellerStatus ?? "unapproved",
          updatedAt: new Date(),
        },
      })
      .returning();

    return user;
  }

  async getUserBySuperTokensId(supertokensUserId: string): Promise<User | undefined> {
    const db = getDb();
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.supertokensUserId, supertokensUserId))
      .limit(1);
    return user;
  }

  async updateUserAuthorizationBySuperTokensId(input: {
    supertokensUserId: string;
    role?: "buyer" | "seller" | "admin";
    sellerStatus?: "unapproved" | "approved" | "suspended";
    minPublishQcTier?: "Unverified" | "Validated";
  }): Promise<User> {
    const db = getDb();
    const now = new Date();

    const [user] = await db
      .update(users)
      .set({
        ...(input.role === undefined ? {} : { role: input.role }),
        ...(input.sellerStatus === undefined ? {} : { sellerStatus: input.sellerStatus }),
        ...(input.minPublishQcTier === undefined ? {} : { minPublishQcTier: input.minPublishQcTier }),
        updatedAt: now,
      })
      .where(eq(users.supertokensUserId, input.supertokensUserId))
      .returning();

    if (!user) {
      return this.upsertUserBySuperTokensId({
        supertokensUserId: input.supertokensUserId,
        role: input.role ?? "buyer",
        sellerStatus: input.sellerStatus ?? "unapproved",
        minPublishQcTier: input.minPublishQcTier ?? "Unverified",
      });
    }

    return user;
  }

  async createSellerApplication(application: InsertSellerApplication): Promise<SellerApplication> {
    const db = getDb();
    const now = new Date();
    const [created] = await db
      .insert(sellerApplications)
      .values({
        ...application,
        companyName: application.companyName ?? null,
        website: application.website ?? null,
        notes: application.notes ?? null,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: sellerApplications.userId,
        set: {
          companyName: application.companyName ?? null,
          website: application.website ?? null,
          notes: application.notes ?? null,
          updatedAt: now,
        },
      })
      .returning();
    return created;
  }

  async getSellerApplicationByUserId(userId: string): Promise<SellerApplication | undefined> {
    const db = getDb();
    const [application] = await db
      .select()
      .from(sellerApplications)
      .where(eq(sellerApplications.userId, userId))
      .limit(1);
    return application;
  }

  async getSellerApplicationById(id: number): Promise<SellerApplication | undefined> {
    const db = getDb();
    const [application] = await db
      .select()
      .from(sellerApplications)
      .where(eq(sellerApplications.id, id))
      .limit(1);
    return application;
  }

  async listSellerApplications(): Promise<SellerApplication[]> {
    const db = getDb();
    return db.select().from(sellerApplications).orderBy(desc(sellerApplications.createdAt));
  }

  async updateSellerApplicationStatusById(input: {
    id: number;
    status: "pending" | "approved" | "rejected";
  }): Promise<SellerApplication | undefined> {
    const db = getDb();
    const [application] = await db
      .update(sellerApplications)
      .set({ status: input.status, updatedAt: new Date() })
      .where(eq(sellerApplications.id, input.id))
      .returning();
    return application;
  }

  async createVideo(insertVideo: InsertVideo): Promise<Video> {
    const db = getDb();
    const [video] = await db
      .insert(videos)
      .values({
        ...insertVideo,
        blobKey: (insertVideo as any).blobKey ?? null,
      })
      .returning();
    return video;
  }

  async createCapture(insertCapture: InsertCapture): Promise<Capture> {
    const db = getDb();
    const [row] = await db
      .insert(captures)
      .values({
        ...insertCapture,
        description: (insertCapture as any).description ?? null,
        updatedAt: new Date(),
      })
      .returning();
    return row;
  }

  async getCaptureById(id: number): Promise<Capture | undefined> {
    const db = getDb();
    const [row] = await db.select().from(captures).where(eq(captures.id, id)).limit(1);
    return row;
  }

  async getCaptureByPublicId(publicId: string): Promise<Capture | undefined> {
    const db = getDb();
    const [row] = await db.select().from(captures).where(eq(captures.publicId, publicId)).limit(1);
    return row;
  }

  async listCapturesBySeller(sellerUserId: string): Promise<Capture[]> {
    const db = getDb();
    return db.select().from(captures).where(eq(captures.sellerUserId, sellerUserId)).orderBy(desc(captures.updatedAt));
  }

  async updateCaptureById(id: number, updates: Partial<Capture>): Promise<Capture | undefined> {
    const db = getDb();
    const normalized: any = {
      ...updates,
      ...((updates as any).description === undefined ? {} : { description: (updates as any).description ?? null }),
      updatedAt: new Date(),
    };

    const [row] = await db.update(captures).set(normalized).where(eq(captures.id, id)).returning();
    return row;
  }

  async addVideoToCapture(input: InsertCaptureVideo): Promise<CaptureVideo> {
    const db = getDb();
    const normalized: InsertCaptureVideo = {
      ...input,
      orderIndex: input.orderIndex ?? 0,
    };
    const [row] = await db.insert(captureVideos).values(normalized).returning();
    return row;
  }

  async getCaptureVideoById(id: number): Promise<CaptureVideo | undefined> {
    const db = getDb();
    const [row] = await db.select().from(captureVideos).where(eq(captureVideos.id, id)).limit(1);
    return row;
  }

  async updateCaptureVideoById(id: number, updates: Partial<CaptureVideo>): Promise<CaptureVideo | undefined> {
    const db = getDb();
    const normalized: any = {
      ...updates,
      ...((updates as any).orderIndex === undefined ? {} : { orderIndex: (updates as any).orderIndex ?? 0 }),
      ...((updates as any).viewTag === undefined ? {} : { viewTag: String((updates as any).viewTag) }),
    };

    const [row] = await db.update(captureVideos).set(normalized).where(eq(captureVideos.id, id)).returning();
    return row;
  }

  async removeVideoFromCapture(input: { captureId: number; videoId: number }): Promise<void> {
    const db = getDb();
    await db
      .delete(captureVideos)
      .where(and(eq(captureVideos.captureId, input.captureId), eq(captureVideos.videoId, input.videoId)));
  }

  async listCaptureVideos(captureId: number): Promise<CaptureVideo[]> {
    const db = getDb();
    return db
      .select()
      .from(captureVideos)
      .where(eq(captureVideos.captureId, captureId))
      .orderBy(asc(captureVideos.orderIndex));
  }

  async createCaptureModality(input: InsertCaptureModality): Promise<CaptureModality> {
    const db = getDb();
    const normalized: InsertCaptureModality = {
      ...input,
      bytes: null,
      contentType: null,
      blobKey: null,
      updatedAt: new Date(),
    } as any;
    const [row] = await db.insert(captureModalities).values(normalized as any).returning();
    return row;
  }

  async updateCaptureModalityById(id: number, updates: UpdateCaptureModality): Promise<CaptureModality | undefined> {
    const db = getDb();
    const normalized: any = {
      ...updates,
      ...(updates.bytes === undefined ? {} : { bytes: updates.bytes ?? null }),
      ...(updates.contentType === undefined ? {} : { contentType: updates.contentType ?? null }),
      ...(updates.blobKey === undefined ? {} : { blobKey: updates.blobKey ?? null }),
      updatedAt: new Date(),
    };
    const [row] = await db.update(captureModalities).set(normalized).where(eq(captureModalities.id, id)).returning();
    return row;
  }

  async getCaptureModalityById(id: number): Promise<CaptureModality | undefined> {
    const db = getDb();
    const [row] = await db.select().from(captureModalities).where(eq(captureModalities.id, id)).limit(1);
    return row;
  }

  async listCaptureModalities(captureId: number): Promise<CaptureModality[]> {
    const db = getDb();
    return db.select().from(captureModalities).where(eq(captureModalities.captureId, captureId)).orderBy(desc(captureModalities.createdAt));
  }

  async deleteCaptureById(id: number): Promise<void> {
    const db = getDb();
    // Delete related capture videos
    await db.delete(captureVideos).where(eq(captureVideos.captureId, id));
    // Delete related capture modalities
    await db.delete(captureModalities).where(eq(captureModalities.captureId, id));
    // Delete the capture
    await db.delete(captures).where(eq(captures.id, id));
  }

  async updateVideoById(id: number, updates: Partial<Video>): Promise<Video | undefined> {
    const db = getDb();
    const normalized: Partial<Video> = {
      ...updates,
      ...((updates as any).blobKey === undefined ? {} : { blobKey: (updates as any).blobKey ?? null }),
    };

    const [video] = await db.update(videos).set(normalized).where(eq(videos.id, id)).returning();
    return video;
  }

  async createProcessingRun(insertRun: InsertProcessingRun): Promise<ProcessingRun> {
    const db = getDb();
    const [run] = await db
      .insert(processingRuns)
      .values({
        ...insertRun,
        status: insertRun.status ?? "completed",
        qcTier: insertRun.qcTier ?? "Unverified",
      })
      .returning();
    return run;
  }

  async getProcessingRun(id: number): Promise<ProcessingRun | undefined> {
    const db = getDb();
    const [run] = await db.select().from(processingRuns).where(eq(processingRuns.id, id)).limit(1);
    return run;
  }

  async getProcessingRunByRunId(runId: string): Promise<ProcessingRun | undefined> {
    const db = getDb();
    const [run] = await db.select().from(processingRuns).where(eq(processingRuns.runId, runId)).limit(1);
    return run;
  }

  async listProcessingRunsByOwner(ownerUserId: string): Promise<ProcessingRun[]> {
    const db = getDb();
    return db
      .select()
      .from(processingRuns)
      .where(eq(processingRuns.ownerUserId, ownerUserId))
      .orderBy(desc(processingRuns.createdAt));
  }

  async createBundle(insertBundle: InsertBundle): Promise<Bundle> {
    const db = getDb();
    const normalized: InsertBundle = {
      ...insertBundle,
      // Normalize nullable columns
      blobKey: (insertBundle as any).blobKey ?? null,
      totalBytes: insertBundle.totalBytes ?? 0,
    };
    const [bundle] = await db.insert(bundles).values(normalized).returning();
    return bundle;
  }

  async getBundle(id: number): Promise<Bundle | undefined> {
    const db = getDb();
    const [bundleRow] = await db.select().from(bundles).where(eq(bundles.id, id)).limit(1);
    return bundleRow;
  }

  async getBundleByRunId(runDbId: number): Promise<Bundle | undefined> {
    const db = getDb();
    const [bundleRow] = await db.select().from(bundles).where(eq(bundles.runId, runDbId)).limit(1);
    return bundleRow;
  }

  async getBundleByCaptureId(captureDbId: number): Promise<Bundle | undefined> {
    const db = getDb();
    const [bundleRow] = await db.select().from(bundles).where(eq(bundles.captureId, captureDbId)).limit(1);
    return bundleRow;
  }

  async updateBundleById(id: number, updates: Partial<Bundle>): Promise<Bundle | undefined> {
    const db = getDb();
    const [bundleRow] = await db
      .update(bundles)
      .set({
        ...updates,
        ...(updates.totalBytes === undefined ? {} : { totalBytes: updates.totalBytes ?? 0 }),
      })
      .where(eq(bundles.id, id))
      .returning();
    return bundleRow;
  }

  async deleteBundleById(id: number): Promise<void> {
    const db = getDb();
    await db.delete(bundles).where(eq(bundles.id, id));
  }

  async listBundlesBySellerUserId(sellerUserId: string): Promise<
    Array<
      Bundle & {
        runRunId: string | null;
        capturePublicId: string | null;
        captureTitle: string | null;
      }
    >
  > {
    const db = getDb();

    // A bundle can be either run-derived or capture-derived, so we use left joins.
    const rows = await db
      .select({
        bundle: bundles,
        runRunId: processingRuns.runId,
        capturePublicId: captures.publicId,
        captureTitle: captures.title,
      })
      .from(bundles)
      .leftJoin(processingRuns, eq(bundles.runId, processingRuns.id))
      .leftJoin(captures, eq(bundles.captureId, captures.id))
      .where(
        or(
          and(isNotNull(bundles.runId), eq(processingRuns.ownerUserId, sellerUserId)),
          and(isNotNull(bundles.captureId), eq(captures.sellerUserId, sellerUserId)),
        ),
      )
      .orderBy(desc(bundles.createdAt));

    return rows.map((r) => ({
      ...(r.bundle as any),
      runRunId: r.runRunId ?? null,
      capturePublicId: r.capturePublicId ?? null,
      captureTitle: r.captureTitle ?? null,
    }));
  }

  async createListing(insertListing: InsertListing): Promise<Listing> {
    const db = getDb();
    const [listing] = await db
      .insert(listings)
      .values({
        ...insertListing,
        kind: insertListing.kind ?? "dataset",
        status: insertListing.status ?? "draft",
        priceCents: insertListing.priceCents ?? 0,
        currency: insertListing.currency ?? "USD",
        qcTier: insertListing.qcTier ?? "Unverified",
        includeOriginalVideo: insertListing.includeOriginalVideo ?? true,
        robotsSupported: insertListing.robotsSupported ?? [],
        tags: insertListing.tags ?? [],
        skills: insertListing.skills ?? [],
        thumbnailKey: insertListing.thumbnailKey ?? "Robot_cutting_onions_chef_7f1761b6",
        datasetVersion: insertListing.datasetVersion ?? "v0.1.0",
        // updatedAt is DB-managed default; on update we set it explicitly.
      })
      .returning();
    return listing;
  }

  async updateListingById(id: number, updates: Partial<Listing>): Promise<Listing | undefined> {
    const db = getDb();
    const normalizedUpdates: Partial<Listing> = {
      ...updates,
      ...(updates.robotsSupported === undefined ? {} : { robotsSupported: updates.robotsSupported ?? [] }),
      ...(updates.tags === undefined ? {} : { tags: updates.tags ?? [] }),
      ...(updates.skills === undefined ? {} : { skills: updates.skills ?? [] }),
      ...(updates.includeOriginalVideo === undefined
        ? {}
        : { includeOriginalVideo: updates.includeOriginalVideo ?? true }),
      updatedAt: new Date(),
    };
    const [listing] = await db.update(listings).set(normalizedUpdates).where(eq(listings.id, id)).returning();
    return listing;
  }

  async getListingByPublicId(publicId: string): Promise<Listing | undefined> {
    const db = getDb();
    const [listing] = await db.select().from(listings).where(eq(listings.publicId, publicId)).limit(1);
    return listing;
  }

  async getListingById(id: number): Promise<Listing | undefined> {
    const db = getDb();
    const [listing] = await db.select().from(listings).where(eq(listings.id, id)).limit(1);
    return listing;
  }

  async listListingsBySeller(sellerUserId: string): Promise<Listing[]> {
    const db = getDb();
    return db
      .select()
      .from(listings)
      .where(eq(listings.sellerUserId, sellerUserId))
      .orderBy(desc(listings.updatedAt));
  }

  async listPublishedListings(): Promise<Listing[]> {
    const db = getDb();
    return db
      .select()
      .from(listings)
      .where(eq(listings.status, "published"))
      .orderBy(desc(listings.updatedAt));
  }

  async deleteListingById(id: number): Promise<void> {
    const db = getDb();
    await db.delete(listings).where(eq(listings.id, id));
  }

  async createOrder(insertOrder: InsertOrder): Promise<Order> {
    const db = getDb();
    const [order] = await db
      .insert(orders)
      .values({
        ...insertOrder,
        currency: insertOrder.currency ?? "USD",
        status: insertOrder.status ?? "created",
      })
      .returning();
    return order;
  }

  async updateOrderById(id: number, updates: Partial<Order>): Promise<Order | undefined> {
    const db = getDb();
    const normalized: Partial<Order> = {
      ...updates,
      updatedAt: new Date(),
    };
    const [order] = await db.update(orders).set(normalized).where(eq(orders.id, id)).returning();
    return order;
  }

  async getOrderByOrderId(orderId: string): Promise<Order | undefined> {
    const db = getDb();
    const [order] = await db.select().from(orders).where(eq(orders.orderId, orderId)).limit(1);
    return order;
  }

  async listOrdersBySeller(sellerUserId: string): Promise<Order[]> {
    const db = getDb();
    const sellerListingRows = await db
      .select({ id: listings.id })
      .from(listings)
      .where(eq(listings.sellerUserId, sellerUserId));
    const listingIds = sellerListingRows.map((r) => r.id);
    if (!listingIds.length) return [];
    return db
      .select()
      .from(orders)
      .where(inArray(orders.listingId, listingIds))
      .orderBy(desc(orders.createdAt));
  }

  async listOrdersByBuyer(buyerUserId: string): Promise<Order[]> {
    const db = getDb();
    return db.select().from(orders).where(eq(orders.buyerUserId, buyerUserId)).orderBy(desc(orders.createdAt));
  }

  async createEntitlement(insertEnt: InsertEntitlement): Promise<Entitlement> {
    const db = getDb();
    const [ent] = await db.insert(entitlements).values(insertEnt).returning();
    return ent;
  }

  async listEntitlementsByBuyer(buyerUserId: string): Promise<Entitlement[]> {
    const db = getDb();
    return db
      .select()
      .from(entitlements)
      .where(eq(entitlements.buyerUserId, buyerUserId))
      .orderBy(desc(entitlements.createdAt));
  }

  async getEntitlementByEntitlementId(entitlementId: string): Promise<Entitlement | undefined> {
    const db = getDb();
    const [ent] = await db
      .select()
      .from(entitlements)
      .where(eq(entitlements.entitlementId, entitlementId))
      .limit(1);
    return ent;
  }

  async getVideo(id: number): Promise<Video | undefined> {
    const db = getDb();
    const [video] = await db.select().from(videos).where(eq(videos.id, id)).limit(1);
    return video;
  }

  async getAllVideos(): Promise<Video[]> {
    const db = getDb();
    return db.select().from(videos).orderBy(desc(videos.uploadedAt));
  }

  async listVideosByOwner(ownerUserId: string): Promise<Video[]> {
    const db = getDb();
    return db
      .select()
      .from(videos)
      .where(eq(videos.ownerUserId, ownerUserId))
      .orderBy(desc(videos.uploadedAt));
  }

  async deleteVideo(id: number): Promise<void> {
    const db = getDb();
    await db.delete(videos).where(eq(videos.id, id));
  }

  async createProcessingJob(insertJob: InsertProcessingJob): Promise<ProcessingJob> {
    const db = getDb();

    const normalizedJob: InsertProcessingJob = {
      ...insertJob,
      status: insertJob.status ?? "pending",
      progress: insertJob.progress ?? null,
      parameters: insertJob.parameters ?? null,
      result: insertJob.result ?? null,
    };

    const [job] = await db.insert(processingJobs).values(normalizedJob).returning();
    return job;
  }

  async getProcessingJob(id: number): Promise<ProcessingJob | undefined> {
    const db = getDb();
    const [job] = await db
      .select()
      .from(processingJobs)
      .where(eq(processingJobs.id, id))
      .limit(1);
    return job;
  }

  async getAllProcessingJobs(): Promise<ProcessingJob[]> {
    const db = getDb();
    return db.select().from(processingJobs).orderBy(desc(processingJobs.createdAt));
  }

  async listJobsByOwner(ownerUserId: string): Promise<ProcessingJob[]> {
    const db = getDb();
    return db
      .select()
      .from(processingJobs)
      .where(eq(processingJobs.ownerUserId, ownerUserId))
      .orderBy(desc(processingJobs.createdAt));
  }

  async updateProcessingJob(
    id: number,
    updates: Partial<ProcessingJob>,
  ): Promise<ProcessingJob | undefined> {
    const db = getDb();

    const normalizedUpdates: Partial<ProcessingJob> = {
      ...updates,
      ...(updates.progress === undefined ? {} : { progress: updates.progress }),
      ...(updates.parameters === undefined ? {} : { parameters: updates.parameters ?? null }),
      ...(updates.result === undefined ? {} : { result: updates.result ?? null }),
      updatedAt: new Date(),
    };

    const [job] = await db
      .update(processingJobs)
      .set(normalizedUpdates)
      .where(eq(processingJobs.id, id))
      .returning();
    return job;
  }

  async getJobsByVideoId(videoId: number): Promise<ProcessingJob[]> {
    const db = getDb();
    return db
      .select()
      .from(processingJobs)
      .where(eq(processingJobs.videoId, videoId))
      .orderBy(desc(processingJobs.createdAt));
  }

  async createSyntheticVariation(
    insertVariation: InsertSyntheticVariation,
  ): Promise<SyntheticVariation> {
    const db = getDb();
    const normalizedVariation: InsertSyntheticVariation = {
      ...insertVariation,
      description: insertVariation.description ?? null,
    };
    const [variation] = await db
      .insert(syntheticVariations)
      .values(normalizedVariation)
      .returning();
    return variation;
  }

  async getVariationsByJobId(jobId: number): Promise<SyntheticVariation[]> {
    const db = getDb();
    return db
      .select()
      .from(syntheticVariations)
      .where(eq(syntheticVariations.jobId, jobId))
      .orderBy(desc(syntheticVariations.createdAt));
  }

  async createVlaOutput(insertOutput: InsertVlaOutput): Promise<VlaOutput> {
    const db = getDb();
    const normalizedOutput: InsertVlaOutput = {
      ...insertOutput,
      episodes: insertOutput.episodes ?? null,
      actions: insertOutput.actions ?? null,
      duration: insertOutput.duration ?? null,
    };

    const [output] = await db.insert(vlaOutputs).values(normalizedOutput).returning();
    return output;
  }

  async getVlaOutputsByJobId(jobId: number): Promise<VlaOutput[]> {
    const db = getDb();
    return db
      .select()
      .from(vlaOutputs)
      .where(eq(vlaOutputs.jobId, jobId))
      .orderBy(desc(vlaOutputs.createdAt));
  }
}

export function createStorage(): IStorage {
  const backend = getStorageBackend();
  if (backend !== "db") {
    throw new Error(
      `STORAGE_BACKEND=${backend} is not supported. Phase I+ requires Postgres-backed storage (STORAGE_BACKEND=db).`,
    );
  }
  return new DbStorage();
}

export const storage = createStorage();
