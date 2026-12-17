import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View
} from "react-native";
import type { ProjectSummary } from "@cuplikin/shared";
import { apiRequest } from "../../lib/api";

export default function ProjectsScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const { data, isLoading, refetch, isRefetching } = useQuery({
    queryKey: ["projects"],
    queryFn: () => apiRequest<{ projects: ProjectSummary[] }>("/projects")
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest<{ ok: boolean }>(`/projects/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["projects"] });
    }
  });

  const confirmDelete = (item: ProjectSummary) => {
    Alert.alert("Hapus Proyek", `Hapus "${item.title}" dan semua klipnya?`, [
      { text: "Batal", style: "cancel" },
      {
        text: "Hapus",
        style: "destructive",
        onPress: () => deleteMutation.mutate(item.id)
      }
    ]);
  };

  if (isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#FACC15" />
      </View>
    );
  }

  const projects = data?.projects ?? [];

  return (
    <View style={styles.screen}>
      <FlatList
        data={projects}
        keyExtractor={(item) => item.id}
        refreshing={isRefetching}
        onRefresh={() => void refetch()}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <Text style={styles.empty}>Belum ada proyek video.</Text>
        }
        renderItem={({ item }) => (
          <Pressable
            style={styles.card}
            onPress={() =>
              router.push({
                pathname: "/moments/[projectId]",
                params: { projectId: item.id }
              })
            }
          >
            <View style={styles.row}>
              <Text style={styles.title} numberOfLines={1}>
                {item.title}
              </Text>
              <Text style={styles.status}>{item.status}</Text>
            </View>
            <Text style={styles.meta}>
              Klip: {item.clipCount} | Sisa retensi: {item.remainingHours} jam
            </Text>
            <Pressable
              style={styles.deleteBtn}
              onPress={() => confirmDelete(item)}
            >
              <Text style={styles.deleteText}>Hapus Proyek</Text>
            </Pressable>
          </Pressable>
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
  empty: {
    color: "#9CA3AF",
    textAlign: "center",
    marginTop: 40,
    fontSize: 15
  },
  card: {
    backgroundColor: "#111827",
    borderColor: "#1F2937",
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
    gap: 8
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12
  },
  title: { color: "#F9FAFB", fontSize: 16, fontWeight: "700", flex: 1 },
  status: {
    color: "#FACC15",
    fontSize: 12,
    fontWeight: "600",
    textTransform: "uppercase"
  },
  meta: { color: "#9CA3AF", fontSize: 13 },
  deleteBtn: {
    minHeight: 44,
    justifyContent: "center",
    alignSelf: "flex-start"
  },
  deleteText: { color: "#F87171", fontSize: 14, fontWeight: "600" }
});
