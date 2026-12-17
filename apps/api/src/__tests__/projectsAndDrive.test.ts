import { describe, expect, it } from "vitest";
import { buildApp } from "../app.js";
import { extractGoogleDriveFileId } from "../services/drive.js";
import { createTestAppDeps } from "./testHelpers.js";

describe("Video Input & Project History", () => {
  it("extracts Google Drive file IDs from supported share links", () => {
    expect(
      extractGoogleDriveFileId(
        "https://drive.google.com/file/d/1AbCDefGhIJkLmNoPqRsTuVwXyZ/view?usp=sharing"
      )
    ).toBe("1AbCDefGhIJkLmNoPqRsTuVwXyZ");

    expect(
      extractGoogleDriveFileId("https://drive.google.com/open?id=file_12345")
    ).toBe("file_12345");
  });

  it("handles resumable upload init/complete, Drive import, and project deletion", async () => {
    const deps = createTestAppDeps();
    const app = await buildApp(deps);

    try {
      const regRes = await app.inject({
        method: "POST",
        url: "/auth/register",
        payload: {
          name: "Video User",
          email: "video@example.com",
          password: "password123",
          deviceId: "dev-vid"
        }
      });
      const token = regRes.json().tokens.accessToken as string;

      // Reject missing consent
      const noConsent = await app.inject({
        method: "POST",
        url: "/uploads/init",
        headers: { authorization: `Bearer ${token}` },
        payload: {
          title: "Tanpa Izin",
          mimeType: "video/mp4",
          sizeBytes: 1024000,
          durationSec: 120,
          consentAccepted: false
        }
      });
      expect(noConsent.statusCode).toBe(400);

      // Init upload
      const initRes = await app.inject({
        method: "POST",
        url: "/uploads/init",
        headers: { authorization: `Bearer ${token}` },
        payload: {
          title: "Podcast Mingguan",
          mimeType: "video/mp4",
          sizeBytes: 5_000_000,
          durationSec: 1800,
          consentAccepted: true
        }
      });
      expect(initRes.statusCode).toBe(201);
      const { projectId, uploadUrl } = initRes.json();
      expect(uploadUrl).toContain("storage.googleapis.com");

      // Complete upload
      const completeRes = await app.inject({
        method: "POST",
        url: "/uploads/complete",
        headers: { authorization: `Bearer ${token}` },
        payload: { projectId }
      });
      expect(completeRes.statusCode).toBe(200);
      expect(deps.enqueued).toHaveLength(1);
      expect(deps.enqueued[0]?.type).toBe("ingest");

      // Create from Google Drive
      const driveRes = await app.inject({
        method: "POST",
        url: "/projects",
        headers: { authorization: `Bearer ${token}` },
        payload: {
          title: "Webinar Drive",
          driveUrl:
            "https://drive.google.com/file/d/driveFileId999/view?usp=sharing",
          consentAccepted: true
        }
      });
      expect(driveRes.statusCode).toBe(201);
      expect(deps.enqueued).toHaveLength(2);

      // List & Delete
      const listRes = await app.inject({
        method: "GET",
        url: "/projects",
        headers: { authorization: `Bearer ${token}` }
      });
      expect(listRes.statusCode).toBe(200);
      expect(listRes.json().projects).toHaveLength(2);

      const delRes = await app.inject({
        method: "DELETE",
        url: `/projects/${projectId}`,
        headers: { authorization: `Bearer ${token}` }
      });
      expect(delRes.statusCode).toBe(200);
    } finally {
      await app.close();
    }
  });
});
