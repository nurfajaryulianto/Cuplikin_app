import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system";
import { useMutation } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View
} from "react-native";
import type { BriefRuleCheckItem, BriefRules } from "@cuplikin/shared";
import { apiRequest } from "../../lib/api";

interface BriefResponse {
  brief: {
    id: string;
    rules: BriefRules;
    checkResults: Array<{
      momentId: string;
      headline: string;
      allPassed: boolean;
      items: BriefRuleCheckItem[];
    }>;
  };
}

export default function BriefModeScreen() {
  const { projectId } = useLocalSearchParams<{ projectId: string }>();
  const [rawText, setRawText] = useState("");
  const [briefId, setBriefId] = useState<string | null>(null);
  const [rules, setRules] = useState<BriefRules | null>(null);
  const [checkResults, setCheckResults] = useState<
    BriefResponse["brief"]["checkResults"]
  >([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const extractMutation = useMutation({
    mutationFn: (payload: { rawText?: string; rawFileUri?: string }) =>
      apiRequest<BriefResponse>("/briefs", {
        method: "POST",
        body: JSON.stringify({ projectId, ...payload })
      }),
    onSuccess: (res) => {
      setErrorMsg(null);
      setBriefId(res.brief.id);
      setRules(res.brief.rules);
    },
    onError: (err) => {
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal mengekstrak brief."
      );
    }
  });

  const handleUploadBriefFile = async () => {
    const picked = await DocumentPicker.getDocumentAsync({
      type: ["application/pdf", "image/jpeg", "image/png", "image/webp"],
      copyToCacheDirectory: false
    });
    if (picked.canceled || !picked.assets[0]) return;
    const asset = picked.assets[0];
    const mimeType = asset.mimeType ?? "application/pdf";

    const init = await apiRequest<{ uploadUrl: string; gcsUri: string }>(
      "/briefs/upload-init",
      {
        method: "POST",
        body: JSON.stringify({
          projectId,
          fileName: asset.name,
          mimeType
        })
      }
    );

    await FileSystem.uploadAsync(init.uploadUrl, asset.uri, {
      httpMethod: "PUT",
      uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
      headers: { "Content-Type": mimeType }
    });

    extractMutation.mutate({ rawFileUri: init.gcsUri });
  };

  const checkMutation = useMutation({
    mutationFn: async () => {
      if (!briefId || !rules) return null;
      await apiRequest(`/briefs/${briefId}`, {
        method: "PATCH",
        body: JSON.stringify(rules)
      });
      return apiRequest<BriefResponse>(`/briefs/${briefId}/check`, {
        method: "POST"
      });
    },
    onSuccess: (res) => {
      if (res) {
        setCheckResults(res.brief.checkResults);
      }
    }
  });

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Mode Brief Clipper (F5)</Text>

      <Pressable style={styles.secondaryBtn} onPress={handleUploadBriefFile}>
        <Text style={styles.secondaryText}>Unggah Foto / PDF Brief</Text>
      </Pressable>

      <TextInput
        style={[styles.input, styles.multiline]}
        multiline
        placeholder="Atau tempel teks brief program clipper di sini..."
        placeholderTextColor="#6B7280"
        value={rawText}
        onChangeText={setRawText}
      />

      <Pressable
        style={styles.primaryBtn}
        disabled={rawText.trim().length < 10}
        onPress={() => extractMutation.mutate({ rawText })}
      >
        <Text style={styles.primaryText}>Ekstrak Aturan Brief via AI</Text>
      </Pressable>

      {errorMsg ? <Text style={styles.error}>{errorMsg}</Text> : null}

      {rules ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Hasil Ekstraksi (Bisa Dikoreksi)</Text>
          <Text style={styles.meta}>
            Durasi: {rules.durasi_min}s - {rules.durasi_max}s | Rasio:{" "}
            {rules.rasio}
          </Text>
          <Text style={styles.meta}>
            Hashtag Wajib: {rules.hashtag_wajib.join(" ") || "-"}
          </Text>
          <Text style={styles.meta}>
            Mention Wajib: {rules.mention_wajib.join(" ") || "-"}
          </Text>
          <Text style={styles.meta}>
            Sumber Wajib: {rules.sumber_wajib ?? "-"}
          </Text>

          <Pressable
            style={styles.primaryBtn}
            onPress={() => checkMutation.mutate()}
          >
            <Text style={styles.primaryText}>Cek Kepatuhan Semua Klip</Text>
          </Pressable>
        </View>
      ) : null}

      {checkResults.map((res) => (
        <View key={res.momentId} style={styles.card}>
          <Text style={styles.cardTitle}>
            {res.headline} ({res.allPassed ? "LULUS" : "PERLU PERBAIKAN"})
          </Text>
          {res.items.map((item, idx) => (
            <Text
              key={`${res.momentId}-${idx}`}
              style={item.passed ? styles.pass : styles.fail}
            >
              {item.passed ? "[LULUS]" : "[GAGAL]"} {item.rule}: {item.detail}
            </Text>
          ))}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#0B0F17" },
  content: { padding: 16, gap: 12 },
  title: { color: "#F9FAFB", fontSize: 18, fontWeight: "700" },
  input: {
    minHeight: 46,
    backgroundColor: "#111827",
    borderColor: "#374151",
    borderWidth: 1,
    borderRadius: 10,
    color: "#F9FAFB",
    paddingHorizontal: 12
  },
  multiline: { minHeight: 110, paddingVertical: 10, textAlignVertical: "top" },
  secondaryBtn: {
    minHeight: 46,
    borderColor: "#38BDF8",
    borderWidth: 1,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center"
  },
  secondaryText: { color: "#38BDF8", fontWeight: "700" },
  primaryBtn: {
    minHeight: 46,
    backgroundColor: "#FACC15",
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center"
  },
  primaryText: { color: "#0B0F17", fontWeight: "700" },
  error: { color: "#F87171", fontSize: 13 },
  card: {
    backgroundColor: "#111827",
    borderRadius: 12,
    padding: 14,
    gap: 8
  },
  cardTitle: { color: "#F9FAFB", fontSize: 15, fontWeight: "700" },
  meta: { color: "#D1D5DB", fontSize: 13 },
  pass: { color: "#4ADE80", fontSize: 13 },
  fail: { color: "#F87171", fontSize: 13 }
});
