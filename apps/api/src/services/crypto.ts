import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import type { ApiEnv } from "../config/env.js";

const BCRYPT_ROUNDS = 12;

export interface AccessTokenPayload {
  sub: string;
  deviceId: string;
  type: "access";
}

export interface RefreshTokenPayload {
  sub: string;
  sessionId: string;
  deviceId: string;
  type: "refresh";
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export async function verifyPassword(
  password: string,
  hash: string
): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function signAccessToken(
  userId: string,
  deviceId: string,
  env: Pick<ApiEnv, "JWT_ACCESS_SECRET" | "JWT_ACCESS_TTL_SEC">
): string {
  const payload: AccessTokenPayload = {
    sub: userId,
    deviceId,
    type: "access"
  };
  return jwt.sign(payload, env.JWT_ACCESS_SECRET, {
    expiresIn: env.JWT_ACCESS_TTL_SEC
  });
}

export function verifyAccessToken(
  token: string,
  secret: string
): AccessTokenPayload {
  const decoded = jwt.verify(token, secret) as AccessTokenPayload;
  if (decoded.type !== "access" || !decoded.sub) {
    throw new Error("Token akses tidak valid");
  }
  return decoded;
}

export function signRefreshToken(
  userId: string,
  sessionId: string,
  deviceId: string,
  env: Pick<ApiEnv, "JWT_REFRESH_SECRET" | "JWT_REFRESH_TTL_SEC">
): string {
  const payload: RefreshTokenPayload = {
    sub: userId,
    sessionId,
    deviceId,
    type: "refresh"
  };
  return jwt.sign(payload, env.JWT_REFRESH_SECRET, {
    expiresIn: env.JWT_REFRESH_TTL_SEC
  });
}

export function verifyRefreshToken(
  token: string,
  secret: string
): RefreshTokenPayload {
  const decoded = jwt.verify(token, secret) as RefreshTokenPayload;
  if (decoded.type !== "refresh" || !decoded.sub || !decoded.sessionId) {
    throw new Error("Refresh token tidak valid");
  }
  return decoded;
}

export interface EncryptedSecret {
  encryptedKey: string;
  iv: string;
  authTag: string;
  keyLast4: string;
}

export function encryptApiKey(
  plaintext: string,
  hexEncryptionKey: string
): EncryptedSecret {
  const key = Buffer.from(hexEncryptionKey, "hex");
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final()
  ]);
  const authTag = cipher.getAuthTag();

  return {
    encryptedKey: encrypted.toString("base64"),
    iv: iv.toString("base64"),
    authTag: authTag.toString("base64"),
    keyLast4: plaintext.slice(-4)
  };
}

export function decryptApiKey(
  payload: Pick<EncryptedSecret, "encryptedKey" | "iv" | "authTag">,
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
