import React, { useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Icon } from "@/components/Icon";
import { Button } from "@/components/Button";
import { Input } from "@/components/Input";
import { PasswordInput } from "@/components/PasswordInput";
import { AuthBrandHeader, AuthCard, AuthField, AuthLink } from "@/components/AuthCard";
import { Avatar } from "@/components/Avatar";
import { isDemoMode, supabase } from "@/lib/supabase";
import { DEMO_MEMBERS, DEMO_ADMIN } from "@/lib/demoBackend";
import { backend } from "@/lib/backend";
import { loadProfile } from "@/lib/profile";
import { signInWithStudentId } from "@/lib/studentLogin";
import { useT } from "@/i18n";
import { colors, radius, spacing, useThemedStyles } from "@/constants/theme";
import { PROJECT_DISCLAIMER } from "@/config/branding";

/** Quick demo accounts must never exist in a release build. */
const DEMO_BYPASS_ENABLED = __DEV__ && isDemoMode;
/** The seeded demo accounts all share this password. */
const DEMO_PASSWORD = "ugo12345";

/**
 * Student ID + password only. Google and the email code live on the "Create new
 * account" page, so this screen is one card: the brand hero above it, then the
 * two fields, the blue button and the two links.
 */
export default function Login() {
  const styles = useThemedStyles(makeStyles);
  const router = useRouter();
  const params = useLocalSearchParams<{ error?: string | string[] }>();
  const t = useT();

  const routedError = Array.isArray(params.error) ? params.error[0] : params.error;
  const [studentId, setStudentId] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(routedError === "google_domain" ? t("auth.ulabOnly") : "");
  const [loading, setLoading] = useState(false);
  const [quickBusy, setQuickBusy] = useState<string | null>(null);

  /** Back to the install page: sign-in is the app's first screen. */
  function goBack() {
    if (router.canGoBack()) router.back();
  }

  async function submit() {
    if (loading) return;
    setError("");
    setLoading(true);
    try {
      const result = await signInWithStudentId(studentId, password);
      if (result.ok) {
        const { data } = await supabase.auth.getSession();
        const userId = data.session?.user.id;
        if (userId) await loadProfile(userId);
        // The same page the 6-digit code reaches: Home, or onboarding if the
        // profile is still empty.
        router.replace("/");
        return;
      }
      switch (result.reason) {
        // One message for an unknown Student ID and a wrong password: the form
        // must not tell an attacker which Student IDs have accounts.
        case "invalid":
          setError(t("auth.invalidCredentials"));
          break;
        case "inactive":
          setError(t("auth.accountInactive"));
          break;
        case "rate_limited":
          setError(t("auth.loginWait", { s: result.retryAfter ?? 60 }));
          break;
        case "network":
          setError(t("auth.networkError"));
          break;
        default:
          setError(result.detail || t("common.error"));
      }
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : t("common.error"));
    } finally {
      setLoading(false);
    }
  }

  async function quickLogin(memberEmail: string) {
    if (!DEMO_BYPASS_ENABLED) return;
    setQuickBusy(memberEmail);
    try {
      await backend.ensureSeeded();
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: memberEmail,
        password: DEMO_PASSWORD,
      });
      if (signInError) {
        Alert.alert(t("common.error"), signInError.message);
        return;
      }
      router.replace("/");
    } finally {
      setQuickBusy(null);
    }
  }

  return (
    <AuthCard
      title={t("auth.loginTitle")}
      onBack={goBack}
      header={<AuthBrandHeader tagline={t("auth.tagline")} />}
      footer={
        <>
          {DEMO_BYPASS_ENABLED ? (
            <DemoAccounts quickBusy={quickBusy} onPress={(email) => void quickLogin(email)} />
          ) : null}
        </>
      }
    >
      <AuthField label={t("auth.studentId")}>
        <Input
          value={studentId}
          onChangeText={(value) => {
            setStudentId(value);
            if (error) setError("");
          }}
          placeholder={t("auth.studentIdPlaceholder")}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="username"
          returnKeyType="next"
        />
      </AuthField>

      <AuthField label={t("auth.password")}>
        <PasswordInput
          value={password}
          onChangeText={(value) => {
            setPassword(value);
            if (error) setError("");
          }}
          placeholder={t("auth.password")}
          autoComplete="current-password"
          returnKeyType="go"
          onSubmitEditing={() => void submit()}
        />
      </AuthField>

      {error ? (
        <View style={styles.errorRow}>
          <Icon name="alert-circle-outline" size={16} color={colors.danger} />
          <Text style={styles.error}>{error}</Text>
        </View>
      ) : null}

      <Button
        title={t("auth.logIn")}
        onPress={() => void submit()}
        loading={loading}
        disabled={!studentId.trim() || !password}
      />

      <AuthLink
        label={t("auth.forgotPassword")}
        onPress={() => router.push("/(auth)/forgot")}
      />
      <AuthLink
        label={t("auth.createAccount")}
        onPress={() => router.push("/(onboarding)")}
        tone="primary"
      />

      {PROJECT_DISCLAIMER ? <Text style={styles.disclaimer}>{PROJECT_DISCLAIMER}</Text> : null}
    </AuthCard>
  );
}

/** Dev-only demo accounts, below the design's card. */
function DemoAccounts({ quickBusy, onPress }: { quickBusy: string | null; onPress: (email: string) => void }) {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  return (
    <View style={styles.demo}>
      <View style={styles.demoHead}>
        <Icon name="flask-outline" size={16} color={colors.primary} />
        <Text style={styles.demoTitle}>{t("auth.demoAccounts")}</Text>
      </View>
      <View style={styles.demoGrid}>
        {DEMO_MEMBERS.map((m) => (
          <Pressable
            key={m.id}
            style={styles.demoCard}
            onPress={() => onPress(m.email)}
            disabled={!!quickBusy}
            accessibilityRole="button"
            accessibilityLabel={t("auth.continueAs", { name: m.first_name })}
          >
            <Avatar
              size={40}
              profile={{
                id: m.id,
                first_name: m.first_name,
                middle_name: null,
                last_name: m.last_name,
                university_id: m.university_id,
                email: m.email,
                phone: m.phone,
                avatar_path: null,
                rating: m.rating,
                is_provider: true,
                created_at: "",
              }}
            />
            <Text style={styles.demoName}>{m.first_name}</Text>
            <Text style={styles.demoRole}>{quickBusy === m.email ? "..." : t("auth.logIn")}</Text>
          </Pressable>
        ))}
      </View>
      <Pressable
        style={styles.adminCard}
        onPress={() => onPress(DEMO_ADMIN.email)}
        disabled={!!quickBusy}
        accessibilityRole="button"
        accessibilityLabel={t("auth.adminLogin")}
      >
        <View style={styles.adminIcon}>
          <Icon name="shield-checkmark" size={18} color={colors.white} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.demoName}>{t("auth.adminLogin")}</Text>
          <Text style={styles.demoRole}>{t("admin.demoHint")}</Text>
        </View>
        <Text style={styles.adminChevron}>{quickBusy === DEMO_ADMIN.email ? "..." : ">"}</Text>
      </Pressable>
    </View>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    errorRow: { flexDirection: "row", alignItems: "flex-start", gap: spacing.xs },
    error: { flex: 1, fontSize: 13, fontWeight: "700", color: colors.danger },
    disclaimer: { textAlign: "center", fontSize: 12, lineHeight: 17, color: colors.textMuted },
    demo: {
      gap: spacing.md,
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      padding: spacing.lg,
      borderWidth: 1,
      borderColor: colors.border,
    },
    demoHead: { flexDirection: "row", alignItems: "center", gap: spacing.sm, justifyContent: "center" },
    demoTitle: { fontSize: 14, fontWeight: "800", color: colors.primary },
    demoGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, justifyContent: "center" },
    demoCard: {
      width: "47%",
      alignItems: "center",
      gap: 4,
      backgroundColor: colors.surfaceAlt,
      borderRadius: radius.md,
      padding: spacing.md,
    },
    demoName: { fontSize: 14, fontWeight: "800", color: colors.text },
    demoRole: { fontSize: 11, color: colors.textMuted },
    adminCard: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.md,
      backgroundColor: colors.primarySoft,
      borderRadius: radius.md,
      padding: spacing.md,
    },
    adminIcon: {
      width: 36,
      height: 36,
      borderRadius: radius.md,
      backgroundColor: colors.primarySolid,
      alignItems: "center",
      justifyContent: "center",
    },
    adminChevron: { fontSize: 20, fontWeight: "800", color: colors.primary },
  });
