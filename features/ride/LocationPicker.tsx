import React, { useEffect, useState } from "react";
import { View, Text, Pressable, StyleSheet, ActivityIndicator } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Icon } from "@/components/Icon";
import { Button } from "@/components/Button";
import { DhakaMap } from "./DhakaMap";
import { reverseGeocode } from "@/lib/geocode";
import { DHAKA_CENTER, type LatLng } from "@/lib/dhaka";
import { useLocationStore } from "@/stores/locationStore";
import { colors, radius, shadow, spacing, useThemedStyles } from "@/constants/theme";
import { useT } from "@/i18n";

type Props = {
  visible: boolean;
  mode: "pickup" | "destination";
  title: string;
  initial?: LatLng | null;
  userLocation?: LatLng | null;
  userAccuracy?: number | null;
  onCancel: () => void;
  onConfirm: (point: LatLng, label: string) => void;
};

export function LocationPicker(props: Props) {
  if (!props.visible) return null;
  const start = props.initial ?? props.userLocation ?? DHAKA_CENTER;
  return <PickerBody {...props} start={start} />;
}

function coordKey(p: LatLng) {
  return `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`;
}

function formatCoord(p: LatLng) {
  return `${p.lat.toFixed(6)}, ${p.lng.toFixed(6)}`;
}

type BodyProps = Props & { start: LatLng };

function PickerBody({ mode, title, userLocation, userAccuracy, onCancel, onConfirm, start }: BodyProps) {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const locating = useLocationStore((s) => s.locating);
  const [center, setCenter] = useState<LatLng>(start);
  const [mapHeight, setMapHeight] = useState(0);
  const [resolved, setResolved] = useState<{ key: string; label: string | null } | null>(null);
  const key = coordKey(center);

  useEffect(() => {
    let cancelled = false;
    void reverseGeocode(center).then((label) => {
      if (!cancelled) setResolved({ key, label });
    });
    return () => { cancelled = true; };
  }, [center, key]);

  const resolving = resolved?.key !== key;
  const label = resolving ? null : resolved?.label ?? null;

  async function goToMyLocation() {
    const p = await useLocationStore.getState().locate();
    if (p) setCenter(p);
  }

  return (
    <View style={StyleSheet.absoluteFill}>
      <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
        <View style={styles.header}>
          <Pressable onPress={onCancel} style={styles.headerBtn} accessibilityLabel={t("common.cancel")} accessibilityRole="button">
            <Icon name="close" size={24} color={colors.text} />
          </Pressable>
          <Text style={styles.title} numberOfLines={1}>{title}</Text>
          <View style={styles.headerBtn} />
        </View>

        <View style={styles.mapWrap} onLayout={(e) => setMapHeight(e.nativeEvent.layout.height)}>
          {mapHeight > 0 ? (
            <DhakaMap
              height={mapHeight}
              rounded={false}
              userLocation={userLocation}
              userAccuracy={userAccuracy}
              mode={mode}
              centerOverride={start}
              onCenterChange={setCenter}
            />
          ) : null}
        </View>

        <View style={styles.panel}>
          <Text style={styles.hint}>{t("ride.moveMap")}</Text>

          <View style={styles.addressRow}>
            <Icon
              name={mode === "pickup" ? "radio-button-on" : "location"}
              size={20}
              color={mode === "pickup" ? colors.accentDark : colors.primary}
            />
            <View style={{ flex: 1 }}>
              <Text style={styles.address} numberOfLines={2}>
                {resolving ? t("ride.searchingAddress") : label ?? t("ride.pickedPoint")}
              </Text>
              <Text style={styles.coords}>{formatCoord(center)}</Text>
            </View>
          </View>

          <Pressable style={styles.currentBtn} onPress={() => void goToMyLocation()} disabled={locating} accessibilityRole="button">
            {locating ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <Icon name="locate" size={17} color={colors.primary} />
            )}
            <Text style={styles.currentText}>{locating ? t("ride.locating") : t("ride.useMyLocation")}</Text>
          </Pressable>

          <Button
            title={t("ride.confirmLocation")}
            variant="secondary"
            onPress={() => onConfirm(center, label ?? formatCoord(center))}
          />
        </View>
      </SafeAreaView>
    </View>
  );
}

const makeStyles = () => StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  title: { flex: 1, textAlign: "center", fontSize: 17, fontWeight: "800", color: colors.text },
  mapWrap: { flex: 1 },
  panel: {
    backgroundColor: colors.surface,
    padding: spacing.lg,
    gap: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    ...shadow.card,
  },
  hint: { fontSize: 12, color: colors.textMuted, textAlign: "center" },
  addressRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.background,
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  address: { fontSize: 15, fontWeight: "700", color: colors.text, lineHeight: 20 },
  coords: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  currentBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: spacing.xs },
  currentText: { color: colors.primary, fontSize: 14, fontWeight: "700" },
});
