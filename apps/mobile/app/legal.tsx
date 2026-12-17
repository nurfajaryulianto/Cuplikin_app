import { ScrollView, StyleSheet, Text } from "react-native";

export default function LegalScreen() {
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Syarat & Ketentuan serta Kebijakan Privasi</Text>
      <Text style={styles.paragraph}>
        1. Pengguna wajib memastikan memiliki izin sah atas setiap video yang
        diunggah atau diimpor ke Cuplikin App. Aplikasi ini tidak menyediakan
        scraper YouTube/TikTok dan melarang pelanggaran hak cipta.
      </Text>
      <Text style={styles.paragraph}>
        2. Seluruh video sumber dan klip hasil disimpan maksimal 48 jam lalu
        dihapus otomatis dari penyimpanan dan basis data.
      </Text>
      <Text style={styles.paragraph}>
        3. Sesuai UU PDP, pengguna berhak menghapus akun beserta seluruh data dan
        kredensial API terenkripsi secara permanen kapan saja melalui menu
        Pengaturan.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#0B0F17" },
  content: { padding: 20, gap: 14 },
  title: { color: "#F9FAFB", fontSize: 20, fontWeight: "700" },
  paragraph: { color: "#D1D5DB", fontSize: 14, lineHeight: 22 }
});
