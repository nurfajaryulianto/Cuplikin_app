import { describe, expect, it } from "vitest";
import {
  buildMomentSelectionSystemPrompt,
  buildYouTubeMomentPrompt,
  parseGeminiMomentsJson
} from "../ai/geminiClient.js";
import {
  extractWordsFromBatchRecognizeResponse,
  extractWordsFromSttResponse,
  mergeChunkTranscriptWords
} from "../ai/sttClient.js";
import {
  buildExtractAudioArgs,
  buildProxy360pArgs
} from "../ffmpeg/commands.js";

describe("Fase 2 AI Pipeline units", () => {
  it("parses Gemini JSON output even when wrapped in markdown code fences", () => {
    const raw = [
      "```json",
      JSON.stringify({
        moments: [
          {
            start_sec: 120.5,
            end_sec: 162.0,
            headline: "Kesalahan fatal clipper pemula saat pilih hook",
            caption: "Jangan asal potong video tanpa hook di 3 detik pertama.",
            hashtags: ["#clipper", "#tiktok", "#reels", "#shorts", "#edukasi"],
            viral_score: 91,
            reason: "Hook kontradiktif memicu rasa penasaran penonton."
          }
        ]
      }),
      "```"
    ].join("\n");

    const parsed = parseGeminiMomentsJson(raw);
    expect(parsed).toHaveLength(1);
    expect(parsed[0]?.viral_score).toBe(91);
  });

  it("includes niche context and Indonesian prompt constraints", () => {
    const prompt = buildMomentSelectionSystemPrompt(15, 90, "bisnis UMKM");
    expect(prompt).toContain("15-90 detik");
    expect(prompt).toContain("bisnis UMKM");

    const ytPrompt = buildYouTubeMomentPrompt({
      language: "id-ID",
      minDurationSec: 20,
      maxDurationSec: 60,
      targetCount: 8
    });
    expect(ytPrompt).toContain("20-60 detik");
    expect(ytPrompt).toContain("Target jumlah kandidat: 8");
  });

  it("extracts STT word offsets with chunk offset and merges overlapping chunks", () => {
    const chunk1 = extractWordsFromSttResponse(
      {
        results: [
          {
            alternatives: [
              {
                words: [
                  {
                    word: "Mulai",
                    startOffset: { seconds: "10", nanos: 500_000_000 },
                    endOffset: { seconds: "11", nanos: 0 },
                    speakerLabel: "1"
                  },
                  {
                    word: "rekam",
                    startOffset: { seconds: "899", nanos: 0 },
                    endOffset: { seconds: "900", nanos: 0 },
                    speakerLabel: "1"
                  }
                ]
              }
            ]
          }
        ]
      },
      0
    );

    const chunk2 = extractWordsFromSttResponse(
      {
        results: [
          {
            alternatives: [
              {
                words: [
                  {
                    word: "rekam",
                    startOffset: { seconds: "44", nanos: 0 },
                    endOffset: { seconds: "45", nanos: 0 },
                    speakerLabel: "1"
                  },
                  {
                    word: "sekarang",
                    startOffset: { seconds: "45", nanos: 200_000_000 },
                    endOffset: { seconds: "46", nanos: 0 },
                    speakerLabel: "2"
                  }
                ]
              }
            ]
          }
        ]
      },
      855
    );

    const merged = mergeChunkTranscriptWords([chunk1, chunk2]);
    expect(merged).toHaveLength(3);
    expect(merged[2]?.word).toBe("sekarang");
    expect(merged[2]?.start).toBe(900.2);
    expect(merged[2]?.speaker).toBe("2");
  });

  it("extracts words from Google STT v2 batchRecognize inlineResult response", () => {
    const gcsUri = "gs://cuplikin-media-test/chunk-0.wav";
    const words = extractWordsFromBatchRecognizeResponse(
      {
        results: {
          [gcsUri]: {
            inlineResult: {
              transcript: {
                results: [
                  {
                    alternatives: [
                      {
                        words: [
                          {
                            word: "Video",
                            startOffset: { seconds: "70", nanos: 0 },
                            endOffset: { seconds: "70", nanos: 500_000_000 },
                            speakerLabel: "1"
                          }
                        ]
                      }
                    ]
                  }
                ]
              }
            }
          }
        }
      },
      gcsUri,
      10
    );

    expect(words).toHaveLength(1);
    expect(words[0]).toEqual({
      word: "Video",
      start: 80,
      end: 80.5,
      speaker: "1"
    });
  });

  it("builds FFmpeg audio extraction and 360p proxy args", () => {
    const audioArgs = buildExtractAudioArgs("in.mp4", "out.wav", 855, 900);
    expect(audioArgs).toContain("-ss");
    expect(audioArgs).toContain("16000");

    const proxyArgs = buildProxy360pArgs("in.mp4", "proxy.mp4");
    expect(proxyArgs).toContain("scale=-2:360");
  });
});
