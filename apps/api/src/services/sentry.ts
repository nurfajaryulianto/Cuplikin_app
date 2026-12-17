import * as Sentry from "@sentry/node";

let initialized = false;

export function scrubSensitiveEventData<T extends { request?: { headers?: Record<string, unknown>; data?: unknown } }>(
  event: T
): T {
  if (event.request?.headers) {
    delete event.request.headers.authorization;
    delete event.request.headers["x-api-key"];
  }
  if (
    event.request?.data &&
    typeof event.request.data === "object" &&
    "apiKey" in event.request.data
  ) {
    (event.request.data as Record<string, unknown>).apiKey = "[REDACTED]";
  }
  return event;
}

export function initSentry(dsn: string, environment: string): void {
  if (!dsn || initialized) return;
  Sentry.init({
    dsn,
    environment,
    tracesSampleRate: 0.1,
    beforeSend(event) {
      return scrubSensitiveEventData(event);
    }
  });
  initialized = true;
}

export function captureExceptionSafe(err: unknown): void {
  if (!initialized) return;
  Sentry.captureException(err);
}
