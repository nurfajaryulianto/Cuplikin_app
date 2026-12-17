import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { MOBILE_CONFIG } from "../lib/config";

export default function HelpScreen() {
  const openWhatsApp = () => {
    if (!MOBILE_CONFIG.whatsappAdmin) return;
    void Linking.openURL(`https://wa.me/${MOBILE_CONFIG.whatsappAdmin}`);
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Bantuan & FAQ Cuplikin App</Text>

      <View style={styles.card}>
        <Text style={styles.q}>1. Apakah proses render memakan baterai HP?</Text>
        <Text style={styles.a}>
          Tidak. Semua transkrip, analisis AI, face tracking, dan FFmpeg berjalan
          di server.
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.q}>2. Di mana Gemini API Key saya disimpan?</Text>
        <Text style={styles.a}>
          Key dikirim lewat HTTPS dan dienkripsi AES-256-GCM di server. Tidak ada
          key di aplikasi HP.
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.q}>3. Berapa lama klip disimpan?</Text>
        <Text style={styles.a}>
          Semua video sumber dan klip hasil otomatis dihapus setelah 48 jam.
        </Text>
      </View>

      {MOBILE_CONFIG.whatsappAdmin ? (
        <Pressable style={styles.button} onPress={openWhatsApp}>
          <Text style={styles.buttonText}>Hubungi WhatsApp Admin</Text>
        </Pressable>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#0B0F17" },
  content: { padding: 20, gap: 12 },
  title: { color: "#F9FAFB", fontSize: 20, fontWeight: "700", marginBottom: 6 },
  card: {
    backgroundColor: "#111827",
    borderRadius: 12,
    padding: 16,
    gap: 6
  },
  q: { color: "#FACC15", fontSize: 15, fontWeight: "700" },
  a: { color: "#D1D5DB", fontSize: 14, lineHeight: 20 },
  button: {
    minHeight: 48,
    backgroundColor: "#22C55E",
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8
  },
  buttonText: { color: "#0B0F17", fontSize: 15, fontWeight: "700" }
});
