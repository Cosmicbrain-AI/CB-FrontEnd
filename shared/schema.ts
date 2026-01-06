import { pgTable, text, serial, integer, boolean, timestamp, jsonb } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const analyticsEvents = pgTable("analytics_events", {
  id: serial("id").primaryKey(),
  eventName: text("event_name").notNull(),
  occurredAt: timestamp("occurred_at").defaultNow().notNull(),

  // Actor identity
  actorUserId: text("actor_user_id"),
  actorRole: text("actor_role"),
  sessionId: text("session_id"),

  // Correlation
  requestId: text("request_id"),

  // Subject of event
  subjectType: text("subject_type"),
  subjectId: text("subject_id"),

  // Privacy-conscious context
  ipHash: text("ip_hash"),
  userAgent: text("user_agent"),

  properties: jsonb("properties"),
});

export const insertAnalyticsEventSchema = createInsertSchema(analyticsEvents).omit({
  id: true,
  occurredAt: true,
});

/**
 * App-level user profile keyed by the SuperTokens userId.
 *
 * SuperTokens is the system of record for identity + sessions.
 * Our DB is the system of record for marketplace authorization state
 * (role, sellerStatus, and later seller application + entitlements).
 */
export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  supertokensUserId: text("supertokens_user_id").notNull().unique(),
  email: text("email"),
  role: text("role").notNull().default("buyer"), // buyer | seller | admin
  sellerStatus: text("seller_status").notNull().default("unapproved"), // unapproved | approved | suspended
  // Seller policy: minimum QC tier required for this seller to publish sellable listings.
  // Default is permissive for Phase I demos.
  minPublishQcTier: text("min_publish_qc_tier").notNull().default("Unverified"), // Unverified | Validated
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const sellerApplications = pgTable("seller_applications", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull().unique(),
  status: text("status").notNull().default("pending"), // pending | approved | rejected
  companyName: text("company_name"),
  website: text("website"),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertSellerApplicationSchema = createInsertSchema(sellerApplications).omit({
  id: true,
  status: true,
  createdAt: true,
  updatedAt: true,
});

export const videos = pgTable("videos", {
  id: serial("id").primaryKey(),
  ownerUserId: text("owner_user_id"),
  filename: text("filename").notNull(),
  originalName: text("original_name").notNull(),
  size: integer("size").notNull(),
  mimetype: text("mimetype").notNull(),
  // S3/MinIO object key for the raw upload.
  blobKey: text("blob_key"),
  uploadedAt: timestamp("uploaded_at").defaultNow().notNull(),
});

/**
 * Capture: seller-owned grouping of one-or-many videos + optional modality files.
 *
 * PR0029: Capture model (multi-video + modalities)
 */
export const captures = pgTable("captures", {
  id: serial("id").primaryKey(),
  publicId: text("public_id").notNull().unique(), // cap_...
  sellerUserId: text("seller_user_id").notNull(),
  title: text("title").notNull(),
  description: text("description"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const captureVideos = pgTable("capture_videos", {
  id: serial("id").primaryKey(),
  captureId: integer("capture_id").references(() => captures.id).notNull(),
  videoId: integer("video_id").references(() => videos.id).notNull(),
  viewTag: text("view_tag").notNull(),
  orderIndex: integer("order_index").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const captureModalities = pgTable("capture_modalities", {
  id: serial("id").primaryKey(),
  captureId: integer("capture_id").references(() => captures.id).notNull(),
  kind: text("kind").notNull(), // glove_csv | hand_pose_npz | calibration_intrinsics_json | calibration_extrinsics_json | other
  originalName: text("original_name").notNull(),
  bytes: integer("bytes"),
  contentType: text("content_type"),
  blobKey: text("blob_key"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const processingJobs = pgTable("processing_jobs", {
  id: serial("id").primaryKey(),
  ownerUserId: text("owner_user_id"),
  videoId: integer("video_id").references(() => videos.id).notNull(),
  type: text("type").notNull(), // 'synthetic' or 'vla'
  status: text("status").notNull().default("pending"), // 'pending', 'processing', 'completed', 'failed'
  progress: integer("progress").default(0),
  parameters: jsonb("parameters"),
  result: jsonb("result"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// A ProcessingRun is the marketplace-facing unit of work.
// For MVP, it is created when a processing job completes.
export const processingRuns = pgTable("processing_runs", {
  id: serial("id").primaryKey(),
  runId: text("run_id").notNull().unique(),
  ownerUserId: text("owner_user_id").notNull(),
  sourceVideoId: integer("source_video_id").references(() => videos.id).notNull(),
  status: text("status").notNull().default("completed"), // completed | failed
  qcTier: text("qc_tier").notNull().default("Unverified"), // Unverified | Validated
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const bundles = pgTable("bundles", {
  id: serial("id").primaryKey(),
  // Exactly one of (runId, captureId) should be set.
  // - runId: processed bundle (derived from processing run artifacts)
  // - captureId: raw bundle (derived directly from capture assets)
  runId: integer("run_id").references(() => processingRuns.id),
  captureId: integer("capture_id").references(() => captures.id),
  sourceType: text("source_type").notNull().default("run_processed"), // run_processed | capture_raw
  version: text("version").notNull(),
  manifest: jsonb("manifest").notNull(),
  // S3/MinIO object key to bundle.zip.
  blobKey: text("blob_key"),
  totalBytes: integer("total_bytes").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const listings = pgTable("listings", {
  id: serial("id").primaryKey(),
  publicId: text("public_id").notNull().unique(), // e.g. ds_001
  sellerUserId: text("seller_user_id").notNull(),
  bundleId: integer("bundle_id").references(() => bundles.id).notNull(),
  kind: text("kind").notNull().default("dataset"), // dataset | model
  status: text("status").notNull().default("draft"), // draft | published | unlisted
  title: text("title").notNull(),
  subtitle: text("subtitle").notNull(),
  description: text("description").notNull(),
  priceCents: integer("price_cents").notNull().default(0),
  currency: text("currency").notNull().default("USD"),
  qcTier: text("qc_tier").notNull().default("Unverified"),
  // Seller-controlled policy: include raw supplier video inside the sellable bundle.
  // For privacy/licensing, some sellers may choose to exclude raw inputs.
  includeOriginalVideo: boolean("include_original_video").notNull().default(true),
  robotsSupported: jsonb("robots_supported").notNull().default([]),
  tags: jsonb("tags").notNull().default([]),
  skills: jsonb("skills").notNull().default([]),
  thumbnailKey: text("thumbnail_key").notNull().default("Robot_cutting_onions_chef_7f1761b6"),
  datasetVersion: text("dataset_version").notNull().default("v0.1.0"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const orders = pgTable("orders", {
  id: serial("id").primaryKey(),
  orderId: text("order_id").notNull().unique(), // ord_...
  listingId: integer("listing_id").references(() => listings.id).notNull(),
  buyerUserId: text("buyer_user_id").notNull(),
  amountCents: integer("amount_cents").notNull(),
  currency: text("currency").notNull().default("USD"),
  status: text("status").notNull().default("created"), // created | paid | canceled
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const entitlements = pgTable("entitlements", {
  id: serial("id").primaryKey(),
  entitlementId: text("entitlement_id").notNull().unique(), // ent_...
  orderId: integer("order_id").references(() => orders.id).notNull(),
  buyerUserId: text("buyer_user_id").notNull(),
  listingId: integer("listing_id").references(() => listings.id).notNull(),
  bundleId: integer("bundle_id").references(() => bundles.id).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const syntheticVariations = pgTable("synthetic_variations", {
  id: serial("id").primaryKey(),
  jobId: integer("job_id").references(() => processingJobs.id).notNull(),
  name: text("name").notNull(),
  description: text("description"),
  filename: text("filename").notNull(),
  path: text("path").notNull(),
  size: integer("size").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const vlaOutputs = pgTable("vla_outputs", {
  id: serial("id").primaryKey(),
  jobId: integer("job_id").references(() => processingJobs.id).notNull(),
  filename: text("filename").notNull(),
  path: text("path").notNull(),
  size: integer("size").notNull(),
  format: text("format").notNull(),
  episodes: integer("episodes"),
  actions: integer("actions"),
  duration: text("duration"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const insertUserSchema = createInsertSchema(users).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertVideoSchema = createInsertSchema(videos).omit({
  id: true,
  uploadedAt: true,
});

export const updateVideoSchema = createInsertSchema(videos).partial().omit({
  id: true,
  uploadedAt: true,
});

export const insertCaptureSchema = createInsertSchema(captures).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertCaptureVideoSchema = createInsertSchema(captureVideos).omit({
  id: true,
  createdAt: true,
});

export const insertCaptureModalitySchema = createInsertSchema(captureModalities).omit({
  id: true,
  bytes: true,
  contentType: true,
  blobKey: true,
  createdAt: true,
  updatedAt: true,
});

export const updateCaptureModalitySchema = createInsertSchema(captureModalities).partial().omit({
  id: true,
  captureId: true,
  kind: true,
  originalName: true,
  createdAt: true,
});

export const insertProcessingJobSchema = createInsertSchema(processingJobs).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertProcessingRunSchema = createInsertSchema(processingRuns).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertBundleSchema = createInsertSchema(bundles).omit({
  id: true,
  createdAt: true,
});

export const insertListingSchema = createInsertSchema(listings).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertOrderSchema = createInsertSchema(orders).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertEntitlementSchema = createInsertSchema(entitlements).omit({
  id: true,
  createdAt: true,
});

export const insertSyntheticVariationSchema = createInsertSchema(syntheticVariations).omit({
  id: true,
  createdAt: true,
});

export const insertVlaOutputSchema = createInsertSchema(vlaOutputs).omit({
  id: true,
  createdAt: true,
});

export type User = typeof users.$inferSelect;
export type InsertUser = z.infer<typeof insertUserSchema>;

export type AnalyticsEvent = typeof analyticsEvents.$inferSelect;
export type InsertAnalyticsEvent = z.infer<typeof insertAnalyticsEventSchema>;

export type SellerApplication = typeof sellerApplications.$inferSelect;
export type InsertSellerApplication = z.infer<typeof insertSellerApplicationSchema>;

export type Video = typeof videos.$inferSelect;
export type InsertVideo = z.infer<typeof insertVideoSchema>;
export type UpdateVideo = z.infer<typeof updateVideoSchema>;

export type Capture = typeof captures.$inferSelect;
export type InsertCapture = z.infer<typeof insertCaptureSchema>;

export type CaptureVideo = typeof captureVideos.$inferSelect;
export type InsertCaptureVideo = z.infer<typeof insertCaptureVideoSchema>;

export type CaptureModality = typeof captureModalities.$inferSelect;
export type InsertCaptureModality = z.infer<typeof insertCaptureModalitySchema>;
export type UpdateCaptureModality = z.infer<typeof updateCaptureModalitySchema>;
export type ProcessingJob = typeof processingJobs.$inferSelect;
export type InsertProcessingJob = z.infer<typeof insertProcessingJobSchema>;
export type SyntheticVariation = typeof syntheticVariations.$inferSelect;
export type InsertSyntheticVariation = z.infer<typeof insertSyntheticVariationSchema>;
export type VlaOutput = typeof vlaOutputs.$inferSelect;
export type InsertVlaOutput = z.infer<typeof insertVlaOutputSchema>;

export type ProcessingRun = typeof processingRuns.$inferSelect;
export type InsertProcessingRun = z.infer<typeof insertProcessingRunSchema>;

export type Bundle = typeof bundles.$inferSelect;
export type InsertBundle = z.infer<typeof insertBundleSchema>;

export type Listing = typeof listings.$inferSelect;
export type InsertListing = z.infer<typeof insertListingSchema>;

export type Order = typeof orders.$inferSelect;
export type InsertOrder = z.infer<typeof insertOrderSchema>;

export type Entitlement = typeof entitlements.$inferSelect;
export type InsertEntitlement = z.infer<typeof insertEntitlementSchema>;
