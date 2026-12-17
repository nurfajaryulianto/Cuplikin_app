import { Link, useRouter } from "expo-router";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View
} from "react-native";
import type { AuthTokens, UserPublic } from "@cuplikin/shared";
import { apiRequest } from "../../lib/api";
import { t } from "../../lib/i18n";
import { useAuthStore } from "../../store/authStore";

interface RegisterForm {
  name: string;
  email: string;
  password: string;
}

export default function RegisterScreen() {
  const router = useRouter();
  const { deviceId, locale, setSession } = useAuthStore();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const { control, handleSubmit } = useForm<RegisterForm>({
    defaultValues: { name: "", email: "", password: "" }
  });

  const onSubmit = async (values: RegisterForm) => {
    setErrorMsg(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ user: UserPublic; tokens: AuthTokens }>(
        "/auth/register",
        {
          method: "POST",
          skipAuth: true,
          body: JSON.stringify({
            name: values.name.trim(),
            email: values.email.trim(),
            password: values.password,
            deviceId
          })
        }
      );
      await setSession(res.user, res.tokens);
      router.replace("/(tabs)");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Pendaftaran gagal.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{t("registerTitle", locale)}</Text>
      {errorMsg ? <Text style={styles.error}>{errorMsg}</Text> : null}

      <Text style={styles.label}>{t("nameLabel", locale)}</Text>
      <Controller
        control={control}
        name="name"
        render={({ field: { onChange, value } }) => (
          <TextInput
            style={styles.input}
            placeholder="Nama tampilan"
            placeholderTextColor="#6B7280"
            value={value}
            onChangeText={onChange}
          />
        )}
      />

      <Text style={styles.label}>{t("emailLabel", locale)}</Text>
      <Controller
        control={control}
        name="email"
        render={({ field: { onChange, value } }) => (
          <TextInput
            style={styles.input}
            autoCapitalize="none"
            keyboardType="email-address"
            placeholder="nama@email.com"
            placeholderTextColor="#6B7280"
            value={value}
            onChangeText={onChange}
          />
        )}
      />

      <Text style={styles.label}>{t("passwordLabel", locale)}</Text>
      <Controller
        control={control}
        name="password"
        render={({ field: { onChange, value } }) => (
          <TextInput
            style={styles.input}
            secureTextEntry
            placeholder="Minimal 8 karakter"
            placeholderTextColor="#6B7280"
            value={value}
            onChangeText={onChange}
          />
        )}
      />

      <Pressable
        style={styles.button}
        disabled={loading}
        onPress={handleSubmit(onSubmit)}
      >
        {loading ? (
          <ActivityIndicator color="#0B0F17" />
        ) : (
          <Text style={styles.buttonText}>{t("registerBtn", locale)}</Text>
        )}
      </Pressable>

      <Link href="/(auth)/login" style={styles.link}>
        Sudah punya akun? Masuk
      </Link>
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
  title: {
    color: "#F9FAFB",
    fontSize: 24,
    fontWeight: "700",
    marginBottom: 20
  },
  label: {
    color: "#D1D5DB",
    fontSize: 14,
    marginBottom: 6
  },
  input: {
    minHeight: 48,
    backgroundColor: "#111827",
    borderColor: "#374151",
    borderWidth: 1,
    borderRadius: 10,
    color: "#F9FAFB",
    paddingHorizontal: 14,
    marginBottom: 14
  },
  button: {
    minHeight: 48,
    backgroundColor: "#FACC15",
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8
  },
  buttonText: {
    color: "#0B0F17",
    fontSize: 16,
    fontWeight: "700"
  },
  error: {
    color: "#F87171",
    marginBottom: 12
  },
  link: {
    color: "#38BDF8",
    marginTop: 18,
    textAlign: "center",
    fontSize: 15
  }
});
