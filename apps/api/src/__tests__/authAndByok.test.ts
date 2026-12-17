import { describe, expect, it } from "vitest";
import { buildApp } from "../app.js";
import { decryptApiKey } from "../services/crypto.js";
import { scrubSensitiveEventData } from "../services/sentry.js";
import { createTestAppDeps } from "./testHelpers.js";

describe("Auth & BYOK Gemini API Key", () => {
  it("registers, logs in, rotates refresh token, and enforces single-device option", async () => {
    const deps = createTestAppDeps();
    deps.env!.SINGLE_DEVICE_SESSION = true;
    const app = await buildApp(deps);

    try {
      const regRes = await app.inject({
        method: "POST",
        url: "/auth/register",
        payload: {
          name: "Fajar Clipper",
          email: "fajar@example.com",
          password: "password123",
          deviceId: "device-A"
        }
      });
      expect(regRes.statusCode).toBe(201);
      const regBody = regRes.json();
      const firstRefresh = regBody.tokens.refreshToken as string;

      // Refresh rotation revokes old refresh token
      const refRes = await app.inject({
        method: "POST",
        url: "/auth/refresh",
        payload: { refreshToken: firstRefresh, deviceId: "device-A" }
      });
      expect(refRes.statusCode).toBe(200);
      const secondRefresh = refRes.json().tokens.refreshToken as string;
      expect(secondRefresh).not.toBe(firstRefresh);

      const reuseOldRef = await app.inject({
        method: "POST",
        url: "/auth/refresh",
        payload: { refreshToken: firstRefresh, deviceId: "device-A" }
      });
      expect(reuseOldRef.statusCode).toBe(401);

      // Login from device-B revokes device-A session because SINGLE_DEVICE_SESSION=true
      const loginB = await app.inject({
        method: "POST",
        url: "/auth/login",
        payload: {
          email: "fajar@example.com",
          password: "password123",
          deviceId: "device-B"
        }
      });
      expect(loginB.statusCode).toBe(200);

      const reuseDeviceARef = await app.inject({
        method: "POST",
        url: "/auth/refresh",
        payload: { refreshToken: secondRefresh, deviceId: "device-A" }
      });
      expect(reuseDeviceARef.statusCode).toBe(401);
    } finally {
      await app.close();
    }
  });

  it("encrypts BYOK Gemini key at rest and never returns plaintext", async () => {
    const deps = createTestAppDeps();
    const app = await buildApp(deps);

    try {
      const regRes = await app.inject({
        method: "POST",
        url: "/auth/register",
        payload: {
          name: "Clipper Test",
          email: "byok@example.com",
          password: "password123",
          deviceId: "device-1"
        }
      });
      const { user, tokens } = regRes.json();
      const rawKey = "AIzaSyExampleSecretKeyForTesting9876";

      const putRes = await app.inject({
        method: "PUT",
        url: "/me/gemini-key",
        headers: { authorization: `Bearer ${tokens.accessToken}` },
        payload: { apiKey: rawKey }
      });
      expect(putRes.statusCode).toBe(200);
      expect(putRes.json()).toMatchObject({
        configured: true,
        keyLast4: "9876"
      });
      expect(JSON.stringify(putRes.json())).not.toContain(rawKey);

      const stored = await deps.repos!.aiCredentials.getByUser(user.id);
      expect(stored).not.toBeNull();
      expect(stored!.encryptedKey).not.toBe(rawKey);
      expect(decryptApiKey(stored!, deps.env!.ENCRYPTION_KEY)).toBe(rawKey);

      const delRes = await app.inject({
        method: "DELETE",
        url: "/me/gemini-key",
        headers: { authorization: `Bearer ${tokens.accessToken}` }
      });
      expect(delRes.statusCode).toBe(200);
      expect(delRes.json().configured).toBe(false);
    } finally {
      await app.close();
    }
  });

  it("rate limits login attempts to 5 per minute and deletes user data on DELETE /me", async () => {
    const deps = createTestAppDeps();
    const app = await buildApp(deps);

    try {
      const regRes = await app.inject({
        method: "POST",
        url: "/auth/register",
        payload: {
          name: "Rate User",
          email: "rate@example.com",
          password: "password123",
          deviceId: "dev-1"
        }
      });
      const { accessToken } = regRes.json().tokens;

      for (let i = 0; i < 5; i++) {
        const res = await app.inject({
          method: "POST",
          url: "/auth/login",
          payload: {
            email: "rate@example.com",
            password: "wrong-password",
            deviceId: "dev-1"
          }
        });
        expect(res.statusCode).toBe(401);
      }

      const sixth = await app.inject({
        method: "POST",
        url: "/auth/login",
        payload: {
          email: "rate@example.com",
          password: "wrong-password",
          deviceId: "dev-1"
        }
      });
      expect(sixth.statusCode).toBe(429);

      const delMe = await app.inject({
        method: "DELETE",
        url: "/me",
        headers: { authorization: `Bearer ${accessToken}` }
      });
      expect(delMe.statusCode).toBe(200);

      const meAfter = await app.inject({
        method: "GET",
        url: "/me",
        headers: { authorization: `Bearer ${accessToken}` }
      });
      expect(meAfter.statusCode).toBe(401);
    } finally {
      await app.close();
    }
  });

  it("supports WhatsApp OTP login flow when FEATURE_WA_OTP=true and scrubs Sentry secrets", async () => {
    const scrubbed = scrubSensitiveEventData({
      request: {
        headers: { authorization: "Bearer secret", "x-api-key": "key" },
        data: { apiKey: "AIzaSecret" }
      }
    });
    expect(scrubbed.request?.headers?.authorization).toBeUndefined();
    expect((scrubbed.request?.data as Record<string, unknown>).apiKey).toBe(
      "[REDACTED]"
    );

    const sentOtps = new Map<string, string>();
    const deps = createTestAppDeps({
      waOtp: {
        async sendOtp(phone) {
          sentOtps.set(phone, "123456");
        },
        async verifyOtp(phone, otp) {
          return sentOtps.get(phone) === otp;
        }
      }
    });
    deps.env!.FEATURE_WA_OTP = true;
    const app = await buildApp(deps);

    try {
      const reqOtp = await app.inject({
        method: "POST",
        url: "/auth/wa-otp/request",
        payload: { phone: "+6281234567890" }
      });
      expect(reqOtp.statusCode).toBe(200);

      const verOtp = await app.inject({
        method: "POST",
        url: "/auth/wa-otp/verify",
        payload: {
          phone: "+6281234567890",
          otp: "123456",
          name: "WA User",
          deviceId: "dev-wa"
        }
      });
      expect(verOtp.statusCode).toBe(200);
      expect(verOtp.json().user.authProvider).toBe("whatsapp");
      expect(verOtp.json().tokens.accessToken).toBeTruthy();

      const cfgRes = await app.inject({ method: "GET", url: "/auth/config" });
      expect(cfgRes.statusCode).toBe(200);
      expect(cfgRes.json().waOtpEnabled).toBe(true);
    } finally {
      await app.close();
    }
  });
});
