import * as Clipboard from "expo-clipboard";
import * as FileSystem from "expo-file-system";
import * as MediaLibrary from "expo-media-library";
import * as Sharing from "expo-sharing";
import { useQuery } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View
} from "react-native";
import { formatCaptionForPlatform } from "@cuplikin/shared";
import { apiRequest } from "../../lib/api";

interface ClipItem {
  id: string;
  momentId: string;
  framing: string;
  status: string;
  durationSec: number | null;
  expiresAt: string;
}

interface MomentItem {
  id: string;
  headline: string;
  caption: string;
  hashtags: string[];
}

export default function ClipsResultScreen() {
  const { projectId } = useLocalSearchParams<{ projectId: string }>();
  const [platform, setPlatform] = useState<"tiktok" | "reels" | "shorts">(
    "tiktok"
  );
  const [busyId, setBusyId] = useState<string | null>(null);

  const detailQuery = useQuery({
    queryKey: ["project-detail", projectId],
    enabled: Boolean(projectId),
    refetchInterval: 4000,
    queryFn: () =>
      apiRequest<{
        clips: ClipItem[];
        moments: MomentItem[];
      }>(`/projects/${projectId}`)
  });

  const downloadLocalFile = async (clipId: string): Promise<string> => {
    const dl = await apiRequest<{ downloadUrl: string }>(
      `/clips/${clipId}/download`
    );
    const localUri = `${FileSystem.cacheDirectory}cuplikin-${clipId}.mp4`;
    const result = await FileSystem.downloadAsync(dl.downloadUrl, localUri);
    return result.uri;
  };

  const handleSaveToGallery = async (clipId: string) => {
    setBusyId(clipId);
    try {
      const perm = await MediaLibrary.requestPermissionsAsync();
      if (!perm.granted) {
        Alert.alert("Izin Galeri", "Izinkan akses galeri untuk menyimpan klip.");
        return;
      }
      const uri = await downloadLocalFile(clipId);
      await MediaLibrary.saveToLibraryAsync(uri);
      Alert.alert("Berhasil", "Klip tersimpan ke galeri.");
    } catch (err) {
      Alert.alert(
        "Gagal",
        err instanceof Error ? err.message : "Gagal menyimpan klip."
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleShare = async (clipId: string, captionText: string) => {
    setBusyId(clipId);
    try {
      await Clipboard.setStringAsync(captionText);
      const uri = await downloadLocalFile(clipId);
      await Sharing.shareAsync(uri, {
        mimeType: "video/mp4",
        dialogTitle: "Bagikan Klip (Caption sudah disalin)"
      });
    } catch (err) {
      Alert.alert(
        "Gagal",
        err instanceof Error ? err.message : "Gagal membagikan klip."
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDownloadAll = async () => {
    const readyClips = (detailQuery.data?.clips ?? []).filter(
      (c) => c.status === "completed"
    );
    if (readyClips.length === 0) return;
    const perm = await MediaLibrary.requestPermissionsAsync();
    if (!perm.granted) return;

    for (const c of readyClips) {
      const uri = await downloadLocalFile(c.id);
      await MediaLibrary.saveToLibraryAsync(uri);
    }
    Alert.alert("Selesai", `${readyClips.length} klip disimpan ke galeri.`);
  };

  if (detailQuery.isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#FACC15" />
      </View>
    );
  }

  const clips = detailQuery.data?.clips ?? [];
  const momentsById = new Map(
    (detailQuery.data?.moments ?? []).map((m) => [m.id, m])
  );

  return (
    <View style={styles.screen}>
      <View style={styles.topBar}>
        {(["tiktok", "reels", "shorts"] as const).map((p) => (
          <Pressable
            key={p}
            style={[styles.tabBtn, platform === p && styles.tabActive]}
            onPress={() => setPlatform(p)}
          >
            <Text style={styles.tabText}>{p.toUpperCase()}</Text>
          </Pressable>
        ))}
      </View>

      <FlatList
        data={clips}
        keyExtractor={(c) => c.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          clips.some((c) => c.status === "completed") ? (
            <Pressable style={styles.downloadAllBtn} onPress={handleDownloadAll}>
              <Text style={styles.downloadAllText}>Unduh Semua Klip</Text>
            </Pressable>
          ) : null
        }
        renderItem={({ item }) => {
          const moment = momentsById.get(item.momentId);
          const readyCaption = formatCaptionForPlatform({
            caption: moment?.caption ?? "",
            hashtags: moment?.hashtags ?? [],
            platform
          });
          const remainingHours = Math.max(
            0,
            Math.round(
              ((new Date(item.expiresAt).getTime() - Date.now()) / 3_600_000) *
                10
            ) / 10
          );

          return (
            <View style={styles.card}>
              <Text style={styles.title}>
                {moment?.headline ?? "Klip Cuplikin"}
              </Text>
              <Text style={styles.meta}>
                Status: {item.status} | Bingkai: {item.framing} | Hapus otomatis
                dalam {remainingHours} jam
              </Text>
              <Text style={styles.caption} numberOfLines={3}>
                {readyCaption}
              </Text>

              <View style={styles.row}>
                <Pressable
                  style={styles.secondaryBtn}
                  onPress={() => void Clipboard.setStringAsync(readyCaption)}
                >
                  <Text style={styles.secondaryText}>Salin Caption</Text>
                </Pressable>
                {item.status === "completed" ? (
                  <>
                    <Pressable
                      style={styles.primaryBtn}
                      disabled={busyId === item.id}
                      onPress={() => handleSaveToGallery(item.id)}
                    >
                      <Text style={styles.primaryText}>Simpan</Text>
                    </Pressable>
                    <Pressable
                      style={styles.primaryBtn}
                      disabled={busyId === item.id}
                      onPress={() => handleShare(item.id, readyCaption)}
                    >
                      <Text style={styles.primaryText}>Bagikan</Text>
                    </Pressable>
                  </>
                ) : null}
              </View>
            </View>
          );
        }}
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
  topBar: { flexDirection: "row", gap: 8, padding: 14 },
  tabBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#374151",
    alignItems: "center",
    justifyContent: "center"
  },
  tabActive: { borderColor: "#FACC15", backgroundColor: "#111827" },
  tabText: { color: "#F9FAFB", fontWeight: "700", fontSize: 12 },
  list: { paddingHorizontal: 14, paddingBottom: 24, gap: 12 },
  downloadAllBtn: {
    minHeight: 46,
    backgroundColor: "#38BDF8",
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8
  },
  downloadAllText: { color: "#0B0F17", fontWeight: "700", fontSize: 15 },
  card: {
    backgroundColor: "#111827",
    borderColor: "#1F2937",
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
    gap: 8
  },
  title: { color: "#F9FAFB", fontSize: 16, fontWeight: "700" },
  meta: { color: "#FACC15", fontSize: 12 },
  caption: { color: "#D1D5DB", fontSize: 13 },
  row: { flexDirection: "row", gap: 8, marginTop: 4 },
  secondaryBtn: {
    flex: 1,
    minHeight: 44,
    borderWidth: 1,
    borderColor: "#38BDF8",
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center"
  },
  secondaryText: { color: "#38BDF8", fontWeight: "600", fontSize: 12 },
  primaryBtn: {
    flex: 1,
    minHeight: 44,
    backgroundColor: "#FACC15",
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center"
  },
  primaryText: { color: "#0B0F17", fontWeight: "700", fontSize: 13 }
});
