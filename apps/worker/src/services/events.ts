import type { Redis } from "ioredis";
import type { JobStatus, JobType } from "@cuplikin/shared";

export interface JobProgressEvent {
  jobId: string;
  projectId: string;
  type: JobType;
  status: JobStatus;
  progress: number;
  stageLabel: string;
  errorMessage?: string;
}

export function jobChannelName(jobId: string): string {
  return `cuplikin:jobs:${jobId}`;
}

export async function publishJobEvent(
  redis: Redis | null,
  event: JobProgressEvent
): Promise<void> {
  if (!redis) return;
  await redis.publish(jobChannelName(event.jobId), JSON.stringify(event));
}
