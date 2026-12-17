import type { GeminiMoment, TranscriptWord } from "../types.js";

export interface SentenceSegment {
  startSec: number;
  endSec: number;
  text: string;
  speaker?: string;
}

export interface TimeChunk {
  index: number;
  startSec: number;
  endSec: number;
}

export function computeChunkRanges(
  totalDurationSec: number,
  chunkDurationSec: number,
  overlapSec: number
): TimeChunk[] {
  if (totalDurationSec <= chunkDurationSec) {
    return [{ index: 0, startSec: 0, endSec: totalDurationSec }];
  }
  const chunks: TimeChunk[] = [];
  const step = Math.max(1, chunkDurationSec - overlapSec);
  let cursor = 0;
  let idx = 0;
  while (cursor < totalDurationSec) {
    const end = Math.min(totalDurationSec, cursor + chunkDurationSec);
    chunks.push({ index: idx++, startSec: cursor, endSec: end });
    if (end >= totalDurationSec) break;
    cursor += step;
  }
  return chunks;
}

export function buildSentenceSegments(words: TranscriptWord[]): SentenceSegment[] {
  if (words.length === 0) return [];
  const sorted = [...words].sort((a, b) => a.start - b.start);
  const segments: SentenceSegment[] = [];
  let bucket: TranscriptWord[] = [];

  const flush = () => {
    if (bucket.length === 0) return;
    const first = bucket[0]!;
    const last = bucket[bucket.length - 1]!;
    segments.push({
      startSec: first.start,
      endSec: last.end,
      text: bucket.map((w) => w.word).join(" "),
      speaker: first.speaker
    });
    bucket = [];
  };

  for (let i = 0; i < sorted.length; i++) {
    const current = sorted[i]!;
    const prev = bucket[bucket.length - 1];
    const speakerChanged =
      prev?.speaker && current.speaker && prev.speaker !== current.speaker;
    const longPause = prev ? current.start - prev.end > 1.2 : false;

    if ((speakerChanged || longPause) && bucket.length > 0) {
      flush();
    }

    bucket.push(current);
    const endsSentence = /[.!?]$/.test(current.word);
    if (endsSentence || bucket.length >= 25) {
      flush();
    }
  }
  flush();

  return segments;
}

export function snapMomentToSentenceBoundaries(
  moment: GeminiMoment,
  sentences: SentenceSegment[],
  minDurationSec: number,
  maxDurationSec: number
): GeminiMoment {
  if (sentences.length === 0) return moment;

  let startSentence = sentences[0]!;
  let minStartDiff = Math.abs(startSentence.startSec - moment.start_sec);
  for (const s of sentences) {
    const diff = Math.abs(s.startSec - moment.start_sec);
    if (diff < minStartDiff) {
      minStartDiff = diff;
      startSentence = s;
    }
  }

  let endSentence = sentences[sentences.length - 1]!;
  let minEndDiff = Math.abs(endSentence.endSec - moment.end_sec);
  for (const s of sentences) {
    if (s.endSec <= startSentence.startSec) continue;
    const diff = Math.abs(s.endSec - moment.end_sec);
    if (diff < minEndDiff) {
      minEndDiff = diff;
      endSentence = s;
    }
  }

  let snappedStart = startSentence.startSec;
  let snappedEnd = Math.max(snappedStart + 1, endSentence.endSec);

  const duration = snappedEnd - snappedStart;
  if (duration < minDurationSec) {
    const extended = sentences.find(
      (s) => s.endSec >= snappedStart + minDurationSec
    );
    if (extended && extended.endSec - snappedStart <= maxDurationSec + 10) {
      snappedEnd = extended.endSec;
    }
  } else if (duration > maxDurationSec) {
    const candidates = sentences.filter(
      (s) =>
        s.endSec > snappedStart + minDurationSec &&
        s.endSec <= snappedStart + maxDurationSec
    );
    const lastFitting = candidates[candidates.length - 1];
    if (lastFitting) {
      snappedEnd = lastFitting.endSec;
    } else {
      snappedStart = Math.max(0, snappedEnd - maxDurationSec);
    }
  }

  return {
    ...moment,
    start_sec: Number(snappedStart.toFixed(2)),
    end_sec: Number(snappedEnd.toFixed(2))
  };
}

function overlapRatio(
  a: Pick<GeminiMoment, "start_sec" | "end_sec">,
  b: Pick<GeminiMoment, "start_sec" | "end_sec">
): number {
  const interStart = Math.max(a.start_sec, b.start_sec);
  const interEnd = Math.min(a.end_sec, b.end_sec);
  if (interEnd <= interStart) return 0;
  const inter = interEnd - interStart;
  const shorter = Math.min(a.end_sec - a.start_sec, b.end_sec - b.start_sec);
  return shorter <= 0 ? 1 : inter / shorter;
}

export function deduplicateOverlappingMoments(
  moments: GeminiMoment[],
  maxOverlapRatio: number,
  maxCount: number
): GeminiMoment[] {
  const byScore = [...moments].sort((a, b) => b.viral_score - a.viral_score);
  const kept: GeminiMoment[] = [];

  for (const candidate of byScore) {
    const collides = kept.some(
      (existing) => overlapRatio(existing, candidate) > maxOverlapRatio
    );
    if (!collides) {
      kept.push(candidate);
      if (kept.length >= maxCount) break;
    }
  }

  return kept.sort((a, b) => a.start_sec - b.start_sec);
}

export function redistributeWordTimestamps(
  originalWords: TranscriptWord[],
  editedText: string,
  fallbackStartSec = 0,
  fallbackEndSec = 5
): TranscriptWord[] {
  const tokens = editedText
    .trim()
    .split(/\s+/)
    .filter((t) => t.length > 0);
  if (tokens.length === 0) return [];

  const rangeStart = originalWords[0]?.start ?? fallbackStartSec;
  const rangeEnd = Math.max(
    rangeStart + 0.2,
    originalWords[originalWords.length - 1]?.end ?? fallbackEndSec
  );
  const totalDuration = rangeEnd - rangeStart;
  const totalChars = Math.max(
    1,
    tokens.reduce((acc, w) => acc + w.length, 0)
  );

  let cursor = rangeStart;
  return tokens.map((token, idx) => {
    const slice =
      idx === tokens.length - 1
        ? rangeEnd - cursor
        : (token.length / totalChars) * totalDuration;
    const start = Number(cursor.toFixed(3));
    const end = Number(Math.min(rangeEnd, cursor + Math.max(0.05, slice)).toFixed(3));
    cursor = end;
    return {
      word: token,
      start,
      end,
      speaker: originalWords[Math.min(idx, Math.max(0, originalWords.length - 1))]?.speaker
    };
  });
}

const DEFAULT_PROFANITY_LIST = [
  "anjing",
  "bangsat",
  "bajingan",
  "kontol",
  "memek",
  "jancok",
  "asu",
  "tolol",
  "goblok",
  "fuck",
  "shit",
  "bitch"
];

export function filterProfanityWords(
  words: TranscriptWord[],
  enabled: boolean
): TranscriptWord[] {
  if (!enabled) return words;
  return words.map((w) => {
    const clean = w.word.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (!DEFAULT_PROFANITY_LIST.includes(clean)) {
      return w;
    }
    const masked =
      w.word.length <= 2
        ? "**"
        : `${w.word[0]}${"*".repeat(w.word.length - 2)}${w.word[w.word.length - 1]}`;
    return { ...w, word: masked };
  });
}

export function formatCaptionForPlatform(input: {
  caption: string;
  hashtags: string[];
  platform: "tiktok" | "reels" | "shorts";
  mandatoryMentions?: string[];
  mandatoryHashtags?: string[];
  maxHashtags?: number;
}): string {
  const mergedTags = Array.from(
    new Set([
      ...(input.mandatoryHashtags ?? []),
      ...input.hashtags.map((h) => (h.startsWith("#") ? h : `#${h}`))
    ])
  ).slice(0, input.maxHashtags ?? 8);

  const mentions = (input.mandatoryMentions ?? []).map((m) =>
    m.startsWith("@") ? m : `@${m}`
  );

  const footer = [...mentions, ...mergedTags].join(" ").trim();
  if (input.platform === "shorts") {
    return `${input.caption.trim()} ${mergedTags.slice(0, 5).join(" ")}`.trim();
  }
  return footer ? `${input.caption.trim()}\n\n${footer}` : input.caption.trim();
}
