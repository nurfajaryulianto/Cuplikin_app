import { describe, expect, it } from "vitest";
import {
  BriefRulesSchema,
  GeminiMomentsResponseSchema,
  LIMITS,
  UploadInitSchema
} from "../index.js";

describe("Shared schemas", () => {
  it("validates Gemini moments response output", () => {
    const sample = {
      moments: [
        {
          start_sec: 12.4,
          end_sec: 48.9,
          headline: "Rahasia yang jarang dibahas kreator pemula",
          caption: "Banyak yang fokus alat mahal padahal hook 3 detik pertama jauh lebih penting.",
          hashtags: ["#clipper", "#kontenkreator", "#tips", "#fyp", "#podcast"],
          viral_score: 88,
          reason: "Memiliki hook kontras kuat di awal kalimat dan cerita lengkap."
        }
      ]
    };

    const parsed = GeminiMomentsResponseSchema.parse(sample);
    expect(parsed.moments).toHaveLength(1);
    expect(parsed.moments[0]?.viral_score).toBe(88);
  });

  it("rejects Gemini moment when end_sec <= start_sec", () => {
    const invalid = {
      moments: [
        {
          start_sec: 50,
          end_sec: 45,
          headline: "Judul tidak valid",
          caption: "Isi caption contoh.",
          hashtags: ["#a", "#b", "#c", "#d", "#e"],
          viral_score: 70,
          reason: "Rentang waktu terbalik."
        }
      ]
    };

    expect(() => GeminiMomentsResponseSchema.parse(invalid)).toThrow();
  });

  it("enforces video limits and consent on UploadInitSchema", () => {
    expect(() =>
      UploadInitSchema.parse({
        title: "Podcast Ep 1",
        mimeType: "video/mp4",
        sizeBytes: LIMITS.MAX_VIDEO_SIZE_BYTES + 1,
        durationSec: 600,
        consentAccepted: true
      })
    ).toThrow();

    expect(() =>
      UploadInitSchema.parse({
        title: "Podcast Ep 1",
        mimeType: "video/mp4",
        sizeBytes: 1024,
        durationSec: 600,
        consentAccepted: false
      })
    ).toThrow();
  });

  it("parses brief rules with defaults", () => {
    const brief = BriefRulesSchema.parse({
      hashtag_wajib: ["#Cuplikin"],
      sumber_wajib: "Podcast Nusantara"
    });
    expect(brief.rasio).toBe("9:16");
    expect(brief.durasi_min).toBe(15);
  });
});
