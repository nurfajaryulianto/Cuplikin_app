import { GoogleGenAI, Type } from "@google/genai";
import {
  LIMITS,
  RegenerateCopySchema,
  type TranscriptWord
} from "@cuplikin/shared";
import type { ApiEnv } from "../config/env.js";
import type { AiCredentialRepository } from "../repositories/interfaces.js";
import { decryptApiKey } from "./crypto.js";

export interface GeneratedClipCopy {
  headline: string;
  caption: string;
  hashtags: string[];
}

export interface GeminiCopyService {
  regenerateMomentCopy(input: {
    userId: string;
    transcriptExcerpt: string;
    niche?: string;
    currentHeadline?: string;
  }): Promise<GeneratedClipCopy>;
}

export async function resolveApiGeminiKey(
  userId: string,
  creds: AiCredentialRepository,
  env: Pick<ApiEnv, "ENCRYPTION_KEY" | "GEMINI_API_KEY" | "ALLOW_SERVER_GEMINI_FALLBACK">
): Promise<string> {
  const userCred = await creds.getByUser(userId, "gemini");
  if (userCred) {
    return decryptApiKey(userCred, env.ENCRYPTION_KEY);
  }
  if (env.ALLOW_SERVER_GEMINI_FALLBACK && env.GEMINI_API_KEY) {
    return env.GEMINI_API_KEY;
  }
  throw new Error(
    "Gemini API Key belum diatur. Tambahkan key di menu Pengaturan."
  );
}

export function extractTranscriptExcerpt(
  words: TranscriptWord[],
  startSec: number,
  endSec: number
): string {
  const slice = words.filter((w) => w.end >= startSec && w.start <= endSec);
  return slice.map((w) => w.word).join(" ");
}

export class GoogleGeminiCopyService implements GeminiCopyService {
  constructor(
    private readonly env: ApiEnv,
    private readonly creds: AiCredentialRepository
  ) {}

  async regenerateMomentCopy(input: {
    userId: string;
    transcriptExcerpt: string;
    niche?: string;
    currentHeadline?: string;
  }): Promise<GeneratedClipCopy> {
    const apiKey = await resolveApiGeminiKey(input.userId, this.creds, this.env);
    const ai = new GoogleGenAI({ apiKey });

    const prompt = [
      "Buat ulang headline hook, caption, dan hashtag untuk klip pendek TikTok/Reels/Shorts.",
      input.niche ? `Niche akun: ${input.niche}.` : "",
      input.currentHeadline
        ? `Headline sebelumnya (buat variasi baru lebih kuat): ${input.currentHeadline}.`
        : "",
      `Transkrip klip:\n${input.transcriptExcerpt || "(potongan video manual)"}`
    ]
      .filter(Boolean)
      .join("\n\n");

    const response = await Promise.race([
      ai.models.generateContent({
        model: this.env.GEMINI_MODEL,
        contents: prompt,
        config: {
          systemInstruction:
            "Kamu editor konten short-form Indonesia. Buat headline maks 12 kata (bahasa gaul sopan, bikin penasaran), caption maks 3 kalimat, dan 5-8 hashtag relevan. Jangan mengarang fakta di luar transkrip.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              headline: { type: Type.STRING },
              caption: { type: Type.STRING },
              hashtags: { type: Type.ARRAY, items: { type: Type.STRING } }
            },
            required: ["headline", "caption", "hashtags"]
          }
        }
      }),
      new Promise<never>((_, reject) =>
        setTimeout(
          () => reject(new Error("Timeout regenerasi Gemini 60 detik")),
          LIMITS.GEMINI_SHORT_CALL_TIMEOUT_MS
        )
      )
    ]);

    const raw = response.text ?? "{}";
    return RegenerateCopySchema.parse(JSON.parse(raw));
  }
}
