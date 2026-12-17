import { describe, expect, it } from "vitest";
import {
  buildSentenceSegments,
  computeChunkRanges,
  deduplicateOverlappingMoments,
  redistributeWordTimestamps,
  snapMomentToSentenceBoundaries,
  type GeminiMoment,
  type TranscriptWord
} from "../index.js";

describe("Transcript & Moment utilities", () => {
  it("computes overlapping chunks for 30+ minute audio", () => {
    const chunks = computeChunkRanges(1800, 900, 45);
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    expect(chunks[0]).toEqual({ index: 0, startSec: 0, endSec: 900 });
    expect(chunks[1]?.startSec).toBe(855);
    expect(chunks[chunks.length - 1]?.endSec).toBe(1800);
  });

  it("groups words into sentences and snaps moment boundaries without cutting mid-sentence", () => {
    const words: TranscriptWord[] = [
      { word: "Halo", start: 0, end: 0.5, speaker: "S1" },
      { word: "semua.", start: 0.5, end: 1.1, speaker: "S1" },
      { word: "Ini", start: 2.0, end: 2.4, speaker: "S1" },
      { word: "rahasia", start: 2.4, end: 3.0, speaker: "S1" },
      { word: "terbesar.", start: 3.0, end: 4.0, speaker: "S1" },
      { word: "Coba", start: 4.5, end: 5.0, speaker: "S1" },
      { word: "perhatikan.", start: 5.0, end: 22.0, speaker: "S1" }
    ];

    const sentences = buildSentenceSegments(words);
    expect(sentences).toHaveLength(3);

    const rawMoment: GeminiMoment = {
      start_sec: 1.8,
      end_sec: 21.5,
      headline: "Rahasia Terbesar Clipper",
      caption: "Tonton sampai habis.",
      hashtags: ["#clip", "#tips", "#fyp", "#indo", "#shorts"],
      viral_score: 90,
      reason: "Hook kuat."
    };

    const snapped = snapMomentToSentenceBoundaries(rawMoment, sentences, 15, 90);
    expect(snapped.start_sec).toBe(2);
    expect(snapped.end_sec).toBe(22);
  });

  it("deduplicates overlapping moments keeping higher viral_score", () => {
    const moments: GeminiMoment[] = [
      {
        start_sec: 10,
        end_sec: 40,
        headline: "Momen Lemah",
        caption: "Cap 1",
        hashtags: ["#a", "#b", "#c", "#d", "#e"],
        viral_score: 70,
        reason: "Ok"
      },
      {
        start_sec: 15,
        end_sec: 45,
        headline: "Momen Kuat",
        caption: "Cap 2",
        hashtags: ["#a", "#b", "#c", "#d", "#e"],
        viral_score: 95,
        reason: "Bagus"
      },
      {
        start_sec: 60,
        end_sec: 90,
        headline: "Momen Terpisah",
        caption: "Cap 3",
        hashtags: ["#a", "#b", "#c", "#d", "#e"],
        viral_score: 80,
        reason: "Jelas"
      }
    ];

    const kept = deduplicateOverlappingMoments(moments, 0.1, 10);
    expect(kept).toHaveLength(2);
    expect(kept.map((m) => m.headline)).toEqual(["Momen Kuat", "Momen Terpisah"]);
  });

  it("redistributes word timestamps proportionally after subtitle text edit", () => {
    const original: TranscriptWord[] = [
      { word: "Salah", start: 10, end: 11 },
      { word: "dengar", start: 11, end: 12 }
    ];
    const updated = redistributeWordTimestamps(original, "Benar sekali sekarang");
    expect(updated).toHaveLength(3);
    expect(updated[0]?.start).toBe(10);
    expect(updated[2]?.end).toBe(12);
  });
});
