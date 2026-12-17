import { useQuery } from "@tanstack/react-query";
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

interface LoginForm {
  email: string;
  password: string;
}

export default function LoginScreen() {
  const router = useRouter();
  const { deviceId, locale, setSession } = useAuthStore();
  const [authTab, setAuthTab] = useState<"email" | "whatsapp">("email");
  const [phone, setPhone] = useState("+628");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const authConfigQuery = useQuery({
    queryKey: ["auth-config"],
    queryFn: () =>
      apiRequest<{ googleSignInEnabled: boolean; waOtpEnabled: boolean }>(
        "/auth/config",
        { skipAuth: true }
      )
  });
  const waOtpEnabled = authConfigQuery.data?.waOtpEnabled ?? false;

  const { control, handleSubmit } = useForm<LoginForm>({
    defaultValues: { email: "", password: "" }
  });

  const onSubmitEmail = async (values: LoginForm) => {
    setErrorMsg(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ user: UserPublic; tokens: AuthTokens }>(
        "/auth/login",
        {
          method: "POST",
          skipAuth: true,
          body: JSON.stringify({
            email: values.email.trim(),
            password: values.password,
            deviceId
          })
        }
      );
      await setSession(res.user, res.tokens);
      router.replace("/(tabs)");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal masuk.");
    } finally {
      setLoading(false);
    }
  };

  const handleRequestOtp = async () => {
    setErrorMsg(null);
    setLoading(true);
    try {
      await apiRequest("/auth/wa-otp/request", {
        method: "POST",
        skipAuth: true,
        body: JSON.stringify({ phone: phone.trim() })
      });
      setOtpSent(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Gagal kirim OTP.");
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async () => {
    setErrorMsg(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ user: UserPublic; tokens: AuthTokens }>(
        "/auth/wa-otp/verify",
        {
          method: "POST",
          skipAuth: true,
          body: JSON.stringify({
            phone: phone.trim(),
            otp: otp.trim(),
            deviceId
          })
        }
      );
      await setSession(res.user, res.tokens);
      router.replace("/(tabs)");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "OTP tidak valid.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{t("loginTitle", locale)}</Text>

      {waOtpEnabled ? (
        <View style={styles.tabRow}>
          <Pressable
            style={[styles.tabBtn, authTab === "email" && styles.tabActive]}
            onPress={() => setAuthTab("email")}
          >
            <Text style={styles.tabText}>Email</Text>
          </Pressable>
          <Pressable
            style={[styles.tabBtn, authTab === "whatsapp" && styles.tabActive]}
            onPress={() => setAuthTab("whatsapp")}
          >
            <Text style={styles.tabText}>WhatsApp OTP</Text>
          </Pressable>
        </View>
      ) : null}

      {errorMsg ? <Text style={styles.error}>{errorMsg}</Text> : null}

      {authTab === "email" ? (
        <>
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
            onPress={handleSubmit(onSubmitEmail)}
          >
            {loading ? (
              <ActivityIndicator color="#0B0F17" />
            ) : (
              <Text style={styles.buttonText}>{t("loginBtn", locale)}</Text>
            )}
          </Pressable>
        </>
      ) : (
        <>
          <Text style={styles.label}>Nomor WhatsApp</Text>
          <TextInput
            style={styles.input}
            keyboardType="phone-pad"
            placeholder="+6281234567890"
            placeholderTextColor="#6B7280"
            value={phone}
            onChangeText={setPhone}
          />
          {otpSent ? (
            <>
              <Text style={styles.label}>Kode OTP (6 digit)</Text>
              <TextInput
                style={styles.input}
                keyboardType="number-pad"
                placeholder="123456"
                placeholderTextColor="#6B7280"
                value={otp}
                onChangeText={setOtp}
              />
              <Pressable
                style={styles.button}
                disabled={loading}
                onPress={handleVerifyOtp}
              >
                <Text style={styles.buttonText}>Verifikasi OTP</Text>
              </Pressable>
            </>
          ) : (
            <Pressable
              style={styles.button}
              disabled={loading}
              onPress={handleRequestOtp}
            >
              <Text style={styles.buttonText}>Kirim Kode OTP</Text>
            </Pressable>
          )}
        </>
      )}

      <Link href="/(auth)/register" style={styles.link}>
        Belum punya akun? Daftar di sini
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
    marginBottom: 16
  },
  tabRow: { flexDirection: "row", gap: 10, marginBottom: 16 },
  tabBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#374151",
    alignItems: "center",
    justifyContent: "center"
  },
  tabActive: { borderColor: "#FACC15", backgroundColor: "#111827" },
  tabText: { color: "#F9FAFB", fontWeight: "600" },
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
