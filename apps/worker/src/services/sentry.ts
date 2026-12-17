import * as Sentry from "@sentry/node";

let initialized = false;

export function initWorkerSentry(dsn: string, environment: string): void {
  if (!dsn || initialized) return;
  Sentry.init({
    dsn,
    environment,
    tracesSampleRate: 0.1
  });
  initialized = true;
}

export function captureWorkerException(
  err: unknown,
  context?: Record<string, unknown>
): void {
  if (!initialized) return;
  Sentry.captureException(err, context ? { extra: context } : undefined);
}
