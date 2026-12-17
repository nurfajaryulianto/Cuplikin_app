const YOUTUBE_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;

export function extractYouTubeVideoId(rawUrl: string): string {
  const parsed = new URL(rawUrl.trim());
  const host = parsed.hostname.toLowerCase();

  if (host === "youtu.be") {
    const id = parsed.pathname.replace(/^\/+/, "").split("/")[0] ?? "";
    if (YOUTUBE_ID_REGEX.test(id)) return id;
  }

  if (
    host === "youtube.com" ||
    host === "www.youtube.com" ||
    host === "m.youtube.com" ||
    host === "music.youtube.com"
  ) {
    const vParam = parsed.searchParams.get("v");
    if (vParam && YOUTUBE_ID_REGEX.test(vParam)) return vParam;

    const match = parsed.pathname.match(
      /^\/(?:shorts|live|embed|v)\/([a-zA-Z0-9_-]{11})/
    );
    if (match?.[1] && YOUTUBE_ID_REGEX.test(match[1])) {
      return match[1];
    }
  }

  throw new Error("Tautan YouTube tidak valid atau ID video tidak ditemukan.");
}

export function normalizeYouTubeWatchUrl(rawUrl: string): string {
  const id = extractYouTubeVideoId(rawUrl);
  return `https://www.youtube.com/watch?v=${id}`;
}
