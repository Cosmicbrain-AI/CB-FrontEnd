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
  filename: text("filename").notNull(),
  originalName: text("original_name").notNull(),
  size: integer("size").notNull(),
  mimetype: text("mimetype").notNull(),
  path: text("path").notNull(),
  uploadedAt: timestamp("uploaded_at").defaultNow().notNull(),
});

export const processingJobs = pgTable("processing_jobs", {
  id: serial("id").primaryKey(),
  videoId: integer("video_id").references(() => videos.id).notNull(),
  type: text("type").notNull(), // 'synthetic' or 'vla'
  status: text("status").notNull().default("pending"), // 'pending', 'processing', 'completed', 'failed'
  progress: integer("progress").default(0),
  parameters: jsonb("parameters"),
  result: jsonb("result"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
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

export const insertProcessingJobSchema = createInsertSchema(processingJobs).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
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
export type ProcessingJob = typeof processingJobs.$inferSelect;
export type InsertProcessingJob = z.infer<typeof insertProcessingJobSchema>;
export type SyntheticVariation = typeof syntheticVariations.$inferSelect;
export type InsertSyntheticVariation = z.infer<typeof insertSyntheticVariationSchema>;
export type VlaOutput = typeof vlaOutputs.$inferSelect;
export type InsertVlaOutput = z.infer<typeof insertVlaOutputSchema>;
