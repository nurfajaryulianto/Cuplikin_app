import { describe, expect, it } from "vitest";
import {
  extractYouTubeVideoId,
  normalizeYouTubeWatchUrl,
  YouTubeAnalyzeCreateSchema
} from "../index.js";

describe("YouTube URL helpers & schema", () => {
  it("extracts video ID and normalizes watch, youtu.be, shorts, and live URLs", () => {
    expect(
      normalizeYouTubeWatchUrl("https://www.youtube.com/watch?v=9hE5-98ZeCg&t=12s")
    ).toBe("https://www.youtube.com/watch?v=9hE5-98ZeCg");

    expect(extractYouTubeVideoId("https://youtu.be/dQw4w9WgXcQ?si=abc")).toBe(
      "dQw4w9WgXcQ"
    );
    expect(
      extractYouTubeVideoId("https://www.youtube.com/shorts/abcdefghijk")
    ).toBe("abcdefghijk");
    expect(
      extractYouTubeVideoId("https://www.youtube.com/live/12345678901")
    ).toBe("12345678901");
  });

  it("rejects non-YouTube URLs and enforces consent", () => {
    expect(() =>
      extractYouTubeVideoId("https://vimeo.com/123456")
    ).toThrow();

    expect(() =>
      YouTubeAnalyzeCreateSchema.parse({
        title: "Campaign YT",
        youtubeUrl: "https://youtu.be/dQw4w9WgXcQ",
        consentAccepted: false
      })
    ).toThrow();
  });
});
