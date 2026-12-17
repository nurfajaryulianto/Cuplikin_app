import { ALLOWED_VIDEO_MIME_TYPES, LIMITS } from "@cuplikin/shared";

export interface DriveFileMetadata {
  fileId: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
}

export interface DriveService {
  extractFileId(driveUrl: string): string;
  validatePublicVideo(driveUrl: string): Promise<DriveFileMetadata>;
}

export function extractGoogleDriveFileId(rawUrl: string): string {
  const url = new URL(rawUrl);
  if (!url.hostname.includes("drive.google.com")) {
    throw new Error("URL harus berasal dari drive.google.com");
  }

  const fileMatch = url.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (fileMatch?.[1]) {
    return fileMatch[1];
  }

  const idParam = url.searchParams.get("id");
  if (idParam && /^[a-zA-Z0-9_-]+$/.test(idParam)) {
    return idParam;
  }

  throw new Error("ID file Google Drive tidak ditemukan di tautan");
}

export class GoogleDriveService implements DriveService {
  constructor(private readonly apiKey: string) {}

  extractFileId(driveUrl: string): string {
    return extractGoogleDriveFileId(driveUrl);
  }

  async validatePublicVideo(driveUrl: string): Promise<DriveFileMetadata> {
    if (!this.apiKey) {
      throw new Error("GOOGLE_DRIVE_API_KEY belum dikonfigurasi di server");
    }

    const fileId = this.extractFileId(driveUrl);
    const endpoint = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      fileId
    )}?fields=id,name,mimeType,size&supportsAllDrives=true&key=${encodeURIComponent(
      this.apiKey
    )}`;

    const res = await fetch(endpoint, { method: "GET" });
    if (res.status === 403 || res.status === 404) {
      throw new Error(
        "File Google Drive tidak dapat diakses. Pastikan akses diatur ke 'Siapa saja yang memiliki link'."
      );
    }
    if (!res.ok) {
      throw new Error(`Gagal memeriksa metadata Google Drive (${res.status})`);
    }

    const data = (await res.json()) as {
      id: string;
      name: string;
      mimeType: string;
      size?: string;
    };

    const allowed: readonly string[] = ALLOWED_VIDEO_MIME_TYPES;
    if (!allowed.includes(data.mimeType)) {
      throw new Error(
        `Format video tidak didukung (${data.mimeType}). Gunakan MP4, MOV, MKV, atau WebM.`
      );
    }

    const sizeBytes = Number(data.size ?? 0);
    if (sizeBytes <= 0 || sizeBytes > LIMITS.MAX_VIDEO_SIZE_BYTES) {
      throw new Error("Ukuran video melebihi batas maksimal 4 GB");
    }

    return {
      fileId: data.id,
      name: data.name,
      mimeType: data.mimeType,
      sizeBytes
    };
  }
}
