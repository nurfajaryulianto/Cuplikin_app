import { useQuery } from "@tanstack/react-query";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useRef, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View
} from "react-native";
import { ALLOWED_VIDEO_MIME_TYPES, LIMITS } from "@cuplikin/shared";
import { apiRequest } from "../lib/api";
import { t } from "../lib/i18n";
import { useAuthStore } from "../store/authStore";

export default function InputVideoScreen() {
  const { mode = "auto", attachProjectId } = useLocalSearchParams<{
    mode?: string;
    attachProjectId?: string;
  }>();
  const isAttachMode = Boolean(attachProjectId);
  const router = useRouter();
  const locale = useAuthStore((s) => s.locale);

  const [sourceTab, setSourceTab] = useState<"upload" | "drive" | "youtube">(
    "upload"
  );
  const [title, setTitle] = useState("");
  const [driveUrl, setDriveUrl] = useState("");
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(
    null
  );

  const profilesQuery = useQuery({
    queryKey: ["profiles"],
    enabled: !isAttachMode,
    queryFn: () =>
      apiRequest<{ profiles: Array<{ id: string; name: string; niche: string }> }>(
        "/profiles"
      )
  });

  const [pickedFile, setPickedFile] = useState<{
    uri: string;
    name: string;
    mimeType: string;
    size: number;
  } | null>(null);
  const [consentAccepted, setConsentAccepted] = useState(isAttachMode);
  const [progressPct, setProgressPct] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [pausedUpload, setPausedUpload] = useState<{
    projectId: string;
    uploadUrl: string;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const uploadTaskRef = useRef<FileSystem.UploadTask | null>(null);

  const pickVideo = async () => {
    setErrorMsg(null);
    const result = await DocumentPicker.getDocumentAsync({
      type: [...ALLOWED_VIDEO_MIME_TYPES],
      copyToCacheDirectory: false
    });
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    const size = asset.size ?? 0;
    if (size > LIMITS.MAX_VIDEO_SIZE_BYTES) {
      setErrorMsg("Ukuran video melebihi batas maksimal 4 GB.");
      return;
    }
    setPickedFile({
      uri: asset.uri,
      name: asset.name,
      mimeType: asset.mimeType ?? "video/mp4",
      size
    });
    if (!title) {
      setTitle(asset.name.replace(/\.[^.]+$/, ""));
    }
  };

  const runResumableUpload = async (projectId: string, uploadUrl: string) => {
    if (!pickedFile) return;
    setUploading(true);
    setErrorMsg(null);

    try {
      const task = FileSystem.createUploadTask(
        uploadUrl,
        pickedFile.uri,
        {
          httpMethod: "PUT",
          uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
          headers: { "Content-Type": pickedFile.mimeType }
        },
        (data) => {
          if (data.totalBytesExpectedToSend > 0) {
            setProgressPct(
              Math.round(
                (data.totalBytesSent / data.totalBytesExpectedToSend) * 100
              )
            );
          }
        }
      );

      uploadTaskRef.current = task;
      const response = await task.uploadAsync();
      if (!response || response.status < 200 || response.status >= 300) {
        setPausedUpload({ projectId, uploadUrl });
        setErrorMsg("Upload terputus. Tekan Lanjutkan Upload untuk mencoba lagi.");
        return;
      }

      const done = await apiRequest<{ job: { id: string } }>("/uploads/complete", {
        method: "POST",
        body: JSON.stringify({ projectId })
      });
      setPausedUpload(null);
      router.replace({
        pathname: "/jobs/[jobId]",
        params: { jobId: done.job.id }
      });
    } catch {
      setPausedUpload({ projectId, uploadUrl });
      setErrorMsg("Upload dijeda/terputus. Dapat dilanjutkan kapan saja.");
    } finally {
      setUploading(false);
    }
  };

  const handleCancelUpload = async () => {
    await uploadTaskRef.current?.cancelAsync();
    setUploading(false);
    setErrorMsg("Upload dibatalkan.");
  };

  const handleSubmit = async () => {
    setErrorMsg(null);
    if (!isAttachMode && !consentAccepted) {
      setErrorMsg("Centang kotak izin memotong video terlebih dahulu.");
      return;
    }

    if (sourceTab === "youtube" && !isAttachMode) {
      try {
        const res = await apiRequest<{ job: { id: string } }>(
          "/projects/youtube-analyze",
          {
            method: "POST",
            body: JSON.stringify({
              title: title.trim() || "Analisis Campaign YouTube",
              youtubeUrl: youtubeUrl.trim(),
              profileId: selectedProfileId ?? undefined,
              consentAccepted: true
            })
          }
        );
        router.replace({
          pathname: "/jobs/[jobId]",
          params: { jobId: res.job.id }
        });
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : "Gagal menganalisis link YouTube."
        );
      }
      return;
    }

    if (sourceTab === "drive") {
      try {
        const res = isAttachMode
          ? await apiRequest<{ job: { id: string } }>(
              `/projects/${attachProjectId}/attach-source`,
              {
                method: "POST",
                body: JSON.stringify({
                  sourceType: "drive",
                  driveUrl: driveUrl.trim()
                })
              }
            )
          : await apiRequest<{ job: { id: string } }>("/projects", {
              method: "POST",
              body: JSON.stringify({
                title: title.trim() || "Proyek Drive",
                driveUrl: driveUrl.trim(),
                profileId: selectedProfileId ?? undefined,
                consentAccepted: true
              })
            });
        router.replace({
          pathname: "/jobs/[jobId]",
          params: { jobId: res.job.id }
        });
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : "Gagal memproses link Drive.");
      }
      return;
    }

    if (!pickedFile) {
      setErrorMsg("Pilih file video dari galeri terlebih dahulu.");
      return;
    }

    try {
      const init = isAttachMode
        ? await apiRequest<{ projectId: string; uploadUrl: string }>(
            `/projects/${attachProjectId}/attach-source`,
            {
              method: "POST",
              body: JSON.stringify({
                sourceType: "upload",
                mimeType: pickedFile.mimeType,
                sizeBytes: pickedFile.size,
                durationSec: 1800
              })
            }
          )
        : await apiRequest<{ projectId: string; uploadUrl: string }>(
            "/uploads/init",
            {
              method: "POST",
              body: JSON.stringify({
                title: title.trim() || pickedFile.name,
                mimeType: pickedFile.mimeType,
                sizeBytes: pickedFile.size,
                durationSec: 1800,
                profileId: selectedProfileId ?? undefined,
                consentAccepted: true
              })
            }
          );
      await runResumableUpload(init.projectId, init.uploadUrl);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal memulai upload.");
    }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.modeBadge}>
        {isAttachMode
          ? "Lampirkan Video Sumber (Siap Render 9:16)"
          : `Mode: ${String(mode).toUpperCase()}`}
      </Text>

      <View style={styles.tabRow}>
        <Pressable
          style={[styles.tabBtn, sourceTab === "upload" && styles.tabActive]}
          onPress={() => setSourceTab("upload")}
        >
          <Text style={styles.tabText}>Galeri</Text>
        </Pressable>
        <Pressable
          style={[styles.tabBtn, sourceTab === "drive" && styles.tabActive]}
          onPress={() => setSourceTab("drive")}
        >
          <Text style={styles.tabText}>Google Drive</Text>
        </Pressable>
        {!isAttachMode ? (
          <Pressable
            style={[styles.tabBtn, sourceTab === "youtube" && styles.tabActive]}
            onPress={() => setSourceTab("youtube")}
          >
            <Text style={styles.tabText}>YouTube AI</Text>
          </Pressable>
        ) : null}
      </View>

      {!isAttachMode ? (
        <>
          <TextInput
            style={styles.input}
            placeholder="Judul Proyek"
            placeholderTextColor="#6B7280"
            value={title}
            onChangeText={setTitle}
          />

          {(profilesQuery.data?.profiles ?? []).length > 0 ? (
            <View style={styles.tabRow}>
              {(profilesQuery.data?.profiles ?? []).map((prof) => (
                <Pressable
                  key={prof.id}
                  style={[
                    styles.tabBtn,
                    selectedProfileId === prof.id && styles.tabActive
                  ]}
                  onPress={() =>
                    setSelectedProfileId(
                      selectedProfileId === prof.id ? null : prof.id
                    )
                  }
                >
                  <Text style={styles.tabText}>{prof.name}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </>
      ) : null}

      {sourceTab === "upload" ? (
        <View style={styles.box}>
          <Pressable style={styles.secondaryBtn} onPress={pickVideo}>
            <Text style={styles.secondaryText}>{t("uploadGallery", locale)}</Text>
          </Pressable>
          {pickedFile ? (
            <Text style={styles.meta}>
              {pickedFile.name} ({Math.round(pickedFile.size / 1_048_576)} MB)
            </Text>
          ) : null}
          {uploading || progressPct > 0 ? (
            <Text style={styles.progressText}>Progress Upload: {progressPct}%</Text>
          ) : null}
          {uploading ? (
            <Pressable style={styles.cancelBtn} onPress={handleCancelUpload}>
              <Text style={styles.cancelText}>Batalkan Upload</Text>
            </Pressable>
          ) : null}
          {pausedUpload ? (
            <Pressable
              style={styles.secondaryBtn}
              onPress={() =>
                runResumableUpload(pausedUpload.projectId, pausedUpload.uploadUrl)
              }
            >
              <Text style={styles.secondaryText}>Lanjutkan Upload</Text>
            </Pressable>
          ) : null}
        </View>
      ) : sourceTab === "drive" ? (
        <TextInput
          style={styles.input}
          autoCapitalize="none"
          placeholder={t("driveLinkLabel", locale)}
          placeholderTextColor="#6B7280"
          value={driveUrl}
          onChangeText={setDriveUrl}
        />
      ) : (
        <View style={styles.box}>
          <TextInput
            style={styles.input}
            autoCapitalize="none"
            placeholder="Tempel link YouTube publik (youtube.com/watch?v=...)"
            placeholderTextColor="#6B7280"
            value={youtubeUrl}
            onChangeText={setYoutubeUrl}
          />
          <Text style={styles.meta}>
            Menggunakan Gemini API resmi untuk analisis momen viral dan caption
            tanpa scraper. Untuk render klip 9:16, lampirkan file video berizin
            via Galeri/Drive setelah momen dipilih.
          </Text>
        </View>
      )}

      {!isAttachMode ? (
        <View style={styles.consentRow}>
          <Switch value={consentAccepted} onValueChange={setConsentAccepted} />
          <Text style={styles.consentText}>{t("consentText", locale)}</Text>
        </View>
      ) : null}

      {errorMsg ? <Text style={styles.error}>{errorMsg}</Text> : null}

      <Pressable
        style={styles.primaryBtn}
        disabled={uploading}
        onPress={handleSubmit}
      >
        <Text style={styles.primaryText}>
          {isAttachMode
            ? "Lampirkan Video ke Proyek"
            : sourceTab === "youtube"
              ? "Analisis Momen YouTube"
              : t("startProcessBtn", locale)}
        </Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#0B0F17" },
  content: { padding: 20, gap: 14 },
  modeBadge: { color: "#FACC15", fontSize: 13, fontWeight: "700" },
  tabRow: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  tabBtn: {
    flex: 1,
    minWidth: 96,
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#374151",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8
  },
  tabActive: { borderColor: "#FACC15", backgroundColor: "#111827" },
  tabText: { color: "#F9FAFB", fontWeight: "600", fontSize: 13 },
  input: {
    minHeight: 48,
    backgroundColor: "#111827",
    borderColor: "#374151",
    borderWidth: 1,
    borderRadius: 10,
    color: "#F9FAFB",
    paddingHorizontal: 14
  },
  box: {
    backgroundColor: "#111827",
    borderRadius: 12,
    padding: 14,
    gap: 10
  },
  secondaryBtn: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: "#38BDF8",
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center"
  },
  secondaryText: { color: "#38BDF8", fontWeight: "600" },
  meta: { color: "#D1D5DB", fontSize: 13, lineHeight: 19 },
  progressText: { color: "#FACC15", fontWeight: "700" },
  cancelBtn: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: "#EF4444",
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center"
  },
  cancelText: { color: "#F87171", fontWeight: "600" },
  consentRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  consentText: { color: "#F9FAFB", fontSize: 14, flex: 1 },
  error: { color: "#F87171", fontSize: 14 },
  primaryBtn: {
    minHeight: 48,
    backgroundColor: "#FACC15",
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center"
  },
  primaryText: { color: "#0B0F17", fontSize: 16, fontWeight: "700" }
});
