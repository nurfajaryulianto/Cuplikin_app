import { Storage } from "@google-cloud/storage";

export interface StorageService {
  createResumableUploadUrl(input: {
    objectPath: string;
    contentType: string;
    origin?: string;
  }): Promise<{ uploadUrl: string; gcsUri: string }>;
  getObjectMetadata(
    gcsUri: string
  ): Promise<{ exists: boolean; sizeBytes: number; contentType: string | null }>;
  getSignedReadUrl(gcsUri: string, expiresInSeconds?: number): Promise<string>;
  deleteObject(gcsUri: string): Promise<void>;
  deletePrefix(prefix: string): Promise<void>;
}

export function parseGcsUri(gcsUri: string): { bucket: string; objectPath: string } {
  if (!gcsUri.startsWith("gs://")) {
    throw new Error("Format GCS URI tidak valid");
  }
  const rest = gcsUri.slice(5);
  const slashIdx = rest.indexOf("/");
  if (slashIdx <= 0) {
    throw new Error("Path objek GCS tidak valid");
  }
  return {
    bucket: rest.slice(0, slashIdx),
    objectPath: rest.slice(slashIdx + 1)
  };
}

export class GcsStorageService implements StorageService {
  private readonly storage: Storage;
  private readonly bucketName: string;

  constructor(bucketName: string, projectId?: string) {
    this.storage = new Storage(projectId ? { projectId } : undefined);
    this.bucketName = bucketName;
  }

  async createResumableUploadUrl(input: {
    objectPath: string;
    contentType: string;
    origin?: string;
  }): Promise<{ uploadUrl: string; gcsUri: string }> {
    const file = this.storage.bucket(this.bucketName).file(input.objectPath);
    const [uploadUrl] = await file.createResumableUpload({
      origin: input.origin,
      metadata: {
        contentType: input.contentType
      }
    });
    return {
      uploadUrl,
      gcsUri: `gs://${this.bucketName}/${input.objectPath}`
    };
  }

  async getObjectMetadata(gcsUri: string) {
    const { bucket, objectPath } = parseGcsUri(gcsUri);
    const file = this.storage.bucket(bucket).file(objectPath);
    const [exists] = await file.exists();
    if (!exists) {
      return { exists: false, sizeBytes: 0, contentType: null };
    }
    const [meta] = await file.getMetadata();
    return {
      exists: true,
      sizeBytes: Number(meta.size ?? 0),
      contentType: meta.contentType ? String(meta.contentType) : null
    };
  }

  async getSignedReadUrl(
    gcsUri: string,
    expiresInSeconds = 900
  ): Promise<string> {
    const { bucket, objectPath } = parseGcsUri(gcsUri);
    const [url] = await this.storage
      .bucket(bucket)
      .file(objectPath)
      .getSignedUrl({
        version: "v4",
        action: "read",
        expires: Date.now() + expiresInSeconds * 1000
      });
    return url;
  }

  async deleteObject(gcsUri: string): Promise<void> {
    const { bucket, objectPath } = parseGcsUri(gcsUri);
    await this.storage
      .bucket(bucket)
      .file(objectPath)
      .delete({ ignoreNotFound: true });
  }

  async deletePrefix(prefix: string): Promise<void> {
    await this.storage.bucket(this.bucketName).deleteFiles({
      prefix,
      force: true
    });
  }
}
