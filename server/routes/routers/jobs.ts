import type { Express } from "express";

import { insertProcessingJobSchema } from "@shared/schema";
import { storage } from "../../storage";
import { getErrorMessage } from "../../errors";
import { requireActorUserId } from "../../auth/actor";
import { requireApprovedSeller } from "../../auth/seller";
import { trackEvent } from "../../observability/analytics";
import { runProcessor } from "../../services/processor";

/**
 * Jobs APIs (synthetic + VLA conversion).
 */
export function registerJobsRoutes(app: Express) {
  function scheduleBackground(task: () => Promise<void>, delayMs: number) {
    const t = setTimeout(() => {
      void task();
    }, delayMs);
    // Don't keep the process alive just because a background job is scheduled.
    // This prevents Vitest hangs due to pending timers.
    (t as any).unref?.();
    return t;
  }

  // Create processing job (synthetic generation)
  app.post("/api/jobs/synthetic", async (req, res) => {
    try {
      const { sellerUserId } = await requireApprovedSeller(req, res);
      const jobData = {
        ownerUserId: sellerUserId,
        videoId: req.body.videoId,
        type: "synthetic",
        status: "pending",
        progress: 0,
        parameters: req.body.parameters,
      };

      const result = insertProcessingJobSchema.safeParse(jobData);
      if (!result.success) {
        return res.status(400).json({ message: "Invalid job data", errors: result.error.issues });
      }

      const job = await storage.createProcessingJob(result.data);

      await trackEvent({
        req,
        res,
        eventName: "job_created",
        subjectType: "processing_job",
        subjectId: String(job.id),
        properties: { type: job.type, videoId: job.videoId },
      });

      // Start processing simulation
      const startDelayMs = 1000;
      scheduleBackground(() => simulateSyntheticProcessing(job.id), startDelayMs);

      return res.json(job);
    } catch (error) {
      return res.status(500).json({ message: "Failed to create synthetic job", error: getErrorMessage(error) });
    }
  });

  // Create processing job (VLA conversion)
  app.post("/api/jobs/vla", async (req, res) => {
    try {
      const { sellerUserId } = await requireApprovedSeller(req, res);
      const jobData = {
        ownerUserId: sellerUserId,
        videoId: req.body.videoId,
        type: "vla",
        status: "pending",
        progress: 0,
        parameters: req.body.parameters,
      };

      const result = insertProcessingJobSchema.safeParse(jobData);
      if (!result.success) {
        return res.status(400).json({ message: "Invalid job data", errors: result.error.issues });
      }

      const job = await storage.createProcessingJob(result.data);

      await trackEvent({
        req,
        res,
        eventName: "job_created",
        subjectType: "processing_job",
        subjectId: String(job.id),
        properties: { type: job.type, videoId: job.videoId },
      });

      // Start processing simulation
      const startDelayMs = 1000;
      scheduleBackground(() => simulateVlaProcessing(job.id), startDelayMs);

      return res.json(job);
    } catch (error) {
      return res.status(500).json({ message: "Failed to create VLA job", error: getErrorMessage(error) });
    }
  });

  // Get all processing jobs
  app.get("/api/jobs", async (req, res) => {
    try {
      const actorUserId = await requireActorUserId(req, res);
      const jobs = await storage.listJobsByOwner(actorUserId);
      return res.json(jobs);
    } catch (error) {
      return res.status(500).json({ message: "Failed to fetch jobs", error: getErrorMessage(error) });
    }
  });

  // Get synthetic variations by job ID
  app.get("/api/jobs/:id/variations", async (req, res) => {
    try {
      const actorUserId = await requireActorUserId(req, res);
      const jobId = parseInt(req.params.id);

      const job = await storage.getProcessingJob(jobId);
      if (!job || job.ownerUserId !== actorUserId) {
        return res.status(404).json({ message: "Not found" });
      }

      const variations = await storage.getVariationsByJobId(jobId);
      return res.json(variations);
    } catch (error) {
      return res.status(500).json({ message: "Failed to fetch variations", error: getErrorMessage(error) });
    }
  });

  // Get VLA outputs by job ID
  app.get("/api/jobs/:id/vla-outputs", async (req, res) => {
    try {
      const actorUserId = await requireActorUserId(req, res);
      const jobId = parseInt(req.params.id);

      const job = await storage.getProcessingJob(jobId);
      if (!job || job.ownerUserId !== actorUserId) {
        return res.status(404).json({ message: "Not found" });
      }

      const outputs = await storage.getVlaOutputsByJobId(jobId);
      return res.json(outputs);
    } catch (error) {
      return res.status(500).json({ message: "Failed to fetch VLA outputs", error: getErrorMessage(error) });
    }
  });

  // Simulate synthetic processing
  async function simulateSyntheticProcessing(jobId: number) {
    const intervals = [25, 50, 75, 100];
    const delay = 2000;

    for (const progress of intervals) {
      // eslint-disable-next-line no-await-in-loop
      await new Promise((resolve) => setTimeout(resolve, delay));

      // eslint-disable-next-line no-await-in-loop
      await storage.updateProcessingJob(jobId, {
        progress,
        status: progress === 100 ? "completed" : "processing",
      });

      if (progress === 100) {
        // Phase II: Use robust processor service that enforces bundle contract
        const job = await storage.getProcessingJob(jobId);
        if (job && job.ownerUserId) {
          const video = await storage.getVideo(job.videoId);
          if (video && video.blobKey) {
            await runProcessor({
              jobId: job.id,
              sourceVideoBlobKey: video.blobKey,
              ownerUserId: job.ownerUserId,
            });
          }
        }

        // Create some synthetic variations
        const variations = [
          {
            jobId,
            name: "Enhanced Lighting",
            description: "Improved lighting conditions with natural shadows",
            filename: `variation_lighting_${jobId}.mp4`,
            // Phase I placeholder. In Phase II this will be a blobKey (or a signed URL returned by an API).
            path: `jobs/${jobId}/variations/variation_lighting_${jobId}.mp4`,
            size: 15234567,
          },
          {
            jobId,
            name: "Different Angles",
            description: "Multiple camera angles and perspectives",
            filename: `variation_angles_${jobId}.mp4`,
            path: `jobs/${jobId}/variations/variation_angles_${jobId}.mp4`,
            size: 18456789,
          },
          {
            jobId,
            name: "Motion Variation",
            description: "Varied robot movement speeds and patterns",
            filename: `variation_motion_${jobId}.mp4`,
            path: `jobs/${jobId}/variations/variation_motion_${jobId}.mp4`,
            size: 16789123,
          },
        ];

        for (const variation of variations) {
          // eslint-disable-next-line no-await-in-loop
          await storage.createSyntheticVariation(variation);
        }
      }
    }
  }

  // Simulate VLA processing
  async function simulateVlaProcessing(jobId: number) {
    const intervals = [30, 60, 90, 100];
    const delay = 2500;

    for (const progress of intervals) {
      // eslint-disable-next-line no-await-in-loop
      await new Promise((resolve) => setTimeout(resolve, delay));

      // eslint-disable-next-line no-await-in-loop
      await storage.updateProcessingJob(jobId, {
        progress,
        status: progress === 100 ? "completed" : "processing",
      });

      if (progress === 100) {
        // Phase II: Use robust processor service
        const job = await storage.getProcessingJob(jobId);
        if (job && job.ownerUserId) {
          const video = await storage.getVideo(job.videoId);
          if (video && video.blobKey) {
            await runProcessor({
              jobId: job.id,
              sourceVideoBlobKey: video.blobKey,
              ownerUserId: job.ownerUserId,
            });
          }
        }

        // Create VLA output
        await storage.createVlaOutput({
          jobId,
          filename: `robot_demo_vla_${jobId}.tfrecord`,
          // Phase I placeholder. In Phase II this will be a blobKey (or a signed URL returned by an API).
          path: `jobs/${jobId}/vla/robot_demo_vla_${jobId}.tfrecord`,
          size: 130678901,
          format: "TensorFlow Dataset",
          episodes: 1247,
          actions: 8432,
          duration: "28.5 min",
        });
      }
    }
  }
}
