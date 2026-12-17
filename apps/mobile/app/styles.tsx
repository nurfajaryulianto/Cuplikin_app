import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View
} from "react-native";
import type { StyleConfig, SubtitleStylePreset } from "@cuplikin/shared";
import { apiRequest } from "../lib/api";

interface StyleItem {
  id: string;
  userId: string | null;
  name: string;
  config: StyleConfig;
}

const PRESETS: SubtitleStylePreset[] = [
  "karaoke_1_line",
  "karaoke_2_line",
  "big_word",
  "box_highlight"
];

export default function StylesScreen() {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [preset, setPreset] = useState<SubtitleStylePreset>("karaoke_2_line");
  const [highlightColor, setHighlightColor] = useState("#FACC15");
  const [emojiEnabled, setEmojiEnabled] = useState(false);
  const [profanityFilterEnabled, setProfanityFilterEnabled] = useState(false);

  const stylesQuery = useQuery({
    queryKey: ["styles"],
    queryFn: () => apiRequest<{ styles: StyleItem[] }>("/styles")
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest("/styles", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          config: {
            subtitleStyle: preset,
            fontFamily: "Inter",
            fontSize: 44,
            primaryColor: "#FFFFFF",
            highlightColor,
            backgroundColor: "#111827",
            subtitlePosition: "bottom",
            headlineMode: "intro_4s",
            emojiEnabled,
            profanityFilterEnabled
          }
        })
      }),
    onSuccess: () => {
      setName("");
      void queryClient.invalidateQueries({ queryKey: ["styles"] });
    }
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/styles/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["styles"] });
    }
  });

  if (stylesQuery.isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#FACC15" />
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <FlatList
        data={stylesQuery.data?.styles ?? []}
        keyExtractor={(s) => s.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={styles.form}>
            <Text style={styles.title}>Buat Gaya Sendiri (Maks 10)</Text>
            <TextInput
              style={styles.input}
              placeholder="Nama gaya (misal: Podcast Viral)"
              placeholderTextColor="#6B7280"
              value={name}
              onChangeText={setName}
            />
            <View style={styles.chips}>
              {PRESETS.map((p) => (
                <Pressable
                  key={p}
                  style={[styles.chip, preset === p && styles.chipActive]}
                  onPress={() => setPreset(p)}
                >
                  <Text style={styles.chipText}>{p}</Text>
                </Pressable>
              ))}
            </View>
            <TextInput
              style={styles.input}
              placeholder="Warna Sorot (#FACC15)"
              placeholderTextColor="#6B7280"
              value={highlightColor}
              onChangeText={setHighlightColor}
            />
            <View style={styles.switchRow}>
              <Text style={styles.label}>Tambah Emoji Otomatis</Text>
              <Switch value={emojiEnabled} onValueChange={setEmojiEnabled} />
            </View>
            <View style={styles.switchRow}>
              <Text style={styles.label}>Sensor Kata Kasar</Text>
              <Switch
                value={profanityFilterEnabled}
                onValueChange={setProfanityFilterEnabled}
              />
            </View>
            <Pressable
              style={styles.primaryBtn}
              disabled={name.trim().length < 2}
              onPress={() => createMutation.mutate()}
            >
              <Text style={styles.primaryText}>Simpan Gaya</Text>
            </Pressable>
          </View>
        }
        renderItem={({ item }) => (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>
              {item.name} {item.userId === null ? "(Bawaan)" : ""}
            </Text>
            <Text style={styles.meta}>
              Preset: {item.config.subtitleStyle} | Font: {item.config.fontFamily}
            </Text>
            {item.userId !== null ? (
              <Pressable
                style={styles.deleteBtn}
                onPress={() => deleteMutation.mutate(item.id)}
              >
                <Text style={styles.deleteText}>Hapus Gaya</Text>
              </Pressable>
            ) : null}
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#0B0F17" },
  center: {
    flex: 1,
    backgroundColor: "#0B0F17",
    alignItems: "center",
    justifyContent: "center"
  },
  list: { padding: 16, gap: 12 },
  form: {
    backgroundColor: "#111827",
    borderRadius: 12,
    padding: 16,
    gap: 10,
    marginBottom: 8
  },
  title: { color: "#F9FAFB", fontSize: 16, fontWeight: "700" },
  input: {
    minHeight: 46,
    backgroundColor: "#0B0F17",
    borderColor: "#374151",
    borderWidth: 1,
    borderRadius: 10,
    color: "#F9FAFB",
    paddingHorizontal: 12
  },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    minHeight: 44,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#374151",
    justifyContent: "center"
  },
  chipActive: { borderColor: "#FACC15", backgroundColor: "#1F2937" },
  chipText: { color: "#F9FAFB", fontSize: 12 },
  switchRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center"
  },
  label: { color: "#D1D5DB", fontSize: 14 },
  primaryBtn: {
    minHeight: 46,
    backgroundColor: "#FACC15",
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center"
  },
  primaryText: { color: "#0B0F17", fontWeight: "700" },
  card: {
    backgroundColor: "#111827",
    borderRadius: 12,
    padding: 14,
    gap: 6
  },
  cardTitle: { color: "#F9FAFB", fontSize: 15, fontWeight: "700" },
  meta: { color: "#9CA3AF", fontSize: 13 },
  deleteBtn: { minHeight: 44, justifyContent: "center" },
  deleteText: { color: "#F87171", fontWeight: "600" }
});
