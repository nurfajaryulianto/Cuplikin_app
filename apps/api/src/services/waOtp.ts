import crypto from "node:crypto";
import { Redis } from "ioredis";
import { hashToken } from "./crypto.js";

export interface WaOtpService {
  sendOtp(phone: string): Promise<void>;
  verifyOtp(phone: string, otp: string): Promise<boolean>;
  close?(): Promise<void>;
}

export class WebhookWaOtpService implements WaOtpService {
  private readonly redis: Redis;

  constructor(
    redisUrl: string,
    private readonly webhookUrl: string,
    private readonly webhookToken: string
  ) {
    this.redis = new Redis(redisUrl);
  }

  async sendOtp(phone: string): Promise<void> {
    if (!this.webhookUrl) {
      throw new Error("WA_OTP_WEBHOOK_URL belum dikonfigurasi di server.");
    }
    const otp = String(crypto.randomInt(100000, 999999));
    await this.redis.set(`cuplikin:otp:${phone}`, hashToken(otp), "EX", 300);

    const res = await fetch(this.webhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(this.webhookToken
          ? { Authorization: `Bearer ${this.webhookToken}` }
          : {})
      },
      body: JSON.stringify({
        phone,
        message: `Kode OTP Cuplikin App Anda: ${otp} (berlaku 5 menit).`
      })
    });
    if (!res.ok) {
      throw new Error(`Gagal mengirim WhatsApp OTP (${res.status}).`);
    }
  }

  async verifyOtp(phone: string, otp: string): Promise<boolean> {
    const storedHash = await this.redis.get(`cuplikin:otp:${phone}`);
    if (!storedHash || storedHash !== hashToken(otp)) {
      return false;
    }
    await this.redis.del(`cuplikin:otp:${phone}`);
    return true;
  }

  async close(): Promise<void> {
    await this.redis.quit();
  }
}
