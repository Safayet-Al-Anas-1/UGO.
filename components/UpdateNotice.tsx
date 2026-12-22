/**
 * Non-blocking update notice.
 *
 * Android: compares the installed app version with `downloads/release.json`
 * (or the bundled copy) and offers Update / Later. It floats above the current
 * screen, never blocks authentication and never runs during the splash.
 * Dismissing hides it for the rest of the session (module-level flag, so it is
 * not re-shown on navigation).
 *
 * Web: no APK logic. If a newer release is published it points at /download,
 * which explains the install options for the visitor's device.
 *
 * iOS: nothing. Side-loading does not exist there; the download page owns the
 * PWA / TestFlight story.
 */
import React, { useCallback, useEffect, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { Icon } from "@/components/Icon";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { DOWNLOAD_PAGE_PATH } from "@/config/release";
import { useT } from "@/i18n";
import {
  fetchLatestRelease,
  installedAppInfo,
  isNewerRelease,
  openExternal,
  type ReleaseInfo,
} from "@/lib/release";
import { colors, radius, shadow, spacing, useThemedStyles } from "@/constants/theme";

let dismissedThisSession = false;

export function UpdateNotice({ enabled }: { enabled: boolean }) {
  const styles = useThemedStyles(makeStyles);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const t = useT();
  const [latest, setLatest] = useState<ReleaseInfo | null>(null);
  const [current] = useState(() => installedAppInfo());

  useEffect(() => {
    if (!enabled || dismissedThisSession) return;
    const isAndroid = Platform.OS === "android";
    const isWeb = Platform.OS === "web";
    if (!isAndroid && !isWeb) return;

    let alive = true;
    const installed = current;

    // Wait for the splash to finish (2000ms) before touching the network or
    // painting anything: an update prompt must never cover the animation or
    // compete with session restore.
    const timer = setTimeout(() => {
      void fetchLatestRelease().then((release) => {
        if (!alive || !release) return;
        if (!isNewerRelease(release, installed)) return;
        setLatest(release);
      });
    }, 2500);

    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [current, enabled]);

  const dismiss = useCallback(() => {
    dismissedThisSession = true;
    setLatest(null);
  }, []);

  const update = useCallback(async () => {
    if (!latest) return;
    dismissedThisSession = true;
    // On Android the APK opens in the system browser, which downloads it; the
    // download page is the fallback when the metadata has no direct link.
    const opened = await openExternal(latest.downloadUrl);
    setLatest(null);
    if (!opened) router.push(DOWNLOAD_PAGE_PATH);
  }, [latest, router]);

  if (!latest) return null;

  return (
    <View
      style={[styles.wrap, { bottom: insets.bottom + spacing.md }]}
      pointerEvents="box-none"
      accessibilityLiveRegion="polite"
    >
      <View style={styles.card}>
        <View style={styles.head}>
          <View style={styles.icon}>
            <Icon name="cloud-download-outline" size={18} color={colors.white} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{t("update.available")}</Text>
            <Text style={styles.meta}>
              {t("update.versions", { current: current.version, latest: latest.version })}
            </Text>
          </View>
        </View>
        <View style={styles.actions}>
          <Pressable onPress={dismiss} accessibilityRole="button" style={[styles.button, styles.later]}>
            <Text style={styles.laterText}>{t("update.later")}</Text>
          </Pressable>
          <Pressable onPress={() => void update()} accessibilityRole="button" style={[styles.button, styles.now]}>
            <Text style={styles.nowText}>{t("update.now")}</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const makeStyles = () => StyleSheet.create({
  wrap: { position: "absolute", left: spacing.md, right: spacing.md, zIndex: 900 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadow.float,
  },
  head: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  icon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.primarySolid,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontSize: 15, fontWeight: "800", color: colors.text },
  meta: { fontSize: 12, fontWeight: "600", color: colors.textMuted, marginTop: 2 },
  actions: { flexDirection: "row", justifyContent: "flex-end", gap: spacing.sm },
  button: { minHeight: 44, paddingHorizontal: spacing.lg, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  later: { backgroundColor: colors.surfaceAlt },
  laterText: { fontSize: 14, fontWeight: "700", color: colors.text },
  now: { backgroundColor: colors.primarySolid },
  nowText: { fontSize: 14, fontWeight: "800", color: colors.white },
});
