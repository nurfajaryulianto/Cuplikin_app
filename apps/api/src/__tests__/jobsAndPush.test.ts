import { describe, expect, it } from "vitest";
import { buildApp } from "../app.js";
import { createTestAppDeps } from "./testHelpers.js";

describe("Jobs, SSE Events & Push Tokens (F13)", () => {
  it("registers Expo push token, polls job status, streams completed SSE, and retries failed jobs", async () => {
    const deps = createTestAppDeps();
    const app = await buildApp(deps);

    try {
      const reg = await app.inject({
        method: "POST",
        url: "/auth/register",
        payload: {
          name: "Job User",
          email: "jobs@example.com",
          password: "password123",
          deviceId: "dev-job"
        }
      });
      const token = reg.json().tokens.accessToken as string;

      const pushRes = await app.inject({
        method: "POST",
        url: "/me/push-token",
        headers: { authorization: `Bearer ${token}` },
        payload: { expoPushToken: "ExponentPushToken[test-token-123]" }
      });
      expect(pushRes.statusCode).toBe(200);

      const projRes = await app.inject({
        method: "POST",
        url: "/projects",
        headers: { authorization: `Bearer ${token}` },
        payload: {
          title: "Job Video",
          driveUrl: "https://drive.google.com/file/d/driveJob123/view",
          consentAccepted: true
        }
      });
      const jobId = projRes.json().job.id as string;

      const pollRes = await app.inject({
        method: "GET",
        url: `/jobs/${jobId}`,
        headers: { authorization: `Bearer ${token}` }
      });
      expect(pollRes.statusCode).toBe(200);
      expect(pollRes.json().estimatedRemainingSec).toBeGreaterThan(0);

      // Mark failed and retry
      await deps.repos!.jobs.updateProgress(jobId, {
        status: "failed",
        errorMessage: "Koneksi Drive terputus"
      });

      const retryRes = await app.inject({
        method: "POST",
        url: `/jobs/${jobId}/retry`,
        headers: { authorization: `Bearer ${token}` }
      });
      expect(retryRes.statusCode).toBe(202);
      const retriedJobId = retryRes.json().job.id as string;
      const retriedEnqueued = deps.enqueued.find(
        (e) => e.jobId === retriedJobId
      );
      expect(retriedEnqueued?.data?.driveFileId).toBe("driveJob123");

      // Mark completed and read SSE endpoint
      await deps.repos!.jobs.updateProgress(retriedJobId, {
        status: "completed",
        progress: 100
      });

      const sseRes = await app.inject({
        method: "GET",
        url: `/jobs/${retriedJobId}/events`,
        headers: { authorization: `Bearer ${token}` }
      });
      expect(sseRes.statusCode).toBe(200);
      expect(sseRes.headers["content-type"]).toContain("text/event-stream");
      expect(sseRes.body).toContain('"status":"completed"');
    } finally {
      await app.close();
    }
  });
});
