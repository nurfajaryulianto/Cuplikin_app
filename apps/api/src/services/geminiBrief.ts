import { GoogleGenAI, Type } from "@google/genai";
import { z } from "zod";
import {
  BriefRuleCheckItemSchema,
  BriefRulesSchema,
  evaluateDeterministicBriefRules,
  LIMITS,
  type BriefRuleCheckItem,
  type BriefRules
} from "@cuplikin/shared";
import type { ApiEnv } from "../config/env.js";
import type { AiCredentialRepository } from "../repositories/interfaces.js";
import { resolveApiGeminiKey } from "./geminiCopy.js";
import type { StorageService } from "./storage.js";

export interface BriefAiService {
  extractBriefRules(input: {
    userId: string;
    rawText?: string;
    rawFileUri?: string;
  }): Promise<BriefRules>;
  checkClipCompliance(input: {
    userId: string;
    rules: BriefRules;
    durationSec: number;
    transcriptText: string;
    caption: string;
    hashtags: string[];
    sourceChannelText?: string;
  }): Promise<BriefRuleCheckItem[]>;
}

const SemanticCheckResponseSchema = z.object({
  items: z.array(BriefRuleCheckItemSchema)
});

export class GoogleGeminiBriefService implements BriefAiService {
  constructor(
    private readonly env: ApiEnv,
    private readonly creds: AiCredentialRepository,
    private readonly storage: StorageService
  ) {}

  async extractBriefRules(input: {
    userId: string;
    rawText?: string;
    rawFileUri?: string;
  }): Promise<BriefRules> {
    const apiKey = await resolveApiGeminiKey(input.userId, this.creds, this.env);
    const ai = new GoogleGenAI({ apiKey });

    const parts: Array<
      string | { inlineData: { data: string; mimeType: string } }
    > = [
      "Ekstrak aturan program clipper dari brief berikut menjadi JSON terstruktur berbahasa Indonesia."
    ];

    if (input.rawText) {
      parts.push(`Teks Brief:\n${input.rawText}`);
    }

    if (input.rawFileUri) {
      const signedUrl = await this.storage.getSignedReadUrl(
        input.rawFileUri,
        300
      );
      const res = await fetch(signedUrl);
      if (!res.ok) {
        throw new Error("Gagal mengunduh file brief dari penyimpanan");
      }
      const mimeType =
        res.headers.get("content-type") ?? "application/pdf";
      const buf = Buffer.from(await res.arrayBuffer());
      parts.push({
        inlineData: {
          data: buf.toString("base64"),
          mimeType
        }
      });
    }

    const response = await Promise.race([
      ai.models.generateContent({
        model: this.env.GEMINI_MODEL,
        contents: parts,
        config: {
          systemInstruction:
            "Kamu asisten ekstraksi aturan brief clipper. Keluarkan JSON dengan durasi_min (detik), durasi_max (detik), rasio, teks_wajib, hashtag_wajib, mention_wajib, kata_terlarang, sumber_wajib, catatan_lain.",
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              durasi_min: { type: Type.INTEGER },
              durasi_max: { type: Type.INTEGER },
              rasio: { type: Type.STRING },
              teks_wajib: { type: Type.ARRAY, items: { type: Type.STRING } },
              hashtag_wajib: { type: Type.ARRAY, items: { type: Type.STRING } },
              mention_wajib: { type: Type.ARRAY, items: { type: Type.STRING } },
              kata_terlarang: { type: Type.ARRAY, items: { type: Type.STRING } },
              sumber_wajib: { type: Type.STRING, nullable: true },
              catatan_lain: { type: Type.STRING, nullable: true }
            }
          }
        }
      }),
      new Promise<never>((_, reject) =>
        setTimeout(
          () => reject(new Error("Timeout ekstraksi brief 60 detik")),
          LIMITS.GEMINI_SHORT_CALL_TIMEOUT_MS
        )
      )
    ]);

    return BriefRulesSchema.parse(JSON.parse(response.text ?? "{}"));
  }

  async checkClipCompliance(input: {
    userId: string;
    rules: BriefRules;
    durationSec: number;
    transcriptText: string;
    caption: string;
    hashtags: string[];
    sourceChannelText?: string;
  }): Promise<BriefRuleCheckItem[]> {
    const deterministic = evaluateDeterministicBriefRules({
      rules: input.rules,
      durationSec: input.durationSec,
      transcriptText: input.transcriptText,
      caption: input.caption,
      hashtags: input.hashtags,
      sourceChannelText: input.sourceChannelText
    });

    // If brief has teks_wajib or catatan_lain, run Gemini Panggilan 3 semantic check
    if (input.rules.teks_wajib.length === 0 && !input.rules.catatan_lain) {
      return deterministic;
    }

    try {
      const apiKey = await resolveApiGeminiKey(
        input.userId,
        this.creds,
        this.env
      );
      const ai = new GoogleGenAI({ apiKey });
      const prompt = [
        `Aturan brief tambahan:\n- teks_wajib: ${JSON.stringify(
          input.rules.teks_wajib
        )}\n- catatan_lain: ${input.rules.catatan_lain ?? "-"}`,
        `Metadata klip:\n- Durasi: ${input.durationSec}s\n- Transkrip: ${input.transcriptText}\n- Caption: ${input.caption}`
      ].join("\n\n");

      const res = await Promise.race([
        ai.models.generateContent({
          model: this.env.GEMINI_MODEL,
          contents: prompt,
          config: {
            systemInstruction:
              "Periksa kepatuhan teks_wajib dan catatan_lain pada klip. Kembalikan daftar aturan dengan passed (boolean), detail, dan suggestion.",
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                items: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      rule: { type: Type.STRING },
                      passed: { type: Type.BOOLEAN },
                      detail: { type: Type.STRING },
                      suggestion: { type: Type.STRING, nullable: true }
                    },
                    required: ["rule", "passed", "detail"]
                  }
                }
              },
              required: ["items"]
            }
          }
        }),
        new Promise<never>((_, reject) =>
          setTimeout(
            () => reject(new Error("Timeout cek kepatuhan brief")),
            LIMITS.GEMINI_SHORT_CALL_TIMEOUT_MS
          )
        )
      ]);

      const semantic = SemanticCheckResponseSchema.parse(
        JSON.parse(res.text ?? "{}")
      );
      return [...deterministic, ...semantic.items];
    } catch {
      return deterministic;
    }
  }
}
