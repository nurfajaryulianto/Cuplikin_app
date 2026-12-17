import { useMutation, useQuery } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View
} from "react-native";
import { apiRequest } from "../../lib/api";
import { MOBILE_CONFIG } from "../../lib/config";
import { useAuthStore } from "../../store/authStore";

interface JobStatusResponse {
  job: {
    id: string;
    projectId: string;
    type: string;
    status: "queued" | "active" | "completed" | "failed";
    progress: number;
    errorMessage: string | null;
  };
  stageLabel: string;
  estimatedRemainingSec: number;
}

interface SseEventData {
  jobId: string;
  projectId: string;
  type: string;
  status: "queued" | "active" | "completed" | "failed";
  progress: number;
  stageLabel: string;
  errorMessage?: string;
}

export default function JobProgressScreen() {
  const { jobId } = useLocalSearchParams<{ jobId: string }>();
  const router = useRouter();
  const accessToken = useAuthStore((s) => s.accessToken);
  const [liveEvent, setLiveEvent] = useState<SseEventData | null>(null);
  const [sseConnected, setSseConnected] = useState(false);

  // Subscribe to SSE /jobs/:id/events; fall back to polling when disconnected
  useEffect(() => {
    if (!jobId || !accessToken) return;
    const xhr = new XMLHttpRequest();
    let lastOffset = 0;

    xhr.open("GET", `${MOBILE_CONFIG.apiBaseUrl}/jobs/${jobId}/events`);
    xhr.setRequestHeader("Authorization", `Bearer ${accessToken}`);
    xhr.setRequestHeader("Accept", "text/event-stream");

    xhr.onprogress = () => {
      setSseConnected(true);
      const chunk = xhr.responseText.slice(lastOffset);
      lastOffset = xhr.responseText.length;
      const frames = chunk.split("\n\n");
      for (const frame of frames) {
        const line = frame
          .split("\n")
          .find((l) => l.startsWith("data: "));
        if (!line) continue;
        try {
          const parsed = JSON.parse(line.slice(6)) as SseEventData;
          setLiveEvent(parsed);
        } catch {
          // ignore partial SSE frames
        }
      }
    };

    xhr.onerror = () => setSseConnected(false);
    xhr.onloadend = () => setSseConnected(false);
    xhr.send();

    return () => {
      xhr.abort();
    };
  }, [jobId, accessToken]);

  const jobQuery = useQuery({
    queryKey: ["job-status", jobId],
    enabled: Boolean(jobId),
    refetchInterval: (query) => {
      const status = liveEvent?.status ?? query.state.data?.job.status;
      if (status === "completed" || status === "failed") return false;
      return sseConnected ? 10_000 : 3000;
    },
    queryFn: () => apiRequest<JobStatusResponse>(`/jobs/${jobId}`)
  });

  const retryMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ job: { id: string } }>(`/jobs/${jobId}/retry`, {
        method: "POST"
      }),
    onSuccess: (res) => {
      router.replace({
        pathname: "/jobs/[jobId]",
        params: { jobId: res.job.id }
      });
    }
  });

  const effectiveStatus = liveEvent?.status ?? jobQuery.data?.job.status;
  const effectiveType = liveEvent?.type ?? jobQuery.data?.job.type;
  const effectiveProjectId =
    liveEvent?.projectId ?? jobQuery.data?.job.projectId;
  const effectiveProgress =
    liveEvent?.progress ?? jobQuery.data?.job.progress ?? 0;
  const effectiveStage =
    liveEvent?.stageLabel ?? jobQuery.data?.stageLabel ?? "Memproses...";
  const effectiveError =
    liveEvent?.errorMessage ?? jobQuery.data?.job.errorMessage ?? null;

  useEffect(() => {
    if (effectiveStatus === "completed" && effectiveProjectId) {
      const timer = setTimeout(() => {
        if (effectiveType === "render_clip") {
          router.replace({
            pathname: "/clips/[projectId]",
            params: { projectId: effectiveProjectId }
          });
        } else {
          router.replace({
            pathname: "/moments/[projectId]",
            params: { projectId: effectiveProjectId }
          });
        }
      }, 900);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [effectiveStatus, effectiveType, effectiveProjectId, router]);

  if (jobQuery.isLoading && !liveEvent) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#FACC15" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{effectiveStage}</Text>
      <Text style={styles.percent}>{effectiveProgress}%</Text>

      <View style={styles.barTrack}>
        <View style={[styles.barFill, { width: `${effectiveProgress}%` }]} />
      </View>

      {effectiveStatus !== "completed" && effectiveStatus !== "failed" ? (
        <Text style={styles.eta}>
          Estimasi sisa waktu: ~{jobQuery.data?.estimatedRemainingSec ?? 0} detik
          (app boleh ditutup, notifikasi akan dikirim)
        </Text>
      ) : null}

      {effectiveStatus === "failed" ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>
            {effectiveError ?? "Terjadi gangguan saat memproses video."}
          </Text>
          <Pressable
            style={styles.retryBtn}
            onPress={() => retryMutation.mutate()}
          >
            <Text style={styles.retryText}>Coba Ulang</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    backgroundColor: "#0B0F17",
    alignItems: "center",
    justifyContent: "center"
  },
  container: {
    flex: 1,
    backgroundColor: "#0B0F17",
    justifyContent: "center",
    padding: 24,
    gap: 16
  },
  title: { color: "#F9FAFB", fontSize: 20, fontWeight: "700", textAlign: "center" },
  percent: { color: "#FACC15", fontSize: 34, fontWeight: "700", textAlign: "center" },
  barTrack: {
    height: 12,
    backgroundColor: "#1F2937",
    borderRadius: 6,
    overflow: "hidden"
  },
  barFill: { height: "100%", backgroundColor: "#FACC15" },
  eta: { color: "#9CA3AF", fontSize: 14, textAlign: "center", lineHeight: 20 },
  errorBox: { gap: 12, marginTop: 8 },
  errorText: { color: "#F87171", textAlign: "center", fontSize: 14 },
  retryBtn: {
    minHeight: 48,
    backgroundColor: "#FACC15",
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center"
  },
  retryText: { color: "#0B0F17", fontSize: 16, fontWeight: "700" }
});
