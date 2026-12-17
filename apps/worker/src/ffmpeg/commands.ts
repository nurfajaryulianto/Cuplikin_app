import { spawn } from "node:child_process";

export function buildExtractAudioArgs(
  inputPath: string,
  outputWavPath: string,
  startSec?: number,
  durationSec?: number
): string[] {
  const args: string[] = ["-y"];
  if (startSec !== undefined && startSec > 0) {
    args.push("-ss", startSec.toFixed(3));
  }
  args.push("-i", inputPath);
  if (durationSec !== undefined && durationSec > 0) {
    args.push("-t", durationSec.toFixed(3));
  }
  args.push("-vn", "-ac", "1", "-ar", "16000", "-f", "wav", outputWavPath);
  return args;
}

export function buildProxy360pArgs(
  inputPath: string,
  outputMp4Path: string
): string[] {
  return [
    "-y",
    "-i",
    inputPath,
    "-vf",
    "scale=-2:360",
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "28",
    "-c:a",
    "aac",
    "-b:a",
    "96k",
    "-movflags",
    "+faststart",
    outputMp4Path
  ];
}

export async function runBinary(
  command: string,
  args: string[]
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => {
      stdout += String(d);
    });
    child.stderr.on("data", (d) => {
      stderr += String(d);
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) {
        resolve({ stdout, stderr });
      } else {
        reject(new Error(`${command} keluar dengan kode ${code}: ${stderr.slice(-500)}`));
      }
    });
  });
}

export async function probeVideoDurationSec(inputPath: string): Promise<number> {
  const { stdout } = await runBinary("ffprobe", [
    "-v",
    "error",
    "-show_entries",
    "format=duration",
    "-of",
    "default=noprint_wrappers=1:nokey=1",
    inputPath
  ]);
  const sec = Number(stdout.trim());
  if (!Number.isFinite(sec) || sec <= 0) {
    throw new Error("Durasi video tidak dapat dibaca oleh ffprobe");
  }
  return sec;
}
