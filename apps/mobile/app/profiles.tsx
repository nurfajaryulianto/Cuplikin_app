import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View
} from "react-native";
import { apiRequest } from "../lib/api";

interface ProfileItem {
  id: string;
  name: string;
  niche: string;
  handles: { tiktok?: string; instagram?: string; youtube?: string };
  brandKit: { watermark?: string; defaultSource?: string };
  defaultHashtags: string[];
}

export default function ProfilesScreen() {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [niche, setNiche] = useState("");
  const [tiktok, setTiktok] = useState("");
  const [watermark, setWatermark] = useState("");
  const [defaultSource, setDefaultSource] = useState("");
  const [hashtagsRaw, setHashtagsRaw] = useState("");

  const profilesQuery = useQuery({
    queryKey: ["profiles"],
    queryFn: () => apiRequest<{ profiles: ProfileItem[] }>("/profiles")
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest("/profiles", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          niche: niche.trim(),
          handles: { tiktok: tiktok.trim() || undefined },
          brandKit: {
            watermark: watermark.trim() || undefined,
            defaultSource: defaultSource.trim() || undefined
          },
          defaultHashtags: hashtagsRaw
            .split(/\s+/)
            .map((t) => t.trim())
            .filter(Boolean)
        })
      }),
    onSuccess: () => {
      setName("");
      setNiche("");
      setTiktok("");
      setWatermark("");
      setDefaultSource("");
      setHashtagsRaw("");
      void queryClient.invalidateQueries({ queryKey: ["profiles"] });
    }
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/profiles/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["profiles"] });
    }
  });

  if (profilesQuery.isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#FACC15" />
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <FlatList
        data={profilesQuery.data?.profiles ?? []}
        keyExtractor={(p) => p.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={styles.form}>
            <Text style={styles.title}>Profil Akun / Brand Kit (Maks 10)</Text>
            <TextInput
              style={styles.input}
              placeholder="Nama Profil (misal: Clipper Podcast Tech)"
              placeholderTextColor="#6B7280"
              value={name}
              onChangeText={setName}
            />
            <TextInput
              style={styles.input}
              placeholder="Niche (misal: Teknologi & AI)"
              placeholderTextColor="#6B7280"
              value={niche}
              onChangeText={setNiche}
            />
            <TextInput
              style={styles.input}
              placeholder="Handle TikTok (@handle)"
              placeholderTextColor="#6B7280"
              value={tiktok}
              onChangeText={setTiktok}
            />
            <TextInput
              style={styles.input}
              placeholder="Watermark Default"
              placeholderTextColor="#6B7280"
              value={watermark}
              onChangeText={setWatermark}
            />
            <TextInput
              style={styles.input}
              placeholder="Sumber Video Default (Channel)"
              placeholderTextColor="#6B7280"
              value={defaultSource}
              onChangeText={setDefaultSource}
            />
            <TextInput
              style={styles.input}
              placeholder="Hashtag Default (pisahkan spasi)"
              placeholderTextColor="#6B7280"
              value={hashtagsRaw}
              onChangeText={setHashtagsRaw}
            />
            <Pressable
              style={styles.primaryBtn}
              disabled={name.trim().length < 2 || niche.trim().length < 2}
              onPress={() => createMutation.mutate()}
            >
              <Text style={styles.primaryText}>Tambah Profil</Text>
            </Pressable>
          </View>
        }
        renderItem={({ item }) => (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{item.name}</Text>
            <Text style={styles.meta}>Niche: {item.niche}</Text>
            <Text style={styles.meta}>
              Watermark: {item.brandKit.watermark ?? "-"} | Sumber:{" "}
              {item.brandKit.defaultSource ?? "-"}
            </Text>
            <Pressable
              style={styles.deleteBtn}
              onPress={() => deleteMutation.mutate(item.id)}
            >
              <Text style={styles.deleteText}>Hapus Profil</Text>
            </Pressable>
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
