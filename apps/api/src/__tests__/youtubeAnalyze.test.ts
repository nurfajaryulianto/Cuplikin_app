import { describe, expect, it } from "vitest";
import { buildApp } from "../app.js";
import { createTestAppDeps } from "./testHelpers.js";

describe("YouTube Official URL Analysis & Attach Source", () => {
  it("creates youtube_analysis project, blocks render until source attached, then attaches Drive/Upload", async () => {
    const deps = createTestAppDeps();
    const app = await buildApp(deps);

    try {
      const reg = await app.inject({
        method: "POST",
        url: "/auth/register",
        payload: {
          name: "YT User",
          email: "yt@example.com",
          password: "password123",
          deviceId: "dev-yt"
        }
      });
      const token = reg.json().tokens.accessToken as string;

      await app.inject({
        method: "PUT",
        url: "/me/gemini-key",
        headers: { authorization: `Bearer ${token}` },
        payload: { apiKey: "AIzaSyValidKeyForYouTubeTest12345" }
      });

      const ytRes = await app.inject({
        method: "POST",
        url: "/projects/youtube-analyze",
        headers: { authorization: `Bearer ${token}` },
        payload: {
          title: "Campaign YouTube Eps 5",
          youtubeUrl: "https://youtu.be/9hE5-98ZeCg",
          consentAccepted: true
        }
      });
      expect(ytRes.statusCode).toBe(201);
      const projectId = ytRes.json().project.id as string;
      expect(ytRes.json().project.sourceUri).toBe(
        "https://www.youtube.com/watch?v=9hE5-98ZeCg"
      );

      // Complete initial analyze job & add curated moment
      const jobs = await deps.repos!.jobs.listByProject(projectId);
      for (const j of jobs) {
        await deps.repos!.jobs.updateProgress(j.id, {
          status: "completed",
          progress: 100
        });
      }
      const momentRes = await app.inject({
        method: "POST",
        url: `/projects/${projectId}/moments`,
        headers: { authorization: `Bearer ${token}` },
        payload: { startSec: 15, endSec: 50, headline: "Momen YT" }
      });
      const momentId = momentRes.json().moment.id as string;

      // Render before attaching source MP4 returns 409 SOURCE_VIDEO_REQUIRED
      const renderBlocked = await app.inject({
        method: "POST",
        url: `/projects/${projectId}/render`,
        headers: { authorization: `Bearer ${token}` },
        payload: { momentIds: [momentId], framing: "blur" }
      });
      expect(renderBlocked.statusCode).toBe(409);
      expect(renderBlocked.json().error).toBe("SOURCE_VIDEO_REQUIRED");

      // Attach Google Drive source to existing project
      const attachDrive = await app.inject({
        method: "POST",
        url: `/projects/${projectId}/attach-source`,
        headers: { authorization: `Bearer ${token}` },
        payload: {
          sourceType: "drive",
          driveUrl: "https://drive.google.com/file/d/driveAttach123/view"
        }
      });
      expect(attachDrive.statusCode).toBe(200);
      expect(attachDrive.json().project.sourceType).toBe("drive");
      expect(deps.enqueued.some((e) => e.data?.preserveMoments === true)).toBe(
        true
      );
    } finally {
      await app.close();
    }
  });
});
