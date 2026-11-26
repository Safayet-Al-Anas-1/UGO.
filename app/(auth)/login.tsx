import React, { useState } from "react";
import { Text, View, StyleSheet, Alert, Pressable, ScrollView } from "react-native";
import { useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Screen } from "@/components/Screen";
import { Input } from "@/components/Input";
import { Button } from "@/components/Button";
import { Logo } from "@/components/Logo";
import { Avatar } from "@/components/Avatar";
import { isDemoMode, supabase } from "@/lib/supabase";
import { DEMO_MEMBERS, DEMO_ADMIN } from "@/lib/demoBackend";
import { DEMO_OTP } from "@/lib/demoClient";
import { backend } from "@/lib/backend";
import { authErrorDetail } from "@/lib/authErrors";
import { EMAIL_RE, isUlabEmail, normalizeEmail } from "@/lib/email";
import { useT } from "@/i18n";
import { colors, gradients, radius, spacing, typography } from "@/constants/theme";

/** Fixed-code and one-tap demo sign-in must never exist in a release build. */
const DEMO_BYPASS_ENABLED = __DEV__ && isDemoMode;

export default function Login() {
  const router = useRouter();
  const t = useT();
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [quickBusy, setQuickBusy] = useState<string | null>(null);

  async function sendOtp() {
    const clean = normalizeEmail(email);
    if (!EMAIL_RE.test(clean)) return setError(t("auth.invalidEmail"));
    if (!isUlabEmail(clean)) return setError(t("auth.ulabOnly"));
    setError("");
    setLoading(true);
    try {
      const { error: authError } = await supabase.auth.signInWithOtp({
        email: clean,
        options: { shouldCreateUser: true },
      });
      if (authError) {
        // Never hide the server's reason: the label is friendly, the detail is real.
        setError(authErrorDetail(authError) || t("auth.sendFailed"));
        return;
      }
      router.push({ pathname: "/(auth)/otp", params: { email: clean } });
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : t("auth.sendFailed"));
    } finally {
      setLoading(false);
    }
  }

  async function quickLogin(memberEmail: string) {
    if (!DEMO_BYPASS_ENABLED) return;
    setQuickBusy(memberEmail);
    try {
      await backend.ensureSeeded();
      await supabase.auth.signInWithOtp({ email: memberEmail });
      const { error } = await supabase.auth.verifyOtp({ email: memberEmail, token: DEMO_OTP, type: "email" });
      if (error) { Alert.alert(t("common.error"), error.message); return; }
      router.replace("/");
    } finally {
      setQuickBusy(null);
    }
  }

  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <LinearGradient colors={[...gradients.hero]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
          <Logo size={72} style={{ color: colors.white }} />
          <Text style={styles.tagline}>{t("app.tagline")}</Text>
          <Text style={styles.motto}>{t("app.motto")}</Text>
        </LinearGradient>

        <View style={styles.form}>
          <Text style={styles.formTitle}>{t("auth.login")}</Text>
          <Text style={styles.subtitle}>{t("auth.loginSubtitle")}</Text>
          <View style={styles.field}>
            <Text style={styles.label}>{t("auth.emailLabel")}</Text>
            <Input
              value={email}
              onChangeText={(v) => { setEmail(v); if (error) setError(""); }}
              placeholder={t("auth.emailPlaceholder")}
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              autoCorrect={false}
              onSubmitEditing={() => void sendOtp()}
            />
            {error ? <Text style={styles.error}>{error}</Text> : null}
          </View>
          <Text style={styles.hint}>{DEMO_BYPASS_ENABLED ? t("auth.demoHint") : t("auth.useUlab")}</Text>
          <Button title={t("auth.sendOtp")} onPress={() => void sendOtp()} loading={loading} />
        </View>

        {DEMO_BYPASS_ENABLED ? (
          <View style={styles.demo}>
            <View style={styles.demoHead}>
              <Ionicons name="flask-outline" size={16} color={colors.primary} />
              <Text style={styles.demoTitle}>{t("auth.demoAccounts")}</Text>
            </View>
            <View style={styles.demoGrid}>
              {DEMO_MEMBERS.map((m) => (
                <Pressable
                  key={m.id}
                  style={styles.demoCard}
                  onPress={() => void quickLogin(m.email)}
                  disabled={!!quickBusy}
                  accessibilityRole="button"
                  accessibilityLabel={t("auth.continueAs", { name: m.first_name })}
                >
                  <Avatar size={40} profile={{ id: m.id, first_name: m.first_name, middle_name: null, last_name: m.last_name, university_id: m.university_id, email: m.email, phone: m.phone, address: m.address, avatar_path: null, rating: m.rating, is_provider: true, created_at: "" }} />
                  <Text style={styles.demoName}>{m.first_name}</Text>
                  <Text style={styles.demoRole}>{quickBusy === m.email ? "…" : t("auth.login")}</Text>
                </Pressable>
              ))}
            </View>
            <Pressable
              style={styles.adminCard}
              onPress={() => void quickLogin(DEMO_ADMIN.email)}
              disabled={!!quickBusy}
              accessibilityRole="button"
              accessibilityLabel={t("auth.adminLogin")}
            >
              <View style={styles.adminIcon}><Ionicons name="shield-checkmark" size={18} color={colors.white} /></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.demoName}>{t("auth.adminLogin")}</Text>
                <Text style={styles.demoRole}>{t("admin.demoHint")}</Text>
              </View>
              <Text style={styles.adminChevron}>{quickBusy === DEMO_ADMIN.email ? "…" : "→"}</Text>
            </Pressable>
            <Text style={styles.demoHint}>Dev only: log in as different members to test ride accept, notifications and chat.</Text>
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1, justifyContent: "center", gap: spacing.xl, paddingVertical: spacing.xxl },
  hero: { alignItems: "center", borderRadius: radius.xl, padding: spacing.xxl, gap: spacing.sm },
  tagline: { color: "rgba(255,255,255,0.92)", fontSize: 15, fontWeight: "600", textAlign: "center" },
  motto: { color: colors.accent, fontSize: 13, fontWeight: "800", letterSpacing: 1.5, marginTop: spacing.xs },
  form: { gap: spacing.md },
  formTitle: { ...typography.h2, textAlign: "center" },
  subtitle: { fontSize: 14, color: colors.textMuted, textAlign: "center", marginTop: -spacing.xs },
  field: { gap: spacing.xs },
  label: { fontSize: 13, fontWeight: "800", color: colors.text },
  error: { fontSize: 13, fontWeight: "700", color: colors.danger, textAlign: "left" },
  hint: { ...typography.caption, textAlign: "center" },
  demo: { gap: spacing.md, backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.lg, borderWidth: 1, borderColor: colors.border },
  demoHead: { flexDirection: "row", alignItems: "center", gap: spacing.sm, justifyContent: "center" },
  demoTitle: { fontSize: 14, fontWeight: "800", color: colors.primary },
  demoGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, justifyContent: "center" },
  demoCard: { width: "47%", alignItems: "center", gap: 4, backgroundColor: colors.surfaceAlt, borderRadius: radius.md, padding: spacing.md },
  demoName: { fontSize: 14, fontWeight: "800", color: colors.text },
  demoRole: { fontSize: 11, color: colors.textMuted },
  demoHint: { fontSize: 12, color: colors.textMuted, textAlign: "center", lineHeight: 17 },
  adminCard: { flexDirection: "row", alignItems: "center", gap: spacing.md, backgroundColor: colors.primarySoft, borderRadius: radius.md, padding: spacing.md },
  adminIcon: { width: 36, height: 36, borderRadius: radius.md, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  adminChevron: { fontSize: 20, fontWeight: "800", color: colors.primary },
});
