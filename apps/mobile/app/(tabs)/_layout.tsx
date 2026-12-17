import { Tabs } from "expo-router";
import { useEffect } from "react";
import { t } from "../../lib/i18n";
import { registerDevicePushToken } from "../../lib/notifications";
import { useAuthStore } from "../../store/authStore";

export default function TabLayout() {
  const locale = useAuthStore((s) => s.locale);

  useEffect(() => {
    void registerDevicePushToken();
  }, []);

  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: "#0B0F17" },
        headerTintColor: "#F9FAFB",
        tabBarStyle: {
          backgroundColor: "#111827",
          borderTopColor: "#1F2937"
        },
        tabBarActiveTintColor: "#FACC15",
        tabBarInactiveTintColor: "#9CA3AF"
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: t("homeTitle", locale) }}
      />
      <Tabs.Screen
        name="projects"
        options={{ title: t("projectsTitle", locale) }}
      />
      <Tabs.Screen
        name="settings"
        options={{ title: t("settingsTitle", locale) }}
      />
    </Tabs>
  );
}
