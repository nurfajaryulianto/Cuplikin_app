import { Expo, type ExpoPushMessage } from "expo-server-sdk";
import type { Pool } from "pg";
import type pino from "pino";

export async function sendPushNotificationToUser(input: {
  pool: Pool;
  userId: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  accessToken?: string;
  logger?: pino.Logger;
}): Promise<number> {
  const res = await input.pool.query<{ expo_push_token: string }>(
    "SELECT expo_push_token FROM push_tokens WHERE user_id = $1",
    [input.userId]
  );

  const validTokens = res.rows
    .map((r) => r.expo_push_token)
    .filter((token) => Expo.isExpoPushToken(token));

  if (validTokens.length === 0) return 0;

  const expo = new Expo(
    input.accessToken ? { accessToken: input.accessToken } : undefined
  );
  const messages: ExpoPushMessage[] = validTokens.map((to) => ({
    to,
    sound: "default",
    title: input.title,
    body: input.body,
    data: input.data
  }));

  const chunks = expo.chunkPushNotifications(messages);
  let sentCount = 0;
  for (const chunk of chunks) {
    try {
      await expo.sendPushNotificationsAsync(chunk);
      sentCount += chunk.length;
    } catch (err) {
      input.logger?.warn({ err }, "Gagal mengirim push notification Expo");
    }
  }
  return sentCount;
}
