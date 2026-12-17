import type { FramingMode } from "@cuplikin/shared";

export interface FaceKeyframe {
  t: number;
  center_x: number;
  center_y: number;
}

export interface PodcastSpeakerBox {
  slot: "top" | "bottom";
  center_x: number;
  center_y: number;
}

export interface RenderClipArgsInput {
  sourcePath: string;
  assPath: string;
  outputPath: string;
  startSec: number;
  endSec: number;
  framing: FramingMode;
  backgroundColor?: string;
  faceKeyframes?: FaceKeyframe[];
  podcastSpeakers?: PodcastSpeakerBox[];
}

function escapeFilterPath(filePath: string): string {
  return filePath
    .replace(/\\/g, "/")
    .replace(/:/g, "\\:")
    .replace(/'/g, "\\'");
}

function buildFaceFollowCropFilter(keyframes: FaceKeyframe[]): string {
  if (keyframes.length === 0) {
    return "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920";
  }

  // Piecewise linear expression on normalized center_x clamped to valid crop window
  const exprParts: string[] = [];
  for (let i = 0; i < keyframes.length - 1; i++) {
    const a = keyframes[i]!;
    const b = keyframes[i + 1]!;
    const dt = Math.max(0.05, b.t - a.t);
    const seg = `${a.center_x.toFixed(4)}+(${(b.center_x - a.center_x).toFixed(
      4
    )})*(t-${a.t.toFixed(3)})/${dt.toFixed(3)}`;
    exprParts.push(`if(between(t,${a.t.toFixed(3)},${b.t.toFixed(3)}),${seg},`);
  }
  const last = keyframes[keyframes.length - 1]!.center_x.toFixed(4);
  const cxExpr = `${exprParts.join("")}${last}${")".repeat(exprParts.length)}`;

  return `scale=-2:1920:force_original_aspect_ratio=increase,crop=1080:1920:x='max(0,min(iw-1080,(iw*${cxExpr})-540))':y=0`;
}

export function buildRenderClipFilterComplex(input: {
  framing: FramingMode;
  assPath: string;
  backgroundColor?: string;
  faceKeyframes?: FaceKeyframe[];
  podcastSpeakers?: PodcastSpeakerBox[];
}): { filterComplex: string; effectiveFraming: FramingMode } {
  const escapedAss = escapeFilterPath(input.assPath);
  const bgColor = (input.backgroundColor ?? "#111827").replace(/^#/, "0x");

  let effectiveFraming = input.framing;
  if (
    effectiveFraming === "face_follow" &&
    (!input.faceKeyframes || input.faceKeyframes.length === 0)
  ) {
    effectiveFraming = "blur";
  }
  if (
    effectiveFraming === "podcast_2_person" &&
    (!input.podcastSpeakers || input.podcastSpeakers.length < 2)
  ) {
    effectiveFraming = "blur";
  }

  let videoFilter: string;
  switch (effectiveFraming) {
    case "center_crop":
      videoFilter = `[0:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,ass='${escapedAss}'[v]`;
      break;
    case "color":
      videoFilter = `color=c=${bgColor}:s=1080x1920[bg];[0:v]scale=1080:-2:force_original_aspect_ratio=decrease[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2:shortest=1,ass='${escapedAss}'[v]`;
      break;
    case "face_follow":
      videoFilter = `[0:v]${buildFaceFollowCropFilter(
        input.faceKeyframes ?? []
      )},ass='${escapedAss}'[v]`;
      break;
    case "podcast_2_person": {
      const top =
        input.podcastSpeakers?.find((s) => s.slot === "top") ?? {
          center_x: 0.25,
          center_y: 0.5
        };
      const bottom =
        input.podcastSpeakers?.find((s) => s.slot === "bottom") ?? {
          center_x: 0.75,
          center_y: 0.5
        };
      videoFilter =
        `[0:v]split=2[vt][vb];` +
        `[vt]scale=-2:960:force_original_aspect_ratio=increase,crop=1080:960:x='max(0,min(iw-1080,(iw*${top.center_x.toFixed(
          4
        )})-540))':y=0[topv];` +
        `[vb]scale=-2:960:force_original_aspect_ratio=increase,crop=1080:960:x='max(0,min(iw-1080,(iw*${bottom.center_x.toFixed(
          4
        )})-540))':y=0[botv];` +
        `[topv][botv]vstack=inputs=2,ass='${escapedAss}'[v]`;
      break;
    }
    case "blur":
    default:
      videoFilter =
        `[0:v]split=2[bg][fg];` +
        `[bg]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=20:5[bgb];` +
        `[fg]scale=1080:-2:force_original_aspect_ratio=decrease[fgs];` +
        `[bgb][fgs]overlay=(W-w)/2:(H-h)/2,ass='${escapedAss}'[v]`;
      break;
  }

  return { filterComplex: videoFilter, effectiveFraming };
}

export function buildRenderClipArgs(input: RenderClipArgsInput): string[] {
  const duration = Math.max(1, input.endSec - input.startSec);
  const { filterComplex } = buildRenderClipFilterComplex({
    framing: input.framing,
    assPath: input.assPath,
    backgroundColor: input.backgroundColor,
    faceKeyframes: input.faceKeyframes,
    podcastSpeakers: input.podcastSpeakers
  });

  return [
    "-y",
    "-ss",
    input.startSec.toFixed(3),
    "-t",
    duration.toFixed(3),
    "-i",
    input.sourcePath,
    "-filter_complex",
    filterComplex,
    "-map",
    "[v]",
    "-map",
    "0:a?",
    "-r",
    "30",
    "-c:v",
    "libx264",
    "-preset",
    "medium",
    "-b:v",
    "7M",
    "-maxrate",
    "8M",
    "-bufsize",
    "14M",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-b:a",
    "128k",
    "-movflags",
    "+faststart",
    input.outputPath
  ];
}
