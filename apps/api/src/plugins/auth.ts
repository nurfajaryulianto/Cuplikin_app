import type { FastifyReply, FastifyRequest } from "fastify";
import type { ApiEnv } from "../config/env.js";
import type { UserRepository } from "../repositories/interfaces.js";
import { verifyAccessToken } from "../services/crypto.js";

export interface AuthUser {
  id: string;
  deviceId: string;
}

declare module "fastify" {
  interface FastifyRequest {
    authUser?: AuthUser;
  }
}

export function createAuthGuard(env: ApiEnv, users: UserRepository) {
  return async function authGuard(
    request: FastifyRequest,
    reply: FastifyReply
  ): Promise<void> {
    const header = request.headers.authorization;
    if (!header?.startsWith("Bearer ")) {
      await reply.code(401).send({
        error: "UNAUTHORIZED",
        message: "Sesi tidak ditemukan. Silakan masuk terlebih dahulu."
      });
      return;
    }

    const token = header.slice(7).trim();
    try {
      const payload = verifyAccessToken(token, env.JWT_ACCESS_SECRET);
      const user = await users.findById(payload.sub);
      if (!user) {
        await reply.code(401).send({
          error: "UNAUTHORIZED",
          message: "Akun tidak ditemukan atau sudah dihapus."
        });
        return;
      }
      request.authUser = { id: user.id, deviceId: payload.deviceId };
    } catch {
      await reply.code(401).send({
        error: "TOKEN_EXPIRED",
        message: "Sesi berakhir. Silakan muat ulang atau masuk kembali."
      });
    }
  };
}
