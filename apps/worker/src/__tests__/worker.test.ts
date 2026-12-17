import { describe, expect, it } from "vitest";
import { QUEUE_NAMES } from "@cuplikin/shared";
import { getWorkerRuntimeConfig } from "../index.js";

describe("Worker config", () => {
  it("resolves default worker runtime config and queue names", () => {
    const cfg = getWorkerRuntimeConfig();
    expect(cfg.concurrency).toBeGreaterThan(0);
    expect(QUEUE_NAMES.AI_PIPELINE).toBe("cuplikin-ai-pipeline");
    expect(QUEUE_NAMES.VIDEO_RENDER).toBe("cuplikin-video-render");
  });
});
