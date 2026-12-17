import { useMutation, useQuery } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View
} from "react-native";
import { apiRequest } from "../../lib/api";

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

export default function JobProgressScreen() {
  const { jobId } = useLocalSearchParams<{ jobId: string }>();
  const router = useRouter();

  const jobQuery = useQuery({
    queryKey: ["job-status", jobId],
    enabled: Boolean(jobId),
    refetchInterval: (query) => {
      const status = query.state.data?.job.status;
      return status === "completed" || status === "failed" ? false : 3000;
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

  const job = jobQuery.data?.job;

  useEffect(() => {
    if (job?.status === "completed") {
      const timer = setTimeout(() => {
        if (job.type === "render_clip") {
          router.replace({
            pathname: "/clips/[projectId]",
            params: { projectId: job.projectId }
          });
        } else {
          router.replace({
            pathname: "/moments/[projectId]",
            params: { projectId: job.projectId }
          });
        }
      }, 900);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [job?.status, job?.type, job?.projectId, router]);

  if (jobQuery.isLoading || !job) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#FACC15" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{jobQuery.data?.stageLabel}</Text>
      <Text style={styles.percent}>{job.progress}%</Text>

      <View style={styles.barTrack}>
        <View style={[styles.barFill, { width: `${job.progress}%` }]} />
      </View>

      {job.status !== "completed" && job.status !== "failed" ? (
        <Text style={styles.eta}>
          Estimasi sisa waktu: ~{jobQuery.data?.estimatedRemainingSec ?? 0} detik
          (app boleh ditutup, notifikasi akan dikirim)
        </Text>
      ) : null}

      {job.status === "failed" ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>
            {job.errorMessage ?? "Terjadi gangguan saat memproses video."}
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
