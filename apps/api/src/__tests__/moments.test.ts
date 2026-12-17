import { describe, expect, it } from "vitest";
import { buildApp } from "../app.js";
import { createTestAppDeps } from "./testHelpers.js";

describe("Moments API (F3 + F4 + Regenerate)", () => {
  it("analyzes project, creates manual moment with autoHeadline, edits, and regenerates", async () => {
    const deps = createTestAppDeps({
      geminiCopy: {
        async regenerateMomentCopy(input) {
          return {
            headline: input.currentHeadline
              ? "Versi Baru Headline Viral"
              : "Headline Otomatis Klip Manual",
            caption: "Caption baru siap tempel untuk TikTok dan Reels.",
            hashtags: ["#cuplikin", "#clipper", "#podcast", "#fyp", "#indo"]
          };
        }
      }
    });
    const app = await buildApp(deps);

    try {
      const reg = await app.inject({
        method: "POST",
        url: "/auth/register",
        payload: {
          name: "AI User",
          email: "ai@example.com",
          password: "password123",
          deviceId: "dev-ai"
        }
      });
      const token = reg.json().tokens.accessToken as string;

      // Save BYOK Gemini key first
      await app.inject({
        method: "PUT",
        url: "/me/gemini-key",
        headers: { authorization: `Bearer ${token}` },
        payload: { apiKey: "AIzaSyValidTestKey1234567890" }
      });

      // Create project via Drive
      const projRes = await app.inject({
        method: "POST",
        url: "/projects",
        headers: { authorization: `Bearer ${token}` },
        payload: {
          title: "Podcast 30 Menit",
          driveUrl: "https://drive.google.com/file/d/driveTest123/view",
          consentAccepted: true
        }
      });
      const projectId = projRes.json().project.id as string;

      // Complete earlier ingest job in mock repo so concurrency limit (<2) allows analyze
      const existingJobs = await deps.repos!.jobs.listByProject(projectId);
      for (const j of existingJobs) {
        await deps.repos!.jobs.updateProgress(j.id, {
          status: "completed",
          progress: 100
        });
      }

      // Trigger Auto Klip AI
      const analyzeRes = await app.inject({
        method: "POST",
        url: `/projects/${projectId}/analyze`,
        headers: { authorization: `Bearer ${token}` },
        payload: { minDurationSec: 20, maxDurationSec: 60, targetCount: 8 }
      });
      expect(analyzeRes.statusCode).toBe(202);
      expect(
        deps.enqueued.some((e) => e.type === "analyze_moments")
      ).toBe(true);

      // Add manual moment (F4) with autoHeadline
      const manualRes = await app.inject({
        method: "POST",
        url: `/projects/${projectId}/moments`,
        headers: { authorization: `Bearer ${token}` },
        payload: {
          startSec: 120,
          endSec: 165,
          autoHeadline: true
        }
      });
      expect(manualRes.statusCode).toBe(201);
      const momentId = manualRes.json().moment.id as string;
      expect(manualRes.json().moment.headline).toBe(
        "Headline Otomatis Klip Manual"
      );

      // Regenerate headline/caption
      const regenRes = await app.inject({
        method: "POST",
        url: `/moments/${momentId}/regenerate`,
        headers: { authorization: `Bearer ${token}` }
      });
      expect(regenRes.statusCode).toBe(200);
      expect(regenRes.json().moment.headline).toBe("Versi Baru Headline Viral");

      // Patch moment selection & trim
      const patchRes = await app.inject({
        method: "PATCH",
        url: `/moments/${momentId}`,
        headers: { authorization: `Bearer ${token}` },
        payload: { startSec: 122, endSec: 160, selected: true }
      });
      expect(patchRes.statusCode).toBe(200);
      expect(patchRes.json().moment.startSec).toBe(122);
    } finally {
      await app.close();
    }
  });
});
