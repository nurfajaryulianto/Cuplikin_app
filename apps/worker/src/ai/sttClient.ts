import { readFile, stat } from "node:fs/promises";
import { v2 as speechV2 } from "@google-cloud/speech";
import type { Storage } from "@google-cloud/storage";
import type { TranscriptWord } from "@cuplikin/shared";

const SYNC_MAX_DURATION_SEC = 55;
const SYNC_MAX_BYTES = 9_000_000;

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

export interface BatchRecognizeResponseLike {
  results?: Record<
    string,
    {
      error?: { message?: string | null; code?: number | null } | null;
      inlineResult?: {
        transcript?: SttResponseLike | null;
      } | null;
    }
  > | null;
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

export function extractWordsFromBatchRecognizeResponse(
  batchResponse: BatchRecognizeResponseLike,
  gcsUri: string,
  chunkOffsetSec = 0
): TranscriptWord[] {
  const fileResult = batchResponse.results?.[gcsUri];
  if (!fileResult) {
    throw new Error(`Hasil batchRecognize tidak ditemukan untuk ${gcsUri}`);
  }
  if (fileResult.error?.message) {
    throw new Error(`Google STT batchRecognize error: ${fileResult.error.message}`);
  }
  const transcript = fileResult.inlineResult?.transcript;
  if (!transcript) {
    return [];
  }
  return extractWordsFromSttResponse(transcript, chunkOffsetSec);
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
  chunkDurationSec: number;
  storage: Storage;
  bucketName: string;
  tempGcsObjectPath: string;
}): Promise<TranscriptWord[]> {
  const client = new speechV2.SpeechClient();
  const recognizer = `projects/${input.projectId}/locations/global/recognizers/_`;
  const recognitionConfig = {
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
  };

  const fileStat = await stat(input.audioFilePath);
  if (
    input.chunkDurationSec <= SYNC_MAX_DURATION_SEC &&
    fileStat.size <= SYNC_MAX_BYTES
  ) {
    const content = await readFile(input.audioFilePath);
    const [response] = await client.recognize({
      recognizer,
      config: recognitionConfig,
      content
    });
    return extractWordsFromSttResponse(
      response as SttResponseLike,
      input.chunkOffsetSec
    );
  }

  // Audio > 55s or > 9MB must use batchRecognize via GCS URI (supports up to 8 hours)
  await input.storage.bucket(input.bucketName).upload(input.audioFilePath, {
    destination: input.tempGcsObjectPath,
    metadata: { contentType: "audio/wav" }
  });
  const gcsUri = `gs://${input.bucketName}/${input.tempGcsObjectPath}`;

  try {
    const [operation] = await client.batchRecognize({
      recognizer,
      config: recognitionConfig,
      files: [{ uri: gcsUri }],
      recognitionOutputConfig: {
        inlineResponseConfig: {}
      }
    });
    const [batchResponse] = await operation.promise();
    return extractWordsFromBatchRecognizeResponse(
      batchResponse as BatchRecognizeResponseLike,
      gcsUri,
      input.chunkOffsetSec
    );
  } finally {
    await input.storage
      .bucket(input.bucketName)
      .file(input.tempGcsObjectPath)
      .delete({ ignoreNotFound: true })
      .catch(() => undefined);
  }
}
