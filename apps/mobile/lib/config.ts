import Constants from "expo-constants";

const extra = (Constants.expoConfig?.extra ?? {}) as Record<string, string | undefined>;

export const MOBILE_CONFIG = {
  apiBaseUrl:
    process.env.EXPO_PUBLIC_API_URL ??
    extra.apiBaseUrl ??
    "http://localhost:3000",
  whatsappAdmin:
    process.env.EXPO_PUBLIC_WHATSAPP_ADMIN ??
    extra.whatsappAdmin ??
    "",
  googleWebClientId:
    process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ??
    extra.googleWebClientId ??
    ""
} as const;
