import { describe, expect, it } from "vitest";
import { evaluateDeterministicBriefRules } from "@cuplikin/shared";
import { buildApp } from "../app.js";
import { createTestAppDeps } from "./testHelpers.js";

describe("Fase 5: Styles, Brand Kit Profiles & Brief Mode (F5 + F9)", () => {
  it("manages custom styles (max 10) and blocks editing system styles", async () => {
    const deps = createTestAppDeps();
    const app = await buildApp(deps);

    try {
      const reg = await app.inject({
        method: "POST",
        url: "/auth/register",
        payload: {
          name: "Style User",
          email: "style@example.com",
          password: "password123",
          deviceId: "dev-st"
        }
      });
      const token = reg.json().tokens.accessToken as string;

      const listRes = await app.inject({
        method: "GET",
        url: "/styles",
        headers: { authorization: `Bearer ${token}` }
      });
      expect(listRes.statusCode).toBe(200);
      expect(listRes.json().styles.length).toBeGreaterThanOrEqual(1);

      // Protect built-in system style
      const sysId = listRes.json().styles[0].id as string;
      const patchSys = await app.inject({
        method: "PATCH",
        url: `/styles/${sysId}`,
        headers: { authorization: `Bearer ${token}` },
        payload: { name: "Hack System" }
      });
      expect(patchSys.statusCode).toBe(403);

      // Create custom style
      const createRes = await app.inject({
        method: "POST",
        url: "/styles",
        headers: { authorization: `Bearer ${token}` },
        payload: {
          name: "Gaya Podcast Emas",
          config: {
            subtitleStyle: "karaoke_2_line",
            fontFamily: "Inter",
            fontSize: 48,
            primaryColor: "#FFFFFF",
            highlightColor: "#FACC15",
            backgroundColor: "#0B0F17",
            subtitlePosition: "bottom",
            headlineMode: "intro_4s",
            emojiEnabled: true,
            profanityFilterEnabled: false
          }
        }
      });
      expect(createRes.statusCode).toBe(201);
      const customId = createRes.json().style.id as string;

      const delRes = await app.inject({
        method: "DELETE",
        url: `/styles/${customId}`,
        headers: { authorization: `Bearer ${token}` }
      });
      expect(delRes.statusCode).toBe(200);
    } finally {
      await app.close();
    }
  });

  it("creates brand kit profile, applies to project, extracts brief, and checks clip compliance", async () => {
    const deps = createTestAppDeps({
      briefAi: {
        async extractBriefRules() {
          return {
            durasi_min: 20,
            durasi_max: 60,
            rasio: "9:16",
            teks_wajib: ["Promo Spesial"],
            hashtag_wajib: ["#WajibBrand"],
            mention_wajib: ["@BrandOfficial"],
            kata_terlarang: ["kasar"],
            sumber_wajib: "Podcast Resmi",
            catatan_lain: null
          };
        },
        async checkClipCompliance(input) {
          return evaluateDeterministicBriefRules({
            rules: input.rules,
            durationSec: input.durationSec,
            transcriptText: input.transcriptText,
            caption: input.caption,
            hashtags: input.hashtags,
            sourceChannelText: input.sourceChannelText
          });
        }
      }
    });
    const app = await buildApp(deps);

    try {
      const reg = await app.inject({
        method: "POST",
        url: "/auth/register",
        payload: {
          name: "Brand User",
          email: "brand@example.com",
          password: "password123",
          deviceId: "dev-br"
        }
      });
      const token = reg.json().tokens.accessToken as string;

      // Create profile
      const profRes = await app.inject({
        method: "POST",
        url: "/profiles",
        headers: { authorization: `Bearer ${token}` },
        payload: {
          name: "Akun Bisnis",
          niche: "Bisnis & Keuangan",
          handles: { tiktok: "@bisnisindo" },
          brandKit: {
            watermark: "@bisnisindo",
            defaultSource: "Podcast Resmi"
          },
          defaultStyleId: "00000000-0000-0000-0000-000000000001",
          defaultHashtags: ["#bisnis"]
        }
      });
      expect(profRes.statusCode).toBe(201);
      const profileId = profRes.json().profile.id as string;

      // Create project and assign profile
      const projRes = await app.inject({
        method: "POST",
        url: "/projects",
        headers: { authorization: `Bearer ${token}` },
        payload: {
          title: "Proyek Brief",
          driveUrl: "https://drive.google.com/file/d/driveBrief123/view",
          consentAccepted: true
        }
      });
      const projectId = projRes.json().project.id as string;

      const assignRes = await app.inject({
        method: "PATCH",
        url: `/projects/${projectId}/profile`,
        headers: { authorization: `Bearer ${token}` },
        payload: { profileId }
      });
      expect(assignRes.statusCode).toBe(200);
      expect(assignRes.json().appliedDefaults.brandKit.watermark).toBe(
        "@bisnisindo"
      );

      // Add a moment to check compliance against brief
      await app.inject({
        method: "POST",
        url: `/projects/${projectId}/moments`,
        headers: { authorization: `Bearer ${token}` },
        payload: {
          startSec: 10,
          endSec: 45,
          headline: "Promo Spesial Bisnis"
        }
      });

      // Extract brief (Panggilan 2)
      const briefRes = await app.inject({
        method: "POST",
        url: "/briefs",
        headers: { authorization: `Bearer ${token}` },
        payload: {
          projectId,
          rawText:
            "Durasi 20-60 detik, wajib hashtag #WajibBrand, mention @BrandOfficial, sumber Podcast Resmi."
        }
      });
      expect(briefRes.statusCode).toBe(201);
      const briefId = briefRes.json().brief.id as string;

      // Update brief rule
      const patchBrief = await app.inject({
        method: "PATCH",
        url: `/briefs/${briefId}`,
        headers: { authorization: `Bearer ${token}` },
        payload: {
          ...briefRes.json().brief.rules,
          durasi_max: 75
        }
      });
      expect(patchBrief.statusCode).toBe(200);
      expect(patchBrief.json().brief.rules.durasi_max).toBe(75);

      // Check compliance (Panggilan 3)
      const checkRes = await app.inject({
        method: "POST",
        url: `/briefs/${briefId}/check`,
        headers: { authorization: `Bearer ${token}` }
      });
      expect(checkRes.statusCode).toBe(200);
      expect(checkRes.json().checkResults).toHaveLength(1);
    } finally {
      await app.close();
    }
  });
});
