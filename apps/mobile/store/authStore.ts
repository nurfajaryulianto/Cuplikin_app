import * as SecureStore from "expo-secure-store";
import { create } from "zustand";
import type { AuthTokens, UserPublic } from "@cuplikin/shared";
import type { Locale } from "../lib/i18n";

const ACCESS_KEY = "cuplikin_access_token";
const REFRESH_KEY = "cuplikin_refresh_token";
const DEVICE_KEY = "cuplikin_device_id";
const ONBOARDING_KEY = "cuplikin_onboarded";

interface AuthState {
  hydrated: boolean;
  onboarded: boolean;
  locale: Locale;
  deviceId: string;
  user: UserPublic | null;
  accessToken: string | null;
  refreshToken: string | null;
  hydrate: () => Promise<void>;
  setSession: (user: UserPublic, tokens: AuthTokens) => Promise<void>;
  updateTokens: (tokens: AuthTokens) => Promise<void>;
  completeOnboarding: () => Promise<void>;
  setLocale: (locale: Locale) => void;
  clearSession: () => Promise<void>;
}

function generateDeviceId(): string {
  return `rn-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export const useAuthStore = create<AuthState>((set) => ({
  hydrated: false,
  onboarded: false,
  locale: "id",
  deviceId: "rn-device",
  user: null,
  accessToken: null,
  refreshToken: null,

  hydrate: async () => {
    try {
      const [accessToken, refreshToken, savedDeviceId, onboarded] =
        await Promise.all([
          SecureStore.getItemAsync(ACCESS_KEY),
          SecureStore.getItemAsync(REFRESH_KEY),
          SecureStore.getItemAsync(DEVICE_KEY),
          SecureStore.getItemAsync(ONBOARDING_KEY)
        ]);

      let deviceId = savedDeviceId;
      if (!deviceId) {
        deviceId = generateDeviceId();
        await SecureStore.setItemAsync(DEVICE_KEY, deviceId);
      }

      set({
        hydrated: true,
        onboarded: onboarded === "1",
        deviceId,
        accessToken,
        refreshToken
      });
    } catch {
      set({ hydrated: true });
    }
  },

  setSession: async (user, tokens) => {
    await Promise.all([
      SecureStore.setItemAsync(ACCESS_KEY, tokens.accessToken),
      SecureStore.setItemAsync(REFRESH_KEY, tokens.refreshToken)
    ]);
    set({
      user,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken
    });
  },

  updateTokens: async (tokens) => {
    await Promise.all([
      SecureStore.setItemAsync(ACCESS_KEY, tokens.accessToken),
      SecureStore.setItemAsync(REFRESH_KEY, tokens.refreshToken)
    ]);
    set({
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken
    });
  },

  completeOnboarding: async () => {
    await SecureStore.setItemAsync(ONBOARDING_KEY, "1");
    set({ onboarded: true });
  },

  setLocale: (locale) => set({ locale }),

  clearSession: async () => {
    await Promise.all([
      SecureStore.deleteItemAsync(ACCESS_KEY),
      SecureStore.deleteItemAsync(REFRESH_KEY)
    ]);
    set({ user: null, accessToken: null, refreshToken: null });
  }
}));
