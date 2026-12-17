import { useState } from "react";
import { useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useAuthStore } from "../store/authStore";

const SLIDES = [
  {
    title: "Pilih Momen Viral Otomatis",
    body: "Unggah video podcast, live, atau webinar hingga 180 menit. AI memilih potongan paling menarik lengkap dengan hook."
  },
  {
    title: "Subtitle Karaoke & Bingkai 9:16",
    body: "Subtitle kata per kata menyala otomatis, ditambah mode face-follow, podcast 2 orang, blur, atau warna polos."
  },
  {
    title: "Hanya untuk Video Berizin",
    body: "Pastikan kamu memiliki izin memotong video sumber. Semua klip otomatis terhapus setelah 48 jam demi privasi."
  }
];

export default function OnboardingScreen() {
  const [step, setStep] = useState(0);
  const router = useRouter();
  const completeOnboarding = useAuthStore((s) => s.completeOnboarding);

  const slide = SLIDES[step] ?? SLIDES[0]!;
  const isLast = step === SLIDES.length - 1;

  const handleNext = async () => {
    if (!isLast) {
      setStep((s) => s + 1);
      return;
    }
    await completeOnboarding();
    router.replace("/(auth)/login");
  };

  return (
    <View style={styles.container}>
      <Text style={styles.step}>
        {step + 1} / {SLIDES.length}
      </Text>
      <Text style={styles.title}>{slide.title}</Text>
      <Text style={styles.body}>{slide.body}</Text>

      <Pressable style={styles.button} onPress={handleNext}>
        <Text style={styles.buttonText}>{isLast ? "Mulai Sekarang" : "Lanjut"}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#0B0F17",
    justifyContent: "center",
    padding: 24
  },
  step: {
    color: "#FACC15",
    fontSize: 14,
    fontWeight: "600",
    marginBottom: 12
  },
  title: {
    color: "#F9FAFB",
    fontSize: 26,
    fontWeight: "700",
    marginBottom: 12
  },
  body: {
    color: "#D1D5DB",
    fontSize: 16,
    lineHeight: 24,
    marginBottom: 32
  },
  button: {
    minHeight: 48,
    backgroundColor: "#FACC15",
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center"
  },
  buttonText: {
    color: "#0B0F17",
    fontSize: 16,
    fontWeight: "700"
  }
});
