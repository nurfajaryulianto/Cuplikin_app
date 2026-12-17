import { useRouter } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { t } from "../../lib/i18n";
import { useAuthStore } from "../../store/authStore";

export default function HomeScreen() {
  const router = useRouter();
  const locale = useAuthStore((s) => s.locale);

  const modes = [
    {
      id: "auto",
      title: t("modeAuto", locale),
      desc: t("modeAutoDesc", locale)
    },
    {
      id: "brief",
      title: t("modeBrief", locale),
      desc: t("modeBriefDesc", locale)
    },
    {
      id: "manual",
      title: t("modeManual", locale),
      desc: t("modeManualDesc", locale)
    }
  ] as const;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.heading}>{t("chooseMode", locale)}</Text>
      <Text style={styles.subheading}>{t("tagline", locale)}</Text>

      <View style={styles.list}>
        {modes.map((mode) => (
          <Pressable
            key={mode.id}
            style={styles.card}
            onPress={() =>
              router.push({
                pathname: "/input-video",
                params: { mode: mode.id }
              })
            }
          >
            <Text style={styles.cardTitle}>{mode.title}</Text>
            <Text style={styles.cardDesc}>{mode.desc}</Text>
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: "#0B0F17"
  },
  content: {
    padding: 20,
    gap: 12
  },
  heading: {
    color: "#F9FAFB",
    fontSize: 22,
    fontWeight: "700"
  },
  subheading: {
    color: "#9CA3AF",
    fontSize: 14,
    marginBottom: 8
  },
  list: {
    gap: 12
  },
  card: {
    minHeight: 88,
    backgroundColor: "#111827",
    borderColor: "#1F2937",
    borderWidth: 1,
    borderRadius: 14,
    padding: 18,
    justifyContent: "center"
  },
  cardTitle: {
    color: "#FACC15",
    fontSize: 18,
    fontWeight: "700",
    marginBottom: 6
  },
  cardDesc: {
    color: "#D1D5DB",
    fontSize: 14,
    lineHeight: 20
  }
});
