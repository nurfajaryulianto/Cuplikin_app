import { rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { StyleConfig, TranscriptWord } from "@cuplikin/shared";
import { generateClipAssSubtitle } from "../ffmpeg/assGenerator.js";
import {
  buildRenderClipArgs,
  buildRenderClipFilterComplex
} from "../ffmpeg/renderCommand.js";
import { createRenderWorkDir } from "../pipelines/renderClip.js";

const baseStyle: StyleConfig = {
  subtitleStyle: "karaoke_2_line",
  fontFamily: "Inter",
  fontSize: 44,
  primaryColor: "#FFFFFF",
  highlightColor: "#FACC15",
  backgroundColor: "#111827",
  subtitlePosition: "bottom",
  headlineMode: "intro_4s",
  emojiEnabled: false,
  profanityFilterEnabled: true
};

describe("Fase 3 ASS & FFmpeg Render Pipeline", () => {
  it("generates ASS karaoke dialogue with profanity filter, headline, and watermark", () => {
    const words: TranscriptWord[] = [
      { word: "Jangan", start: 10.0, end: 10.5 },
      { word: "tolol", start: 10.5, end: 11.0 },
      { word: "saat", start: 11.0, end: 11.4 },
      { word: "bikin", start: 11.4, end: 11.8 },
      { word: "hook.", start: 11.8, end: 12.3 }
    ];

    const ass = generateClipAssSubtitle({
      startSec: 10,
      endSec: 25,
      words,
      style: baseStyle,
      headline: "Rahasia Hook Viral",
      watermarkText: "@cuplikin",
      sourceChannelText: "Podcast Nusantara"
    });

    expect(ass).toContain("PlayResX: 1080");
    expect(ass).toContain("PlayResY: 1920");
    expect(ass).toContain("t***l");
    expect(ass).not.toContain("tolol");
    expect(ass).toContain("{\\kf50}Jangan");
    expect(ass).toContain("@cuplikin");
    expect(ass).toContain("Sumber: Podcast Nusantara");
  });

  it("supports big_word and box_highlight subtitle presets", () => {
    const words: TranscriptWord[] = [
      { word: "Mantap", start: 1.0, end: 1.8 }
    ];

    const bigAss = generateClipAssSubtitle({
      startSec: 0,
      endSec: 15,
      words,
      style: { ...baseStyle, subtitleStyle: "big_word", emojiEnabled: true }
    });
    expect(bigAss).toContain("MANTAP 🔥");

    const boxAss = generateClipAssSubtitle({
      startSec: 0,
      endSec: 15,
      words,
      style: { ...baseStyle, subtitleStyle: "box_highlight" }
    });
    expect(boxAss).toContain(",3,10,0,");
  });

  it("builds FFmpeg render args with fast input seeking, 1080x1920 30fps, and face fallback", () => {
    const args = buildRenderClipArgs({
      sourcePath: "/tmp/in.mp4",
      assPath: "/tmp/sub.ass",
      outputPath: "/tmp/out.mp4",
      startSec: 42.5,
      endSec: 72.5,
      framing: "blur"
    });

    const ssIdx = args.indexOf("-ss");
    const iIdx = args.indexOf("-i");
    expect(ssIdx).toBeGreaterThan(-1);
    expect(ssIdx).toBeLessThan(iIdx);
    expect(args).toContain("30");
    expect(args).toContain("7M");

    // Fallback when face_follow has empty keyframes
    const fallback = buildRenderClipFilterComplex({
      framing: "face_follow",
      assPath: "/tmp/sub.ass",
      faceKeyframes: []
    });
    expect(fallback.effectiveFraming).toBe("blur");

    // Podcast 2-person vertical stack when 2 speakers detected
    const podcast = buildRenderClipFilterComplex({
      framing: "podcast_2_person",
      assPath: "/tmp/sub.ass",
      podcastSpeakers: [
        { slot: "top", center_x: 0.25, center_y: 0.4 },
        { slot: "bottom", center_x: 0.75, center_y: 0.4 }
      ]
    });
    expect(podcast.effectiveFraming).toBe("podcast_2_person");
    expect(podcast.filterComplex).toContain("vstack=inputs=2");
  });

  it("creates render work directory inside SHARED_MEDIA_DIR for face-service sharing", async () => {
    const customShared = path.join(os.tmpdir(), "cuplikin-shared-test");
    const created = await createRenderWorkDir(customShared);
    try {
      expect(created.startsWith(customShared)).toBe(true);
    } finally {
      await rm(customShared, { recursive: true, force: true });
    }
  });
});
