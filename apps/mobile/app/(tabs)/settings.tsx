import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View
} from "react-native";
import type { GeminiKeyStatus } from "@cuplikin/shared";
import { apiRequest } from "../../lib/api";
import { t } from "../../lib/i18n";
import { useAuthStore } from "../../store/authStore";

export default function SettingsScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { locale, setLocale, refreshToken, deviceId, clearSession } =
    useAuthStore();
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);

  const keyQuery = useQuery({
    queryKey: ["gemini-key-status"],
    queryFn: () => apiRequest<GeminiKeyStatus>("/me/gemini-key")
  });

  const saveKeyMutation = useMutation({
    mutationFn: (apiKey: string) =>
      apiRequest<GeminiKeyStatus>("/me/gemini-key", {
        method: "PUT",
        body: JSON.stringify({ apiKey })
      }),
    onSuccess: (res) => {
      setApiKeyInput("");
      setFeedback(`Key tersimpan (akhiran ...${res.keyLast4}).`);
      void queryClient.invalidateQueries({ queryKey: ["gemini-key-status"] });
    },
    onError: (err) => {
      setFeedback(
        err instanceof Error ? err.message : "Gagal menyimpan Gemini API Key."
      );
    }
  });

  const deleteKeyMutation = useMutation({
    mutationFn: () =>
      apiRequest<GeminiKeyStatus>("/me/gemini-key", { method: "DELETE" }),
    onSuccess: () => {
      setFeedback("Gemini API Key berhasil dihapus dari server.");
      void queryClient.invalidateQueries({ queryKey: ["gemini-key-status"] });
    }
  });

  const handleLogout = async () => {
    if (refreshToken) {
      await apiRequest("/auth/logout", {
        method: "POST",
        skipAuth: true,
        body: JSON.stringify({ refreshToken, deviceId })
      }).catch(() => undefined);
    }
    await clearSession();
    router.replace("/(auth)/login");
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      "Hapus Akun Permanen",
      "Seluruh proyek, klip, dan API key terenkripsi akan dihapus permanen sesuai UU PDP.",
      [
        { text: "Batal", style: "cancel" },
        {
          text: "Hapus Akun",
          style: "destructive",
          onPress: async () => {
            await apiRequest("/me", { method: "DELETE" });
            await clearSession();
            router.replace("/(auth)/login");
          }
        }
      ]
    );
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <Text style={styles.cardTitle}>{t("geminiKeyTitle", locale)}</Text>
        <Text style={styles.hint}>{t("geminiKeyHint", locale)}</Text>
        <Text style={styles.status}>
          Status:{" "}
          {keyQuery.data?.configured
            ? `Aktif (...${keyQuery.data.keyLast4})`
            : "Belum diatur"}
        </Text>

        <TextInput
          style={styles.input}
          secureTextEntry
          autoCapitalize="none"
          placeholder="Tempel Gemini API Key (AIza...)"
          placeholderTextColor="#6B7280"
          value={apiKeyInput}
          onChangeText={setApiKeyInput}
        />

        {feedback ? <Text style={styles.feedback}>{feedback}</Text> : null}

        <View style={styles.row}>
          <Pressable
            style={styles.primaryBtn}
            disabled={saveKeyMutation.isPending || apiKeyInput.trim().length < 20}
            onPress={() => saveKeyMutation.mutate(apiKeyInput.trim())}
          >
            <Text style={styles.primaryText}>{t("saveKeyBtn", locale)}</Text>
          </Pressable>

          {keyQuery.data?.configured ? (
            <Pressable
              style={styles.dangerOutlineBtn}
              onPress={() => deleteKeyMutation.mutate()}
            >
              <Text style={styles.dangerText}>{t("deleteKeyBtn", locale)}</Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Bahasa / Language</Text>
        <View style={styles.row}>
          <Pressable
            style={[styles.langBtn, locale === "id" && styles.langActive]}
            onPress={() => setLocale("id")}
          >
            <Text style={styles.langText}>Bahasa Indonesia</Text>
          </Pressable>
          <Pressable
            style={[styles.langBtn, locale === "en" && styles.langActive]}
            onPress={() => setLocale("en")}
          >
            <Text style={styles.langText}>English</Text>
          </Pressable>
        </View>
      </View>

      <Pressable style={styles.navBtn} onPress={() => router.push("/styles")}>
        <Text style={styles.navText}>Gaya Saya & Preset Subtitle</Text>
      </Pressable>

      <Pressable style={styles.navBtn} onPress={() => router.push("/profiles")}>
        <Text style={styles.navText}>Profil Akun / Niche (Brand Kit)</Text>
      </Pressable>

      <Pressable style={styles.navBtn} onPress={() => router.push("/help")}>
        <Text style={styles.navText}>{t("helpTitle", locale)}</Text>
      </Pressable>

      <Pressable style={styles.navBtn} onPress={() => router.push("/legal")}>
        <Text style={styles.navText}>{t("legalTitle", locale)}</Text>
      </Pressable>

      <Pressable style={styles.navBtn} onPress={handleLogout}>
        <Text style={styles.navText}>{t("logoutBtn", locale)}</Text>
      </Pressable>

      <Pressable style={styles.dangerOutlineBtn} onPress={handleDeleteAccount}>
        <Text style={styles.dangerText}>{t("deleteAccountBtn", locale)}</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#0B0F17" },
  content: { padding: 16, gap: 14 },
  card: {
    backgroundColor: "#111827",
    borderColor: "#1F2937",
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
    gap: 10
  },
  cardTitle: { color: "#F9FAFB", fontSize: 16, fontWeight: "700" },
  hint: { color: "#9CA3AF", fontSize: 13 },
  status: { color: "#FACC15", fontSize: 13, fontWeight: "600" },
  input: {
    minHeight: 48,
    backgroundColor: "#0B0F17",
    borderColor: "#374151",
    borderWidth: 1,
    borderRadius: 10,
    color: "#F9FAFB",
    paddingHorizontal: 12
  },
  feedback: { color: "#38BDF8", fontSize: 13 },
  row: { flexDirection: "row", gap: 10, flexWrap: "wrap" },
  primaryBtn: {
    minHeight: 44,
    paddingHorizontal: 16,
    backgroundColor: "#FACC15",
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center"
  },
  primaryText: { color: "#0B0F17", fontWeight: "700" },
  dangerOutlineBtn: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderColor: "#EF4444",
    borderWidth: 1,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center"
  },
  dangerText: { color: "#F87171", fontWeight: "600" },
  langBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#374151",
    justifyContent: "center"
  },
  langActive: { borderColor: "#FACC15", backgroundColor: "#1F2937" },
  langText: { color: "#F9FAFB", fontSize: 14 },
  navBtn: {
    minHeight: 48,
    backgroundColor: "#111827",
    borderRadius: 10,
    paddingHorizontal: 16,
    justifyContent: "center"
  },
  navText: { color: "#F9FAFB", fontSize: 15, fontWeight: "600" }
});
