import type { AuthTokens } from "@cuplikin/shared";
import { useAuthStore } from "../store/authStore";
import { MOBILE_CONFIG } from "./config";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string
  ) {
    super(message);
  }
}

let refreshPromise: Promise<string | null> | null = null;

async function tryRefreshAccessToken(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    const state = useAuthStore.getState();
    if (!state.refreshToken) return null;

    const res = await fetch(`${MOBILE_CONFIG.apiBaseUrl}/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        refreshToken: state.refreshToken,
        deviceId: state.deviceId
      })
    });

    if (!res.ok) {
      await state.clearSession();
      return null;
    }

    const data = (await res.json()) as { tokens: AuthTokens };
    await state.updateTokens(data.tokens);
    return data.tokens.accessToken;
  })().finally(() => {
    refreshPromise = null;
  });

  return refreshPromise;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { skipAuth?: boolean } = {}
): Promise<T> {
  const state = useAuthStore.getState();
  const headers = new Headers(options.headers);
  if (!headers.has("Content-Type") && options.body) {
    headers.set("Content-Type", "application/json");
  }
  if (!options.skipAuth && state.accessToken) {
    headers.set("Authorization", `Bearer ${state.accessToken}`);
  }

  let res = await fetch(`${MOBILE_CONFIG.apiBaseUrl}${path}`, {
    ...options,
    headers
  });

  if (res.status === 401 && !options.skipAuth && state.refreshToken) {
    const newAccessToken = await tryRefreshAccessToken();
    if (newAccessToken) {
      headers.set("Authorization", `Bearer ${newAccessToken}`);
      res = await fetch(`${MOBILE_CONFIG.apiBaseUrl}${path}`, {
        ...options,
        headers
      });
    }
  }

  if (!res.ok) {
    const payload = (await res.json().catch(() => ({}))) as {
      error?: string;
      message?: string;
    };
    throw new ApiError(
      res.status,
      payload.error ?? "HTTP_ERROR",
      payload.message ?? `Permintaan gagal (${res.status})`
    );
  }

  return (await res.json()) as T;
}
