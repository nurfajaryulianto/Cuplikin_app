import { describe, expect, it } from "vitest";
import { buildApp } from "../app.js";
import { createTestAppDeps } from "./testHelpers.js";

describe("Render, Preview, Subtitle Edit & Clip Download API", () => {
  it("handles preview, subtitle transcript edit, batch render enqueue, and clip download", async () => {
    const deps = createTestAppDeps();
    const app = await buildApp(deps);

    try {
      const reg = await app.inject({
        method: "POST",
        url: "/auth/register",
        payload: {
          name: "Render User",
          email: "render@example.com",
          password: "password123",
          deviceId: "dev-ren"
        }
      });
      const token = reg.json().tokens.accessToken as string;

      const projRes = await app.inject({
        method: "POST",
        url: "/projects",
        headers: { authorization: `Bearer ${token}` },
        payload: {
          title: "Video Render",
          driveUrl: "https://drive.google.com/file/d/driveRen123/view",
          consentAccepted: true
        }
      });
      const projectId = projRes.json().project.id as string;

      // Mark initial ingest job completed and seed proxy + transcript + moment
      const jobs = await deps.repos!.jobs.listByProject(projectId);
      for (const j of jobs) {
        await deps.repos!.jobs.updateProgress(j.id, {
          status: "completed",
          progress: 100
        });
      }
      await deps.repos!.projects.updateStatusAndSource(projectId, {
        proxyUri: "gs://cuplikin-media-test/proxy360p.mp4"
      });
      await deps.repos!.transcripts.upsert(
        projectId,
        [
          { word: "Salah", start: 10, end: 11 },
          { word: "ketik", start: 11, end: 12 }
        ],
        "Salah ketik"
      );

      const momentRes = await app.inject({
        method: "POST",
        url: `/projects/${projectId}/moments`,
        headers: { authorization: `Bearer ${token}` },
        payload: { startSec: 10, endSec: 40, headline: "Klip Uji Render" }
      });
      const momentId = momentRes.json().moment.id as string;

      // Preview endpoint returns proxy signed URL & segment words
      const prevRes = await app.inject({
        method: "POST",
        url: `/projects/${projectId}/preview`,
        headers: { authorization: `Bearer ${token}` },
        payload: { momentId }
      });
      expect(prevRes.statusCode).toBe(200);
      expect(prevRes.json().isProxyReady).toBe(true);
      expect(prevRes.json().words).toHaveLength(2);

      // Edit subtitle text -> redistributes timestamps
      const editSubRes = await app.inject({
        method: "PATCH",
        url: `/projects/${projectId}/transcript`,
        headers: { authorization: `Bearer ${token}` },
        payload: {
          startSec: 10,
          endSec: 12,
          editedText: "Teks subtitle sudah benar"
        }
      });
      expect(editSubRes.statusCode).toBe(200);
      expect(editSubRes.json().words).toHaveLength(4);

      // Trigger render
      const renderRes = await app.inject({
        method: "POST",
        url: `/projects/${projectId}/render`,
        headers: { authorization: `Bearer ${token}` },
        payload: {
          momentIds: [momentId],
          framing: "face_follow",
          watermarkText: "@cuplikin",
          sourceChannelText: "Channel Asli"
        }
      });
      expect(renderRes.statusCode).toBe(202);
      const clipId = renderRes.json().clips[0].id as string;

      // Before worker completes -> 409
      const notReady = await app.inject({
        method: "GET",
        url: `/clips/${clipId}/download`,
        headers: { authorization: `Bearer ${token}` }
      });
      expect(notReady.statusCode).toBe(409);

      // Simulate worker completion
      await deps.repos!.clips.updateStatus(clipId, {
        status: "completed",
        outputUri: "gs://cuplikin-media-test/clip.mp4",
        durationSec: 30
      });

      const clipDetail = await app.inject({
        method: "GET",
        url: `/clips/${clipId}`,
        headers: { authorization: `Bearer ${token}` }
      });
      expect(clipDetail.statusCode).toBe(200);
      expect(clipDetail.json().captions.tiktok).toBeDefined();

      const dlRes = await app.inject({
        method: "GET",
        url: `/clips/${clipId}/download`,
        headers: { authorization: `Bearer ${token}` }
      });
      expect(dlRes.statusCode).toBe(200);
      expect(dlRes.json().downloadUrl).toContain("storage.googleapis.com");
    } finally {
      await app.close();
    }
  });
});
