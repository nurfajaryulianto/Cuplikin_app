import { StyleSheet, Text, View } from "react-native";
import { t } from "../lib/i18n";

export default function HomePlaceholderScreen() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>{t("appName")}</Text>
      <Text style={styles.subtitle}>{t("tagline")}</Text>
      <Text style={styles.badge}>{t("statusFondasi")}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#0B0F17",
    alignItems: "center",
    justifyContent: "center",
    padding: 24
  },
  title: {
    color: "#F9FAFB",
    fontSize: 28,
    fontWeight: "700",
    marginBottom: 8
  },
  subtitle: {
    color: "#9CA3AF",
    fontSize: 15,
    textAlign: "center",
    marginBottom: 20
  },
  badge: {
    color: "#FACC15",
    fontSize: 13,
    fontWeight: "600"
  }
});
