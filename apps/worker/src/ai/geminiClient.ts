import { GoogleGenAI, Type } from "@google/genai";
import {
  GeminiMomentsResponseSchema,
  LIMITS,
  type GeminiMoment,
  type SentenceSegment
} from "@cuplikin/shared";
import type pino from "pino";

export function parseGeminiMomentsJson(rawText: string): GeminiMoment[] {
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "");
  const json = JSON.parse(cleaned) as unknown;
  const parsed = GeminiMomentsResponseSchema.parse(json);
  return parsed.moments;
}

export function buildMomentSelectionSystemPrompt(
  minSec: number,
  maxSec: number,
  niche?: string
): string {
  const nicheHint = niche
    ? ` Sesuaikan gaya headline, caption, dan hashtag untuk niche akun: ${niche}.`
    : "";
  return (
    `Kamu adalah editor konten short-form untuk TikTok/Reels/Shorts. Dari transkrip berikut, pilih momen yang paling berpotensi viral: hook kuat di 3 detik pertama, punya konflik/opini/fakta mengejutkan/cerita lengkap, bisa dipahami tanpa konteks video penuh. Batasan: durasi ${minSec}-${maxSec} detik, mulai dan berakhir di batas kalimat, tidak tumpang tindih. Untuk tiap momen berikan: start_sec, end_sec, headline (maks 12 kata, bahasa gaul sopan, bikin penasaran), caption (maks 3 kalimat), hashtags (5-8), viral_score (0-100), reason (1 kalimat). Jangan mengarang isi yang tidak ada di transkrip.${nicheHint}`
  );
}

export function formatSentencesForPrompt(sentences: SentenceSegment[]): string {
  return sentences
    .map(
      (s) =>
        `[${s.startSec.toFixed(1)}s - ${s.endSec.toFixed(1)}s]${
          s.speaker ? ` (${s.speaker})` : ""
        }: ${s.text}`
    )
    .join("\n");
}

export interface SelectMomentsOptions {
  apiKey: string;
  model: string;
  sentences: SentenceSegment[];
  durationSec: number;
  language: string;
  minDurationSec: number;
  maxDurationSec: number;
  targetCount: number;
  niche?: string;
  proxyVideoPath?: string;
  logger?: pino.Logger;
  jobId?: string;
}

export async function selectMomentsWithGemini(
  opts: SelectMomentsOptions
): Promise<GeminiMoment[]> {
  const ai = new GoogleGenAI({ apiKey: opts.apiKey });
  const systemInstruction = buildMomentSelectionSystemPrompt(
    opts.minDurationSec,
    opts.maxDurationSec,
    opts.niche
  );

  const formattedTranscript = formatSentencesForPrompt(opts.sentences);
  const promptText = [
    `Bahasa video: ${opts.language}`,
    `Durasi segmen: ${Math.round(opts.durationSec)} detik`,
    `Target jumlah kandidat: ${opts.targetCount}`,
    `Transkrip ber-timestamp per kalimat:\n${formattedTranscript}`
  ].join("\n\n");

  const parts: Array<string | { fileData: { fileUri: string; mimeType: string } }> =
    [promptText];

  if (opts.proxyVideoPath && opts.durationSec < 3600) {
    const uploaded = await ai.files.upload({
      file: opts.proxyVideoPath,
      config: { mimeType: "video/mp4" }
    });
    if (uploaded.uri) {
      parts.unshift({
        fileData: {
          fileUri: uploaded.uri,
          mimeType: uploaded.mimeType ?? "video/mp4"
        }
      });
    }
  }

  let lastError: unknown = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const response = await Promise.race([
        ai.models.generateContent({
          model: opts.model,
          contents: parts,
          config: {
            systemInstruction,
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                moments: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      start_sec: { type: Type.NUMBER },
                      end_sec: { type: Type.NUMBER },
                      headline: { type: Type.STRING },
                      caption: { type: Type.STRING },
                      hashtags: {
                        type: Type.ARRAY,
                        items: { type: Type.STRING }
                      },
                      viral_score: { type: Type.NUMBER },
                      reason: { type: Type.STRING }
                    },
                    required: [
                      "start_sec",
                      "end_sec",
                      "headline",
                      "caption",
                      "hashtags",
                      "viral_score",
                      "reason"
                    ]
                  }
                }
              },
              required: ["moments"]
            }
          }
        }),
        new Promise<never>((_, reject) =>
          setTimeout(
            () => reject(new Error("Timeout analisis Gemini 120 detik")),
            LIMITS.GEMINI_ANALYSIS_TIMEOUT_MS
          )
        )
      ]);

      opts.logger?.info(
        {
          jobId: opts.jobId,
          model: opts.model,
          usage: response.usageMetadata
        },
        "Gemini token usage tercatat"
      );

      return parseGeminiMomentsJson(response.text ?? "{}");
    } catch (err) {
      lastError = err;
      opts.logger?.warn(
        { jobId: opts.jobId, attempt },
        "Output Gemini invalid atau timeout, mencoba ulang"
      );
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Gagal memilih momen via Gemini");
}
