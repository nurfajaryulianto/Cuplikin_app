import { Redirect } from "expo-router";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { t } from "../lib/i18n";
import { useAuthStore } from "../store/authStore";

export default function SplashScreen() {
  const { hydrated, onboarded, accessToken, locale } = useAuthStore();

  if (!hydrated) {
    return (
      <View style={styles.container}>
        <Text style={styles.title}>{t("appName", locale)}</Text>
        <ActivityIndicator size="large" color="#FACC15" />
      </View>
    );
  }

  if (!onboarded) {
    return <Redirect href="/onboarding" />;
  }

  if (!accessToken) {
    return <Redirect href="/(auth)/login" />;
  }

  return <Redirect href="/(tabs)" />;
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#0B0F17",
    alignItems: "center",
    justifyContent: "center",
    gap: 16
  },
  title: {
    color: "#F9FAFB",
    fontSize: 28,
    fontWeight: "700"
  }
});
