import { createWriteStream } from "node:fs";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import { Storage } from "@google-cloud/storage";

export function parseGcsUri(gcsUri: string): { bucket: string; objectPath: string } {
  const rest = gcsUri.replace(/^gs:\/\//, "");
  const idx = rest.indexOf("/");
  if (idx <= 0) {
    throw new Error(`GCS URI tidak valid: ${gcsUri}`);
  }
  return {
    bucket: rest.slice(0, idx),
    objectPath: rest.slice(idx + 1)
  };
}

export async function downloadGcsFile(
  storage: Storage,
  gcsUri: string,
  destinationPath: string
): Promise<void> {
  const { bucket, objectPath } = parseGcsUri(gcsUri);
  await storage.bucket(bucket).file(objectPath).download({
    destination: destinationPath
  });
}

export async function uploadFileToGcs(
  storage: Storage,
  bucketName: string,
  localPath: string,
  objectPath: string,
  contentType: string
): Promise<string> {
  await storage.bucket(bucketName).upload(localPath, {
    destination: objectPath,
    metadata: { contentType }
  });
  return `gs://${bucketName}/${objectPath}`;
}

export async function downloadGoogleDriveToFile(
  fileId: string,
  apiKey: string,
  destinationPath: string
): Promise<void> {
  if (!apiKey) {
    throw new Error("GOOGLE_DRIVE_API_KEY belum dikonfigurasi di worker");
  }
  const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
    fileId
  )}?alt=media&supportsAllDrives=true&key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(url);
  if (!res.ok || !res.body) {
    throw new Error(`Gagal mengunduh file Google Drive (${res.status})`);
  }

  const nodeStream = Readable.fromWeb(res.body as unknown as import("node:stream/web").ReadableStream);
  await pipeline(nodeStream, createWriteStream(destinationPath));
}
