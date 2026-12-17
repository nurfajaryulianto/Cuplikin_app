import crypto from "node:crypto";

export function decryptStoredApiKey(
  payload: { encryptedKey: string; iv: string; authTag: string },
  hexEncryptionKey: string
): string {
  const key = Buffer.from(hexEncryptionKey, "hex");
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(payload.iv, "base64")
  );
  decipher.setAuthTag(Buffer.from(payload.authTag, "base64"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(payload.encryptedKey, "base64")),
    decipher.final()
  ]);
  return decrypted.toString("utf8");
}
