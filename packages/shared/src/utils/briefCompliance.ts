import type { BriefRules } from "../types.js";

export interface BriefRuleCheckItem {
  rule: string;
  passed: boolean;
  detail: string;
  suggestion: string | null;
}

export function evaluateDeterministicBriefRules(input: {
  rules: BriefRules;
  durationSec: number;
  transcriptText: string;
  caption: string;
  hashtags: string[];
  sourceChannelText?: string;
}): BriefRuleCheckItem[] {
  const results: BriefRuleCheckItem[] = [];
  const { rules } = input;

  // 1. Duration check
  const durOk =
    input.durationSec >= rules.durasi_min && input.durationSec <= rules.durasi_max;
  results.push({
    rule: `Durasi ${rules.durasi_min}-${rules.durasi_max} detik`,
    passed: durOk,
    detail: `Durasi klip saat ini ${Math.round(input.durationSec)} detik.`,
    suggestion: durOk
      ? null
      : `Sesuaikan trim agar berada di antara ${rules.durasi_min} dan ${rules.durasi_max} detik.`
  });

  // 2. Mandatory hashtags
  if (rules.hashtag_wajib.length > 0) {
    const normalizedTags = new Set(
      input.hashtags.map((h) => h.toLowerCase().trim())
    );
    const missing = rules.hashtag_wajib.filter(
      (req) => !normalizedTags.has(req.toLowerCase().trim())
    );
    results.push({
      rule: "Hashtag wajib",
      passed: missing.length === 0,
      detail:
        missing.length === 0
          ? "Semua hashtag wajib tersedia."
          : `Hashtag belum ada: ${missing.join(", ")}`,
      suggestion:
        missing.length === 0
          ? null
          : `Tambahkan hashtag wajib: ${missing.join(" ")}`
    });
  }

  // 3. Mandatory mentions
  if (rules.mention_wajib.length > 0) {
    const combined = `${input.caption} ${input.hashtags.join(" ")}`.toLowerCase();
    const missing = rules.mention_wajib.filter(
      (m) => !combined.includes(m.toLowerCase().trim())
    );
    results.push({
      rule: "Mention wajib",
      passed: missing.length === 0,
      detail:
        missing.length === 0
          ? "Semua mention wajib tercantum."
          : `Mention belum ada: ${missing.join(", ")}`,
      suggestion:
        missing.length === 0
          ? null
          : `Sertakan mention: ${missing.join(" ")}`
    });
  }

  // 4. Forbidden words
  if (rules.kata_terlarang.length > 0) {
    const haystack = `${input.transcriptText} ${input.caption}`.toLowerCase();
    const found = rules.kata_terlarang.filter((w) =>
      haystack.includes(w.toLowerCase().trim())
    );
    results.push({
      rule: "Bebas kata terlarang",
      passed: found.length === 0,
      detail:
        found.length === 0
          ? "Tidak ditemukan kata terlarang."
          : `Ditemukan kata terlarang: ${found.join(", ")}`,
      suggestion:
        found.length === 0
          ? null
          : "Sensor/hapus kata terlarang pada subtitle dan caption."
    });
  }

  // 5. Mandatory source channel
  if (rules.sumber_wajib) {
    const srcOk = Boolean(
      input.sourceChannelText
        ?.toLowerCase()
        .includes(rules.sumber_wajib.toLowerCase().trim())
    );
    results.push({
      rule: `Sumber wajib: ${rules.sumber_wajib}`,
      passed: srcOk,
      detail: srcOk
        ? "Watermark sumber video sesuai brief."
        : "Teks sumber video belum sesuai ketentuan brief.",
      suggestion: srcOk
        ? null
        : `Atur sumber video menjadi "${rules.sumber_wajib}".`
    });
  }

  return results;
}
