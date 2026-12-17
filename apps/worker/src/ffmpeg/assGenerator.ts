import {
  filterProfanityWords,
  type StyleConfig,
  type TranscriptWord
} from "@cuplikin/shared";

export function hexToAssColor(hex: string, alphaHex = "00"): string {
  const clean = hex.replace(/^#/, "");
  if (clean.length !== 6) {
    return `&H${alphaHex}FFFFFF`;
  }
  const r = clean.slice(0, 2).toUpperCase();
  const g = clean.slice(2, 4).toUpperCase();
  const b = clean.slice(4, 6).toUpperCase();
  return `&H${alphaHex}${b}${g}${r}`;
}

export function formatAssTime(totalSeconds: number): string {
  const clamped = Math.max(0, totalSeconds);
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const seconds = Math.floor(clamped % 60);
  const centis = Math.floor((clamped - Math.floor(clamped)) * 100);
  return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(
    2,
    "0"
  )}.${String(centis).padStart(2, "0")}`;
}

function escapeAssText(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/\{/g, "\\{").replace(/\}/g, "\\}");
}

function highlightHeadlineKeywords(
  headline: string,
  highlightAssColor: string
): string {
  const words = headline.trim().split(/\s+/);
  return words
    .map((w, idx) => {
      const safe = escapeAssText(w);
      if (idx < 2 || w.length >= 7) {
        return `{\\c${highlightAssColor}}${safe}{\\r}`;
      }
      return safe;
    })
    .join(" ");
}

export interface GenerateAssInput {
  startSec: number;
  endSec: number;
  words: TranscriptWord[];
  style: StyleConfig;
  headline?: string;
  watermarkText?: string;
  sourceChannelText?: string;
  watermarkPosition?: "top" | "bottom";
}

export function generateClipAssSubtitle(input: GenerateAssInput): string {
  const clipDuration = Math.max(1, input.endSec - input.startSec);
  const clippedWords = filterProfanityWords(
    input.words
      .filter((w) => w.end > input.startSec && w.start < input.endSec)
      .map((w) => ({
        ...w,
        start: Math.max(0, w.start - input.startSec),
        end: Math.min(clipDuration, Math.max(0.05, w.end - input.startSec))
      })),
    input.style.profanityFilterEnabled
  );

  const primaryAss = hexToAssColor(input.style.primaryColor);
  const highlightAss = hexToAssColor(input.style.highlightColor);
  const backAss = hexToAssColor(input.style.backgroundColor, "40");
  const isBox = input.style.subtitleStyle === "box_highlight";
  const align =
    input.style.subtitlePosition === "top"
      ? 8
      : input.style.subtitlePosition === "middle"
        ? 5
        : 2;
  const marginV = input.style.subtitlePosition === "middle" ? 0 : 260;
  const fontSize =
    input.style.subtitleStyle === "big_word"
      ? Math.max(58, input.style.fontSize)
      : input.style.fontSize;

  const header = [
    "[Script Info]",
    "ScriptType: v4.00+",
    "PlayResX: 1080",
    "PlayResY: 1920",
    "WrapStyle: 2",
    "ScaledBorderAndShadow: yes",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    `Style: Subtitle,${input.style.fontFamily},${fontSize},${highlightAss},${primaryAss},&H00000000,${backAss},-1,0,0,0,100,100,0,0,${
      isBox ? 3 : 1
    },${isBox ? 10 : 4},0,${align},60,60,${marginV},1`,
    `Style: Headline,${input.style.fontFamily},54,&H00FFFFFF,&H00FFFFFF,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,4,2,8,70,70,220,1`,
    `Style: Watermark,${input.style.fontFamily},28,&HCCFFFFFF,&HCCFFFFFF,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,2,1,${
      input.watermarkPosition === "bottom" ? 2 : 8
    },60,60,${input.watermarkPosition === "bottom" ? 120 : 140},1`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text"
  ];

  const events: string[] = [];

  if (input.headline && input.style.headlineMode !== "none") {
    const headlineEnd =
      input.style.headlineMode === "intro_4s"
        ? Math.min(4.5, clipDuration)
        : clipDuration;
    const styledHeadline = highlightHeadlineKeywords(input.headline, highlightAss);
    events.push(
      `Dialogue: 2,${formatAssTime(0)},${formatAssTime(
        headlineEnd
      )},Headline,,0,0,0,,${styledHeadline}`
    );
  }

  const wmParts = [
    input.watermarkText ? escapeAssText(input.watermarkText) : "",
    input.sourceChannelText
      ? `Sumber: ${escapeAssText(input.sourceChannelText)}`
      : ""
  ].filter(Boolean);
  if (wmParts.length > 0) {
    events.push(
      `Dialogue: 3,${formatAssTime(0)},${formatAssTime(
        clipDuration
      )},Watermark,,0,0,0,,${wmParts.join("  |  ")}`
    );
  }

  if (input.style.subtitleStyle === "big_word") {
    for (const w of clippedWords) {
      const emojiSuffix = input.style.emojiEnabled && w.word.length >= 6 ? " 🔥" : "";
      events.push(
        `Dialogue: 1,${formatAssTime(w.start)},${formatAssTime(
          w.end
        )},Subtitle,,0,0,0,,{\\kf${Math.max(
          5,
          Math.round((w.end - w.start) * 100)
        )}}${escapeAssText(w.word.toUpperCase() + emojiSuffix)}`
      );
    }
  } else {
    const maxWordsPerPhrase =
      input.style.subtitleStyle === "karaoke_1_line" ? 4 : 8;
    for (let i = 0; i < clippedWords.length; i += maxWordsPerPhrase) {
      const chunk = clippedWords.slice(i, i + maxWordsPerPhrase);
      if (chunk.length === 0) continue;
      const lineStart = chunk[0]!.start;
      const lineEnd = chunk[chunk.length - 1]!.end;

      const karaokeTokens = chunk.map((w, idx) => {
        const durCs = Math.max(5, Math.round((w.end - w.start) * 100));
        const sep =
          input.style.subtitleStyle === "karaoke_2_line" && idx === 4
            ? "\\N"
            : idx > 0
              ? " "
              : "";
        return `${sep}{\\kf${durCs}}${escapeAssText(w.word)}`;
      });

      events.push(
        `Dialogue: 1,${formatAssTime(lineStart)},${formatAssTime(
          lineEnd
        )},Subtitle,,0,0,0,,${karaokeTokens.join("")}`
      );
    }
  }

  return [...header, ...events, ""].join("\n");
}
