import { describe, expect, it } from "vitest";
import { evaluateDeterministicBriefRules } from "../index.js";

describe("Brief Compliance Evaluator", () => {
  it("flags missing hashtags, forbidden words, and source mismatch", () => {
    const items = evaluateDeterministicBriefRules({
      rules: {
        durasi_min: 15,
        durasi_max: 60,
        rasio: "9:16",
        teks_wajib: ["Promo"],
        hashtag_wajib: ["#WajibClip"],
        mention_wajib: ["@BrandResmi"],
        kata_terlarang: ["kasar"],
        sumber_wajib: "Channel Resmi",
        catatan_lain: null
      },
      durationSec: 45,
      transcriptText: "Ini ada kata kasar di tengah video",
      caption: "Tonton sampai selesai",
      hashtags: ["#fyp"],
      sourceChannelText: "Channel Lain"
    });

    const failed = items.filter((i) => !i.passed);
    expect(failed.length).toBe(4);
    expect(items.find((i) => i.rule.startsWith("Durasi"))?.passed).toBe(true);
  });
});
