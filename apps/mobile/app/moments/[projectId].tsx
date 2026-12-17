import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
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
import { apiRequest } from "../../lib/api";

interface MomentItem {
  id: string;
  startSec: number;
  endSec: number;
  headline: string;
  caption: string;
  hashtags: string[];
  viralScore: number;
  reason: string;
  selected: boolean;
}

export default function MomentsScreen() {
  const { projectId } = useLocalSearchParams<{ projectId: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();

  const [manualStart, setManualStart] = useState("0");
  const [manualEnd, setManualEnd] = useState("30");
  const [manualHeadline, setManualHeadline] = useState("");
  const [autoHeadline, setAutoHeadline] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const projectQuery = useQuery({
    queryKey: ["project-meta", projectId],
    enabled: Boolean(projectId),
    queryFn: () =>
      apiRequest<{
        project: {
          id: string;
          sourceType: string;
          sourceUri: string | null;
        };
      }>(`/projects/${projectId}`)
  });

  const momentsQuery = useQuery({
    queryKey: ["moments", projectId],
    enabled: Boolean(projectId),
    queryFn: () =>
      apiRequest<{ moments: MomentItem[] }>(`/projects/${projectId}/moments`)
  });

  const needsSourceAttachment =
    projectQuery.data?.project.sourceType === "youtube_analysis" &&
    !projectQuery.data.project.sourceUri?.startsWith("gs://");

  const toggleMutation = useMutation({
    mutationFn: (input: { id: string; selected: boolean }) =>
      apiRequest(`/moments/${input.id}`, {
        method: "PATCH",
        body: JSON.stringify({ selected: input.selected })
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["moments", projectId] });
    }
  });

  const regenerateMutation = useMutation({
    mutationFn: (momentId: string) =>
      apiRequest(`/moments/${momentId}/regenerate`, { method: "POST" }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["moments", projectId] });
    }
  });

  const addManualMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/projects/${projectId}/moments`, {
        method: "POST",
        body: JSON.stringify({
          startSec: Number(manualStart),
          endSec: Number(manualEnd),
          headline: manualHeadline.trim() || undefined,
          autoHeadline
        })
      }),
    onSuccess: () => {
      setManualHeadline("");
      void queryClient.invalidateQueries({ queryKey: ["moments", projectId] });
    },
    onError: (err) => {
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal menambah momen manual."
      );
    }
  });

  const reAnalyzeMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/projects/${projectId}/analyze`, {
        method: "POST",
        body: JSON.stringify({})
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["moments", projectId] });
    }
  });

  const batchRenderMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ jobs: Array<{ id: string }> }>(
        `/projects/${projectId}/render`,
        {
          method: "POST",
          body: JSON.stringify({ framing: "face_follow" })
        }
      ),
    onSuccess: (res) => {
      const firstJobId = res.jobs[0]?.id;
      if (firstJobId) {
        router.push({
          pathname: "/jobs/[jobId]",
          params: { jobId: firstJobId }
        });
      } else {
        router.push({
          pathname: "/clips/[projectId]",
          params: { projectId }
        });
      }
    },
    onError: (err) => {
      setErrorMsg(
        err instanceof Error ? err.message : "Gagal memulai render batch."
      );
    }
  });

  if (momentsQuery.isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#FACC15" />
      </View>
    );
  }

  const moments = momentsQuery.data?.moments ?? [];

  return (
    <View style={styles.screen}>
      <FlatList
        data={moments}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={styles.manualBox}>
            {needsSourceAttachment ? (
              <View style={styles.attachBanner}>
                <Text style={styles.attachText}>
                  Hasil analisis link YouTube siap! Lampirkan file video berizin
                  lewat Galeri atau Drive untuk mulai render klip 9:16.
                </Text>
                <Pressable
                  style={styles.primarySmallBtn}
                  onPress={() =>
                    router.push({
                      pathname: "/input-video",
                      params: { attachProjectId: projectId }
                    })
                  }
                >
                  <Text style={styles.primarySmallText}>
                    Lampirkan Video (Galeri / Drive)
                  </Text>
                </Pressable>
              </View>
            ) : null}
            <Text style={styles.sectionTitle}>Potong Manual (F4)</Text>
            <View style={styles.row}>
              <TextInput
                style={[styles.input, styles.half]}
                keyboardType="numeric"
                placeholder="Mulai (detik)"
                placeholderTextColor="#6B7280"
                value={manualStart}
                onChangeText={setManualStart}
              />
              <TextInput
                style={[styles.input, styles.half]}
                keyboardType="numeric"
                placeholder="Selesai (detik)"
                placeholderTextColor="#6B7280"
                value={manualEnd}
                onChangeText={setManualEnd}
              />
            </View>
            <TextInput
              style={styles.input}
              placeholder="Headline (opsional jika AI aktif)"
              placeholderTextColor="#6B7280"
              value={manualHeadline}
              onChangeText={setManualHeadline}
            />
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Buatkan headline otomatis AI</Text>
              <Switch value={autoHeadline} onValueChange={setAutoHeadline} />
            </View>
            {errorMsg ? <Text style={styles.error}>{errorMsg}</Text> : null}
            <View style={styles.row}>
              <Pressable
                style={styles.secondaryBtn}
                onPress={() => addManualMutation.mutate()}
              >
                <Text style={styles.secondaryText}>Tambah Momen</Text>
              </Pressable>
              <Pressable
                style={styles.secondaryBtn}
                onPress={() => reAnalyzeMutation.mutate()}
              >
                <Text style={styles.secondaryText}>Auto Klip Ulang</Text>
              </Pressable>
            </View>
            <Pressable
              style={styles.secondaryBtn}
              onPress={() =>
                router.push({
                  pathname: "/brief/[projectId]",
                  params: { projectId }
                })
              }
            >
              <Text style={styles.secondaryText}>Mode Brief & Cek Kepatuhan</Text>
            </Pressable>
            <View style={styles.row}>
              <Pressable
                style={styles.primarySmallBtn}
                disabled={batchRenderMutation.isPending}
                onPress={() => batchRenderMutation.mutate()}
              >
                <Text style={styles.primarySmallText}>Buat Semua Klip Terpilih</Text>
              </Pressable>
              <Pressable
                style={styles.smallBtn}
                onPress={() =>
                  router.push({
                    pathname: "/clips/[projectId]",
                    params: { projectId }
                  })
                }
              >
                <Text style={styles.smallBtnText}>Hasil Klip</Text>
              </Pressable>
            </View>
          </View>
        }
        renderItem={({ item }) => (
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Text style={styles.score}>Skor Viral: {item.viralScore}</Text>
              <Switch
                value={item.selected}
                onValueChange={(val) =>
                  toggleMutation.mutate({ id: item.id, selected: val })
                }
              />
            </View>
            <Text style={styles.headline}>{item.headline}</Text>
            <Text style={styles.time}>
              {item.startSec}s - {item.endSec}s ({Math.round(item.endSec - item.startSec)}s)
            </Text>
            <Text style={styles.reason}>{item.reason}</Text>
            <View style={styles.row}>
              <Pressable
                style={styles.smallBtn}
                onPress={() => regenerateMutation.mutate(item.id)}
              >
                <Text style={styles.smallBtnText}>Buat Ulang Copy</Text>
              </Pressable>
              <Pressable
                style={styles.primarySmallBtn}
                onPress={() =>
                  router.push({
                    pathname: "/editor/[momentId]",
                    params: { projectId, momentId: item.id }
                  })
                }
              >
                <Text style={styles.primarySmallText}>Edit & Preview</Text>
              </Pressable>
            </View>
          </View>
        )}
        ListEmptyComponent={
          <Text style={styles.empty}>
            Belum ada kandidat momen. Jalankan Auto Klip atau tambah manual.
          </Text>
        }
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
  manualBox: {
    backgroundColor: "#111827",
    borderRadius: 12,
    padding: 14,
    gap: 10,
    marginBottom: 8
  },
  sectionTitle: { color: "#F9FAFB", fontSize: 16, fontWeight: "700" },
  row: { flexDirection: "row", gap: 10 },
  half: { flex: 1 },
  input: {
    minHeight: 44,
    backgroundColor: "#0B0F17",
    borderColor: "#374151",
    borderWidth: 1,
    borderRadius: 10,
    color: "#F9FAFB",
    paddingHorizontal: 12
  },
  switchRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center"
  },
  switchLabel: { color: "#D1D5DB", fontSize: 14 },
  error: { color: "#F87171", fontSize: 13 },
  secondaryBtn: {
    flex: 1,
    minHeight: 44,
    borderColor: "#38BDF8",
    borderWidth: 1,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center"
  },
  secondaryText: { color: "#38BDF8", fontWeight: "600" },
  card: {
    backgroundColor: "#111827",
    borderColor: "#1F2937",
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
    gap: 8
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center"
  },
  score: { color: "#FACC15", fontSize: 13, fontWeight: "700" },
  headline: { color: "#F9FAFB", fontSize: 17, fontWeight: "700" },
  time: { color: "#38BDF8", fontSize: 13 },
  reason: { color: "#9CA3AF", fontSize: 13 },
  smallBtn: {
    flex: 1,
    minHeight: 44,
    borderColor: "#4B5563",
    borderWidth: 1,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center"
  },
  smallBtnText: { color: "#F9FAFB", fontWeight: "600" },
  primarySmallBtn: {
    flex: 1,
    minHeight: 44,
    backgroundColor: "#FACC15",
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center"
  },
  primarySmallText: { color: "#0B0F17", fontWeight: "700" },
  empty: { color: "#9CA3AF", textAlign: "center", marginTop: 24 },
  attachBanner: {
    backgroundColor: "#1F2937",
    borderColor: "#FACC15",
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    gap: 10,
    marginBottom: 4
  },
  attachText: { color: "#FDE68A", fontSize: 13, lineHeight: 18 }
});
