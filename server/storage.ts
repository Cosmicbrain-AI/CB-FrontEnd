import { 
  users,
  sellerApplications,
  videos, 
  processingJobs, 
  syntheticVariations, 
  vlaOutputs,
  type Video, 
  type InsertVideo,
  type ProcessingJob,
  type InsertProcessingJob,
  type SyntheticVariation,
  type InsertSyntheticVariation,
  type VlaOutput,
  type InsertVlaOutput
} from "@shared/schema";
import type { InsertSellerApplication, InsertUser, SellerApplication, User } from "@shared/schema";
import { getDb } from "./db";
import { desc, eq } from "drizzle-orm";

type StorageBackend = "memory" | "db";

function getStorageBackend(): StorageBackend {
  const raw = process.env.STORAGE_BACKEND;
  if (!raw) return "memory";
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
  getVideo(id: number): Promise<Video | undefined>;
  getAllVideos(): Promise<Video[]>;
  deleteVideo(id: number): Promise<void>;

  // Processing job operations
  createProcessingJob(job: InsertProcessingJob): Promise<ProcessingJob>;
  getProcessingJob(id: number): Promise<ProcessingJob | undefined>;
  getAllProcessingJobs(): Promise<ProcessingJob[]>;
  updateProcessingJob(id: number, updates: Partial<ProcessingJob>): Promise<ProcessingJob | undefined>;
  getJobsByVideoId(videoId: number): Promise<ProcessingJob[]>;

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
  private processingJobs: Map<number, ProcessingJob>;
  private sellerApplications: Map<string, SellerApplication>;
  private syntheticVariations: Map<number, SyntheticVariation>;
  private vlaOutputs: Map<number, VlaOutput>;
  private currentVideoId: number;
  private currentJobId: number;
  private currentVariationId: number;
  private currentVlaOutputId: number;

  constructor() {
    this.users = new Map();
    this.sellerApplications = new Map();
    this.videos = new Map();
    this.processingJobs = new Map();
    this.syntheticVariations = new Map();
    this.vlaOutputs = new Map();
    this.currentVideoId = 1;
    this.currentJobId = 1;
    this.currentVariationId = 1;
    this.currentVlaOutputId = 1;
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
        createdAt: now,
        updatedAt: now,
      } satisfies User);

    const updated: User = {
      ...base,
      role: input.role ?? base.role,
      sellerStatus: input.sellerStatus ?? base.sellerStatus,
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
      uploadedAt: new Date() 
    };
    this.videos.set(id, video);
    return video;
  }

  async getVideo(id: number): Promise<Video | undefined> {
    return this.videos.get(id);
  }

  async getAllVideos(): Promise<Video[]> {
    return Array.from(this.videos.values());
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
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: users.supertokensUserId,
        set: {
          email: insertUser.email ?? null,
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
  }): Promise<User> {
    const db = getDb();
    const now = new Date();

    const [user] = await db
      .update(users)
      .set({
        ...(input.role === undefined ? {} : { role: input.role }),
        ...(input.sellerStatus === undefined ? {} : { sellerStatus: input.sellerStatus }),
        updatedAt: now,
      })
      .where(eq(users.supertokensUserId, input.supertokensUserId))
      .returning();

    if (!user) {
      return this.upsertUserBySuperTokensId({
        supertokensUserId: input.supertokensUserId,
        role: input.role ?? "buyer",
        sellerStatus: input.sellerStatus ?? "unapproved",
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
    const [video] = await db.insert(videos).values(insertVideo).returning();
    return video;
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
  if (backend === "db") return new DbStorage();
  return new MemStorage();
}

export const storage = createStorage();
