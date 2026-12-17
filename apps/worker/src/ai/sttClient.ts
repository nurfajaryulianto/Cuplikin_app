import { readFile } from "node:fs/promises";
import { v2 as speechV2 } from "@google-cloud/speech";
import type { TranscriptWord } from "@cuplikin/shared";

interface SttDurationProto {
  seconds?: string | number | null;
  nanos?: number | null;
}

export interface SttWordProto {
  word?: string | null;
  startOffset?: SttDurationProto | null;
  endOffset?: SttDurationProto | null;
  speakerLabel?: string | null;
}

export interface SttResponseLike {
  results?: Array<{
    alternatives?: Array<{
      transcript?: string | null;
      words?: SttWordProto[] | null;
    }> | null;
  }> | null;
}

function durationToSec(d?: SttDurationProto | null): number {
  if (!d) return 0;
  const sec = Number(d.seconds ?? 0);
  const nanos = Number(d.nanos ?? 0);
  return Number((sec + nanos / 1_000_000_000).toFixed(3));
}

export function extractWordsFromSttResponse(
  response: SttResponseLike,
  chunkOffsetSec = 0
): TranscriptWord[] {
  const words: TranscriptWord[] = [];
  for (const result of response.results ?? []) {
    const alt = result.alternatives?.[0];
    if (!alt?.words) continue;
    for (const w of alt.words) {
      const text = (w.word ?? "").trim();
      if (!text) continue;
      words.push({
        word: text,
        start: Number((durationToSec(w.startOffset) + chunkOffsetSec).toFixed(3)),
        end: Number((durationToSec(w.endOffset) + chunkOffsetSec).toFixed(3)),
        speaker: w.speakerLabel ? String(w.speakerLabel) : undefined
      });
    }
  }
  return words;
}

export function mergeChunkTranscriptWords(
  chunks: TranscriptWord[][]
): TranscriptWord[] {
  const merged: TranscriptWord[] = [];
  for (const chunk of chunks) {
    const lastEnd = merged[merged.length - 1]?.end ?? -1;
    for (const word of chunk) {
      if (word.start >= lastEnd - 0.05) {
        merged.push(word);
      }
    }
  }
  return merged;
}

export async function transcribeAudioChunkWithGoogleStt(input: {
  audioFilePath: string;
  projectId: string;
  languageCode: string;
  chunkOffsetSec: number;
}): Promise<TranscriptWord[]> {
  const client = new speechV2.SpeechClient();
  const content = await readFile(input.audioFilePath);

  const [response] = await client.recognize({
    recognizer: `projects/${input.projectId}/locations/global/recognizers/_`,
    config: {
      autoDecodingConfig: {},
      languageCodes:
        input.languageCode === "auto"
          ? ["id-ID", "en-US"]
          : [input.languageCode],
      model: "long",
      features: {
        enableWordTimeOffsets: true,
        diarizationConfig: {
          minSpeakerCount: 1,
          maxSpeakerCount: 4
        }
      }
    },
    content
  });

  return extractWordsFromSttResponse(
    response as SttResponseLike,
    input.chunkOffsetSec
  );
}
