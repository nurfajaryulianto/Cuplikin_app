import crypto from "node:crypto";
import type { FastifyInstance } from "fastify";
import { OAuth2Client } from "google-auth-library";
import {
  AuthGoogleSchema,
  AuthLoginSchema,
  AuthRefreshSchema,
  AuthRegisterSchema,
  AuthWaOtpRequestSchema,
  AuthWaOtpVerifySchema,
  type AuthTokens,
  type UserPublic
} from "@cuplikin/shared";
import type { ApiEnv } from "../config/env.js";
import type { AppRepositories, UserRecord } from "../repositories/interfaces.js";
import type { StorageService } from "../services/storage.js";
import type { WaOtpService } from "../services/waOtp.js";
import { createAuthGuard } from "../plugins/auth.js";
import {
  hashPassword,
  hashToken,
  signAccessToken,
  signRefreshToken,
  verifyPassword,
  verifyRefreshToken
} from "../services/crypto.js";

function toPublicUser(user: UserRecord): UserPublic {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    authProvider: user.authProvider,
    createdAt: user.createdAt.toISOString()
  };
}

async function issueSessionTokens(
  user: UserRecord,
  deviceId: string,
  env: ApiEnv,
  repos: AppRepositories
): Promise<AuthTokens> {
  if (env.SINGLE_DEVICE_SESSION) {
    await repos.sessions.revokeAllForUser(user.id);
  }

  const sessionId = crypto.randomUUID();
  const refreshToken = signRefreshToken(user.id, sessionId, deviceId, env);
  const accessToken = signAccessToken(user.id, deviceId, env);

  await repos.sessions.create({
    id: sessionId,
    userId: user.id,
    refreshTokenHash: hashToken(refreshToken),
    deviceId,
    expiresAt: new Date(Date.now() + env.JWT_REFRESH_TTL_SEC * 1000)
  });

  await repos.users.updateDeviceId(user.id, deviceId);

  return {
    accessToken,
    refreshToken,
    expiresInSec: env.JWT_ACCESS_TTL_SEC
  };
}

export interface AuthRoutesDeps {
  env: ApiEnv;
  repos: AppRepositories;
  storage: StorageService;
  waOtp?: WaOtpService;
  googleVerifier?: (idToken: string) => Promise<{ email: string; name: string }>;
}

export async function registerAuthRoutes(
  app: FastifyInstance,
  deps: AuthRoutesDeps
): Promise<void> {
  const { env, repos, storage } = deps;
  const authGuard = createAuthGuard(env, repos.users);
  const oauthClient = env.GOOGLE_CLIENT_ID
    ? new OAuth2Client(env.GOOGLE_CLIENT_ID)
    : null;

  app.get("/auth/config", async () => ({
    googleSignInEnabled: env.FEATURE_GOOGLE_SIGNIN,
    waOtpEnabled: env.FEATURE_WA_OTP
  }));

  app.post(
    "/auth/register",
    {
      config: { rateLimit: { max: 5, timeWindow: "1 minute" } }
    },
    async (request, reply) => {
      const parsed = AuthRegisterSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: "VALIDATION_ERROR",
          message: "Data pendaftaran tidak valid.",
          issues: parsed.error.issues
        });
      }

      const existing = await repos.users.findByEmail(parsed.data.email);
      if (existing) {
        return reply.code(409).send({
          error: "EMAIL_EXISTS",
          message: "Email sudah terdaftar. Silakan masuk."
        });
      }

      const passwordHash = await hashPassword(parsed.data.password);
      const user = await repos.users.create({
        name: parsed.data.name,
        email: parsed.data.email,
        passwordHash,
        authProvider: "email",
        deviceId: parsed.data.deviceId
      });

      const tokens = await issueSessionTokens(
        user,
        parsed.data.deviceId,
        env,
        repos
      );

      return reply.code(201).send({
        user: toPublicUser(user),
        tokens
      });
    }
  );

  app.post(
    "/auth/login",
    {
      config: { rateLimit: { max: 5, timeWindow: "1 minute" } }
    },
    async (request, reply) => {
      const parsed = AuthLoginSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: "VALIDATION_ERROR",
          message: "Email atau kata sandi tidak valid."
        });
      }

      const user = await repos.users.findByEmail(parsed.data.email);
      if (!user?.passwordHash) {
        return reply.code(401).send({
          error: "INVALID_CREDENTIALS",
          message: "Email atau kata sandi salah."
        });
      }

      const ok = await verifyPassword(parsed.data.password, user.passwordHash);
      if (!ok) {
        return reply.code(401).send({
          error: "INVALID_CREDENTIALS",
          message: "Email atau kata sandi salah."
        });
      }

      const tokens = await issueSessionTokens(
        user,
        parsed.data.deviceId,
        env,
        repos
      );

      return reply.send({
        user: toPublicUser(user),
        tokens
      });
    }
  );

  app.post(
    "/auth/google",
    {
      config: { rateLimit: { max: 5, timeWindow: "1 minute" } }
    },
    async (request, reply) => {
      if (!env.FEATURE_GOOGLE_SIGNIN) {
        return reply.code(501).send({
          error: "GOOGLE_SIGNIN_DISABLED",
          message: "Login Google belum diaktifkan di server."
        });
      }

      const parsed = AuthGoogleSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: "VALIDATION_ERROR",
          message: "Token Google Sign-In tidak valid."
        });
      }

      let profile: { email: string; name: string };
      try {
        if (deps.googleVerifier) {
          profile = await deps.googleVerifier(parsed.data.idToken);
        } else {
          if (!oauthClient) {
            throw new Error("GOOGLE_CLIENT_ID belum dikonfigurasi");
          }
          const ticket = await oauthClient.verifyIdToken({
            idToken: parsed.data.idToken,
            audience: env.GOOGLE_CLIENT_ID
          });
          const payload = ticket.getPayload();
          if (!payload?.email) {
            throw new Error("Email Google tidak ditemukan");
          }
          profile = {
            email: payload.email,
            name: payload.name ?? payload.email.split("@")[0] ?? "Pengguna"
          };
        }
      } catch {
        return reply.code(401).send({
          error: "INVALID_GOOGLE_TOKEN",
          message: "Verifikasi akun Google gagal."
        });
      }

      let user = await repos.users.findByEmail(profile.email);
      if (!user) {
        user = await repos.users.create({
          name: profile.name,
          email: profile.email,
          passwordHash: null,
          authProvider: "google",
          deviceId: parsed.data.deviceId
        });
      }

      const tokens = await issueSessionTokens(
        user,
        parsed.data.deviceId,
        env,
        repos
      );

      return reply.send({
        user: toPublicUser(user),
        tokens
      });
    }
  );

  app.post(
    "/auth/wa-otp/request",
    {
      config: { rateLimit: { max: 5, timeWindow: "1 minute" } }
    },
    async (request, reply) => {
      if (!env.FEATURE_WA_OTP || !deps.waOtp) {
        return reply.code(501).send({
          error: "WA_OTP_DISABLED",
          message: "Login WhatsApp OTP belum diaktifkan di server."
        });
      }
      const parsed = AuthWaOtpRequestSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: "VALIDATION_ERROR",
          message: "Nomor WhatsApp tidak valid (gunakan format +628...)."
        });
      }
      try {
        await deps.waOtp.sendOtp(parsed.data.phone);
        return reply.send({ ok: true, message: "OTP dikirim ke WhatsApp." });
      } catch (err) {
        return reply.code(502).send({
          error: "WA_OTP_SEND_FAILED",
          message:
            err instanceof Error ? err.message : "Gagal mengirim WhatsApp OTP."
        });
      }
    }
  );

  app.post(
    "/auth/wa-otp/verify",
    {
      config: { rateLimit: { max: 5, timeWindow: "1 minute" } }
    },
    async (request, reply) => {
      if (!env.FEATURE_WA_OTP || !deps.waOtp) {
        return reply.code(501).send({
          error: "WA_OTP_DISABLED",
          message: "Login WhatsApp OTP belum diaktifkan di server."
        });
      }
      const parsed = AuthWaOtpVerifySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: "VALIDATION_ERROR",
          message: "Format nomor WhatsApp atau kode OTP tidak valid."
        });
      }
      const valid = await deps.waOtp.verifyOtp(
        parsed.data.phone,
        parsed.data.otp
      );
      if (!valid) {
        return reply.code(401).send({
          error: "INVALID_OTP",
          message: "Kode OTP salah atau sudah kedaluwarsa."
        });
      }

      let user = await repos.users.findByPhone(parsed.data.phone);
      if (!user) {
        user = await repos.users.create({
          name: parsed.data.name ?? `Pengguna ${parsed.data.phone.slice(-4)}`,
          email: null,
          phone: parsed.data.phone,
          passwordHash: null,
          authProvider: "whatsapp",
          deviceId: parsed.data.deviceId
        });
      }

      const tokens = await issueSessionTokens(
        user,
        parsed.data.deviceId,
        env,
        repos
      );
      return reply.send({ user: toPublicUser(user), tokens });
    }
  );

  app.post("/auth/refresh", async (request, reply) => {
    const parsed = AuthRefreshSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: "VALIDATION_ERROR",
        message: "Refresh token wajib diisi."
      });
    }

    let decoded;
    try {
      decoded = verifyRefreshToken(
        parsed.data.refreshToken,
        env.JWT_REFRESH_SECRET
      );
    } catch {
      return reply.code(401).send({
        error: "INVALID_REFRESH_TOKEN",
        message: "Sesi tidak valid. Silakan masuk kembali."
      });
    }

    const session = await repos.sessions.findActiveById(decoded.sessionId);
    if (
      !session ||
      session.refreshTokenHash !== hashToken(parsed.data.refreshToken)
    ) {
      return reply.code(401).send({
        error: "SESSION_REVOKED",
        message: "Sesi sudah dicabut. Silakan masuk kembali."
      });
    }

    const user = await repos.users.findById(session.userId);
    if (!user) {
      return reply.code(401).send({
        error: "UNAUTHORIZED",
        message: "Akun tidak ditemukan."
      });
    }

    await repos.sessions.revokeById(session.id);
    const tokens = await issueSessionTokens(
      user,
      parsed.data.deviceId,
      env,
      repos
    );

    return reply.send({ tokens });
  });

  app.post("/auth/logout", async (request, reply) => {
    const parsed = AuthRefreshSchema.safeParse(request.body);
    if (parsed.success) {
      try {
        const decoded = verifyRefreshToken(
          parsed.data.refreshToken,
          env.JWT_REFRESH_SECRET
        );
        await repos.sessions.revokeById(decoded.sessionId);
      } catch {
        // Ignore already expired refresh tokens on logout
      }
    }
    return reply.send({ ok: true });
  });

  app.get("/me", { preHandler: authGuard }, async (request, reply) => {
    const user = await repos.users.findById(request.authUser!.id);
    if (!user) {
      return reply.code(404).send({
        error: "NOT_FOUND",
        message: "Akun tidak ditemukan."
      });
    }
    return reply.send({ user: toPublicUser(user) });
  });

  app.delete("/me", { preHandler: authGuard }, async (request, reply) => {
    const userId = request.authUser!.id;
    await storage.deletePrefix(`users/${userId}/`).catch(() => undefined);
    await repos.sessions.revokeAllForUser(userId);
    await repos.users.deleteAccount(userId);
    return reply.send({
      ok: true,
      message: "Akun dan seluruh data berhasil dihapus permanen."
    });
  });
}
