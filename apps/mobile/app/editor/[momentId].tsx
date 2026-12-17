import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useVideoPlayer, VideoView } from "expo-video";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View
} from "react-native";
import type { FramingMode, StyleConfig, TranscriptWord } from "@cuplikin/shared";
import { apiRequest } from "../../lib/api";

interface PreviewPayload {
  proxyUrl: string | null;
  isProxyReady: boolean;
  moment: {
    id: string;
    startSec: number;
    endSec: number;
    headline: string;
  } | null;
  words: TranscriptWord[];
}

interface StyleItem {
  id: string;
  name: string;
  config: StyleConfig;
}

interface ProfileItem {
  id: string;
  defaultStyleId: string | null;
  brandKit: { watermark?: string; defaultSource?: string };
}

const FRAMING_OPTIONS: Array<{ id: FramingMode; label: string }> = [
  { id: "face_follow", label: "Face-Follow" },
  { id: "podcast_2_person", label: "Podcast 2 Orang" },
  { id: "blur", label: "Blur" },
  { id: "color", label: "Warna" },
  { id: "center_crop", label: "Center Crop" }
];

export default function ClipEditorScreen() {
  const { momentId, projectId } = useLocalSearchParams<{
    momentId: string;
    projectId: string;
  }>();
  const router = useRouter();
  const queryClient = useQueryClient();

  const [headline, setHeadline] = useState("");
  const [startSec, setStartSec] = useState("0");
  const [endSec, setEndSec] = useState("30");
  const [subtitleText, setSubtitleText] = useState("");
  const [framing, setFraming] = useState<FramingMode>("face_follow");
  const [selectedStyleId, setSelectedStyleId] = useState<string | null>(null);
  const [watermarkText, setWatermarkText] = useState("");
  const [sourceChannelText, setSourceChannelText] = useState("");
  const [showSafeZone, setShowSafeZone] = useState(true);
  const [playbackSec, setPlaybackSec] = useState(0);
  const [feedback, setFeedback] = useState<string | null>(null);

  const previewQuery = useQuery({
    queryKey: ["preview", projectId, momentId],
    enabled: Boolean(projectId && momentId),
    queryFn: () =>
      apiRequest<PreviewPayload>(`/projects/${projectId}/preview`, {
        method: "POST",
        body: JSON.stringify({ momentId })
      })
  });

  const stylesQuery = useQuery({
    queryKey: ["styles"],
    queryFn: () => apiRequest<{ styles: StyleItem[] }>("/styles")
  });

  const projectQuery = useQuery({
    queryKey: ["project-editor-meta", projectId],
    enabled: Boolean(projectId),
    queryFn: () =>
      apiRequest<{ project: { profileId: string | null } }>(
        `/projects/${projectId}`
      )
  });

  const profilesQuery = useQuery({
    queryKey: ["profiles"],
    enabled: Boolean(projectQuery.data?.project.profileId),
    queryFn: () => apiRequest<{ profiles: ProfileItem[] }>("/profiles")
  });

  useEffect(() => {
    const m = previewQuery.data?.moment;
    if (m) {
      setHeadline(m.headline);
      setStartSec(String(m.startSec));
      setEndSec(String(m.endSec));
    }
    const words = previewQuery.data?.words ?? [];
    if (words.length > 0) {
      setSubtitleText(words.map((w) => w.word).join(" "));
    }
  }, [previewQuery.data]);

  // Apply Brand Kit defaults from project profile when loaded
  useEffect(() => {
    const profileId = projectQuery.data?.project.profileId;
    if (!profileId || !profilesQuery.data?.profiles) return;
    const matched = profilesQuery.data.profiles.find((p) => p.id === profileId);
    if (!matched) return;
    if (!watermarkText && matched.brandKit.watermark) {
      setWatermarkText(matched.brandKit.watermark);
    }
    if (!sourceChannelText && matched.brandKit.defaultSource) {
      setSourceChannelText(matched.brandKit.defaultSource);
    }
    if (!selectedStyleId && matched.defaultStyleId) {
      setSelectedStyleId(matched.defaultStyleId);
    }
  }, [
    projectQuery.data?.project.profileId,
    profilesQuery.data?.profiles,
    watermarkText,
    sourceChannelText,
    selectedStyleId
  ]);

  const player = useVideoPlayer(previewQuery.data?.proxyUrl ?? null, (p) => {
    p.loop = true;
  });

  useEffect(() => {
    const timer = setInterval(() => {
      if (typeof player.currentTime === "number") {
        setPlaybackSec(player.currentTime);
      }
    }, 150);
    return () => clearInterval(timer);
  }, [player]);

  const saveSubtitleMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/projects/${projectId}/transcript`, {
        method: "PATCH",
        body: JSON.stringify({
          startSec: Number(startSec),
          endSec: Number(endSec),
          editedText: subtitleText
        })
      }),
    onSuccess: () => {
      setFeedback("Subtitle diperbarui & disinkronkan.");
      void queryClient.invalidateQueries({
        queryKey: ["preview", projectId, momentId]
      });
    }
  });

  const renderMutation = useMutation({
    mutationFn: async () => {
      await apiRequest(`/moments/${momentId}`, {
        method: "PATCH",
        body: JSON.stringify({
          startSec: Number(startSec),
          endSec: Number(endSec),
          headline: headline.trim()
        })
      });
      return apiRequest<{ jobs: Array<{ id: string }> }>(
        `/projects/${projectId}/render`,
        {
          method: "POST",
          body: JSON.stringify({
            momentIds: [momentId],
            styleId: selectedStyleId ?? undefined,
            framing,
            watermarkText: watermarkText.trim() || undefined,
            sourceChannelText: sourceChannelText.trim() || undefined
          })
        }
      );
    },
    onSuccess: (res) => {
      const firstJobId = res.jobs[0]?.id;
      if (firstJobId) {
        router.replace({
          pathname: "/jobs/[jobId]",
          params: { jobId: firstJobId }
        });
      } else {
        router.replace({
          pathname: "/clips/[projectId]",
          params: { projectId }
        });
      }
    },
    onError: (err) => {
      setFeedback(
        err instanceof Error ? err.message : "Gagal memulai render final."
      );
    }
  });

  if (previewQuery.isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#FACC15" />
      </View>
    );
  }

  const words = previewQuery.data?.words ?? [];
  const activeStyle = (stylesQuery.data?.styles ?? []).find(
    (s) => s.id === selectedStyleId
  )?.config;
  const highlightColor = activeStyle?.highlightColor ?? "#FACC15";

  const activeWordIdx = words.findIndex(
    (w) => playbackSec >= w.start && playbackSec <= w.end
  );
  const windowStart = Math.max(0, activeWordIdx >= 0 ? activeWordIdx - 2 : 0);
  const visibleWords = words.slice(windowStart, windowStart + 6);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.previewBox}>
        {previewQuery.data?.proxyUrl ? (
          <VideoView
            style={styles.video}
            player={player}
            contentFit="cover"
            nativeControls
          />
        ) : (
          <Text style={styles.noProxy}>Proxy 360p belum tersedia</Text>
        )}

        <View pointerEvents="none" style={styles.overlayLayer}>
          {watermarkText ? (
            <Text style={styles.watermarkOverlay}>{watermarkText}</Text>
          ) : null}
          {headline ? (
            <Text style={styles.headlineOverlay}>{headline}</Text>
          ) : null}
          {visibleWords.length > 0 ? (
            <Text style={styles.subtitleOverlay}>
              {visibleWords.map((w, idx) => {
                const isActive = windowStart + idx === activeWordIdx;
                return (
                  <Text
                    key={`${w.start}-${idx}`}
                    style={isActive ? { color: highlightColor } : undefined}
                  >
                    {idx > 0 ? " " : ""}
                    {w.word}
                  </Text>
                );
              })}
            </Text>
          ) : subtitleText ? (
            <Text style={styles.subtitleOverlay} numberOfLines={2}>
              {subtitleText}
            </Text>
          ) : null}
          {showSafeZone ? <View style={styles.safeZoneGuide} /> : null}
        </View>
      </View>

      <View style={styles.switchRow}>
        <Text style={styles.label}>Tampilkan Safe Zone TikTok/Reels/Shorts</Text>
        <Switch value={showSafeZone} onValueChange={setShowSafeZone} />
      </View>

      <Text style={styles.label}>Headline Hook</Text>
      <TextInput
        style={styles.input}
        value={headline}
        onChangeText={setHeadline}
      />

      <View style={styles.row}>
        <View style={styles.half}>
          <Text style={styles.label}>Mulai (detik)</Text>
          <TextInput
            style={styles.input}
            keyboardType="numeric"
            value={startSec}
            onChangeText={setStartSec}
          />
        </View>
        <View style={styles.half}>
          <Text style={styles.label}>Selesai (detik)</Text>
          <TextInput
            style={styles.input}
            keyboardType="numeric"
            value={endSec}
            onChangeText={setEndSec}
          />
        </View>
      </View>

      <Text style={styles.label}>Gaya Subtitle</Text>
      <View style={styles.chips}>
        {(stylesQuery.data?.styles ?? []).map((st) => (
          <Pressable
            key={st.id}
            style={[
              styles.chip,
              selectedStyleId === st.id && styles.chipActive
            ]}
            onPress={() => setSelectedStyleId(st.id)}
          >
            <Text style={styles.chipText}>{st.name}</Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.label}>Koreksi Teks Subtitle</Text>
      <TextInput
        style={[styles.input, styles.multiline]}
        multiline
        value={subtitleText}
        onChangeText={setSubtitleText}
      />
      <Pressable
        style={styles.secondaryBtn}
        onPress={() => saveSubtitleMutation.mutate()}
      >
        <Text style={styles.secondaryText}>Simpan Koreksi Subtitle</Text>
      </Pressable>

      <Text style={styles.label}>Bingkai 9:16</Text>
      <View style={styles.chips}>
        {FRAMING_OPTIONS.map((opt) => (
          <Pressable
            key={opt.id}
            style={[styles.chip, framing === opt.id && styles.chipActive]}
            onPress={() => setFraming(opt.id)}
          >
            <Text style={styles.chipText}>{opt.label}</Text>
          </Pressable>
        ))}
      </View>

      <TextInput
        style={styles.input}
        placeholder="Watermark akun (opsional, misal @cuplikin)"
        placeholderTextColor="#6B7280"
        value={watermarkText}
        onChangeText={setWatermarkText}
      />
      <TextInput
        style={styles.input}
        placeholder="Sumber video (nama channel asli)"
        placeholderTextColor="#6B7280"
        value={sourceChannelText}
        onChangeText={setSourceChannelText}
      />

      {feedback ? <Text style={styles.feedback}>{feedback}</Text> : null}

      <Pressable
        style={styles.primaryBtn}
        disabled={renderMutation.isPending}
        onPress={() => renderMutation.mutate()}
      >
        <Text style={styles.primaryText}>Buat Klip Final (1080x1920)</Text>
      </Pressable>
    </ScrollView>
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
  content: { padding: 16, gap: 12 },
  previewBox: {
    width: "100%",
    aspectRatio: 9 / 16,
    maxHeight: 420,
    alignSelf: "center",
    backgroundColor: "#111827",
    borderRadius: 14,
    overflow: "hidden",
    justifyContent: "center",
    alignItems: "center"
  },
  video: { width: "100%", height: "100%" },
  noProxy: { color: "#9CA3AF" },
  overlayLayer: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: "space-between",
    padding: 16
  },
  watermarkOverlay: {
    color: "rgba(255,255,255,0.8)",
    fontSize: 12,
    textAlign: "center"
  },
  headlineOverlay: {
    color: "#FACC15",
    backgroundColor: "rgba(0,0,0,0.55)",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    fontSize: 15,
    fontWeight: "700",
    textAlign: "center"
  },
  subtitleOverlay: {
    color: "#FFFFFF",
    backgroundColor: "rgba(0,0,0,0.65)",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    fontSize: 15,
    fontWeight: "700",
    textAlign: "center",
    marginBottom: 38
  },
  safeZoneGuide: {
    position: "absolute",
    top: 48,
    left: 16,
    right: 64,
    bottom: 92,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "rgba(248,113,113,0.75)",
    borderRadius: 8
  },
  switchRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center"
  },
  label: { color: "#D1D5DB", fontSize: 14, fontWeight: "600" },
  row: { flexDirection: "row", gap: 10 },
  half: { flex: 1, gap: 6 },
  input: {
    minHeight: 46,
    backgroundColor: "#111827",
    borderColor: "#374151",
    borderWidth: 1,
    borderRadius: 10,
    color: "#F9FAFB",
    paddingHorizontal: 12
  },
  multiline: { minHeight: 88, paddingVertical: 10, textAlignVertical: "top" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#374151",
    justifyContent: "center"
  },
  chipActive: { borderColor: "#FACC15", backgroundColor: "#1F2937" },
  chipText: { color: "#F9FAFB", fontSize: 13 },
  secondaryBtn: {
    minHeight: 44,
    borderColor: "#38BDF8",
    borderWidth: 1,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center"
  },
  secondaryText: { color: "#38BDF8", fontWeight: "600" },
  feedback: { color: "#38BDF8", fontSize: 13 },
  primaryBtn: {
    minHeight: 48,
    backgroundColor: "#FACC15",
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center"
  },
  primaryText: { color: "#0B0F17", fontSize: 16, fontWeight: "700" }
});
