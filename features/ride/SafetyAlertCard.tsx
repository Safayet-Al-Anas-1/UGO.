/**
 * Route-deviation alert, shown on BOTH phones at the same time.
 *
 * Exactly two choices:
 *   "I'm OK, thank you"  → dismiss, log the response, offer "Show new route"
 *   "Danger"             → open the Safety screen (call 999, share with the
 *                          emergency contact, notify support), flag the ride for
 *                          admin review, notify the other person
 *
 * If nobody answers within 60 s the backend re-sends the alert once and logs it;
 * the card shows that state instead of pretending someone has seen it.
 */
import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { Icon } from "@/components/Icon";
import { Button } from "@/components/Button";
import { colors, radius, spacing, useThemedStyles } from "@/constants/theme";
import { useT } from "@/i18n";
import { backend } from "@/lib/backend";
import type { RideRequest } from "@/lib/types";
import { useRideLiveStore } from "@/stores/rideLiveStore";

type Props = {
  request: RideRequest;
  actorId: string;
  onShowNewRoute?: () => void;
  rerouting?: boolean;
};

export function SafetyAlertCard({ request, actorId, onShowNewRoute, rerouting }: Props) {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const router = useRouter();
  const live = useRideLiveStore((s) => s.rides[request.id]);
  const [answered, setAnswered] = useState<null | "ok" | "danger">(null);
  const [busy, setBusy] = useState(false);

  const alert = live?.alert ?? null;
  const escalated = !!live?.events?.some(
    (e) => e.kind === "no_response" && alert && e.created_at > alert.at,
  );

  // While an alert is open, ask the backend whether the 60 s escalation applies.
  useEffect(() => {
    if (!alert) return;
    const timer = setInterval(() => {
      void backend.escalateSafetyIfNeeded(request.id).then((changed) => {
        if (changed) void useRideLiveStore.getState().refresh(request.id);
      });
    }, 5000);
    return () => clearInterval(timer);
  }, [alert, request.id]);

  // `answered` only drives the post-response view; a new alert renders the
  // buttons again because `alert` is non-null, so no state reset is needed.
  if (!alert && !answered) return null;

  async function respond(kind: "ok" | "danger") {
    if (busy) return;
    setBusy(true);
    setAnswered(kind);
    try {
      await backend.respondToRideSafety(actorId, request.id, kind);
      await useRideLiveStore.getState().refresh(request.id);
      if (kind === "danger") router.push(`/safety/${request.id}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <View style={styles.icon}>
          <Icon name="warning" size={20} color={colors.white} />
        </View>
        <Text style={styles.title}>{t("safety.deviationTitle")}</Text>
      </View>

      {alert ? (
        <>
          <Text style={styles.body}>{t("safety.deviationBody")}</Text>
          <View style={styles.buttons}>
            <Button
              title={t("safety.okButton")}
              variant="ghost"
              onPress={() => void respond("ok")}
              disabled={busy}
              style={{ flex: 1 }}
            />
            <Button
              title={t("safety.dangerButton")}
              variant="danger"
              onPress={() => void respond("danger")}
              loading={busy}
              style={{ flex: 1 }}
            />
          </View>
          {escalated ? <Text style={styles.escalated}>{t("safety.noResponse")}</Text> : null}
        </>
      ) : (
        <>
          <Text style={styles.body}>
            {answered === "danger" ? t("safety.alertSent") : t("safety.okLogged")}
          </Text>
          {answered === "ok" ? (
            <Button
              title={t("safety.showNewRoute")}
              variant="secondary"
              loading={rerouting}
              onPress={() => onShowNewRoute?.()}
            />
          ) : (
            <Pressable onPress={() => router.push(`/safety/${request.id}`)} accessibilityRole="button">
              <Text style={styles.link}>{t("safety.openSafety")}</Text>
            </Pressable>
          )}
        </>
      )}
    </View>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    card: {
      gap: spacing.md,
      backgroundColor: colors.dangerSoft,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.danger,
      padding: spacing.lg,
    },
    head: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
    icon: {
      width: 32, height: 32, borderRadius: 16, backgroundColor: colors.danger,
      alignItems: "center", justifyContent: "center",
    },
    title: { flex: 1, fontSize: 16, fontWeight: "800", color: colors.danger },
    body: { fontSize: 13, color: colors.text, lineHeight: 19 },
    buttons: { flexDirection: "row", gap: spacing.sm },
    escalated: { fontSize: 12, fontWeight: "700", color: colors.danger },
    link: { fontSize: 13, fontWeight: "800", color: colors.danger, textAlign: "center" },
  });
