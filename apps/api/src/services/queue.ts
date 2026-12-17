import { Queue } from "bullmq";
import { QUEUE_NAMES, type JobType } from "@cuplikin/shared";

export interface EnqueueJobPayload {
  jobId: string;
  projectId: string;
  userId: string;
  type: JobType;
  data?: Record<string, unknown>;
}

export interface QueueService {
  enqueueAiPipeline(payload: EnqueueJobPayload): Promise<void>;
  enqueueVideoRender(payload: EnqueueJobPayload): Promise<void>;
  close(): Promise<void>;
}

export class BullmqQueueService implements QueueService {
  private readonly aiQueue: Queue;
  private readonly renderQueue: Queue;

  constructor(redisUrl: string) {
    const connection = { url: redisUrl };
    this.aiQueue = new Queue(QUEUE_NAMES.AI_PIPELINE, {
      connection,
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: "exponential", delay: 3000 },
        removeOnComplete: 200,
        removeOnFail: 200
      }
    });
    this.renderQueue = new Queue(QUEUE_NAMES.VIDEO_RENDER, {
      connection,
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: "exponential", delay: 3000 },
        removeOnComplete: 200,
        removeOnFail: 200
      }
    });
  }

  async enqueueAiPipeline(payload: EnqueueJobPayload): Promise<void> {
    await this.aiQueue.add(payload.type, payload, {
      jobId: payload.jobId
    });
  }

  async enqueueVideoRender(payload: EnqueueJobPayload): Promise<void> {
    await this.renderQueue.add(payload.type, payload, {
      jobId: payload.jobId
    });
  }

  async close(): Promise<void> {
    await Promise.all([this.aiQueue.close(), this.renderQueue.close()]);
  }
}
