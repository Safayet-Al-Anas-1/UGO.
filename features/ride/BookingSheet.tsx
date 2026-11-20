import React, { useEffect, useMemo, useRef, useState } from "react";
import { View, Text, Modal, Pressable, TextInput, ScrollView, StyleSheet, Image, Alert, Platform } from "react-native";
import { useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Button } from "@/components/Button";
import { Chip } from "@/components/ui";
import { DhakaMap } from "./DhakaMap";
import { LocationPicker } from "./LocationPicker";
import { colors, radius, spacing } from "@/constants/theme";
import { useT } from "@/i18n";
import { backend } from "@/lib/backend";
import { estimateRoute, searchPlaces, formatBdt, DHAKA_CENTER, type LatLng, type Place } from "@/lib/dhaka";
import { bikeFare, carFare, parcelFare, platformChargeFor, PRICING } from "@/config/pricing";
import type { ServiceType, ParcelDetails, PlatformSummary } from "@/lib/types";
import { useAuthStore } from "@/stores/authStore";
import { useLocationStore } from "@/stores/locationStore";
import { toast } from "@/stores/toastStore";

type Props = {
  visible: boolean;
  onClose: () => void;
  userLocation?: LatLng | null;
  initialService?: ServiceType;
  initialDestination?: { point: LatLng; label: string; at?: number } | null;
};

export function BookingSheet({ visible, onClose, userLocation, initialService = "car", initialDestination = null }: Props) {
  const t = useT();
  const router = useRouter();
  const actorId = useAuthStore((s) => s.session?.user.id ?? null);
  const gpsCoords = useLocationStore((s) => s.coords);
  const gpsAccuracy = useLocationStore((s) => s.accuracy);
  const gpsLabel = useLocationStore((s) => s.label);
  const [service, setService] = useState<ServiceType>(initialService);
  const [seats, setSeats] = useState(1);
  const [pickedPickup, setPickedPickup] = useState<{ point: LatLng; label: string } | null>(null);
  const pickup = pickedPickup?.point ?? gpsCoords ?? userLocation ?? DHAKA_CENTER;
  const pickupLabel = pickedPickup?.label
    ?? (gpsCoords ? gpsLabel ?? t("ride.myLocation") : t("common.approxLocation"));
  const [picker, setPicker] = useState<null | "pickup" | "destination">(null);
  const [destQuery, setDestQuery] = useState("");
  const [destination, setDestination] = useState<LatLng | null>(null);
  const [destLabel, setDestLabel] = useState("");
  const [appliedDest, setAppliedDest] = useState<number | null>(null);
  const destNonce = initialDestination ? initialDestination.at ?? 0 : null;

  // Search picks a place before this sheet mounts; adopt it once per request.
  if (initialDestination && destNonce !== appliedDest) {
    setAppliedDest(destNonce);
    setDestination(initialDestination.point);
    setDestLabel(initialDestination.label);
    setDestQuery(initialDestination.label);
  }
  const [receiverName, setReceiverName] = useState("");
  const [receiverPhone, setReceiverPhone] = useState("");
  const [receiverOffice, setReceiverOffice] = useState("");
  const [size, setSize] = useState<ParcelDetails["size"]>("small");
  const [weight, setWeight] = useState("1");
  const [note, setNote] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const destInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  // The preset only lands once at mount, so re-apply it every time the sheet opens.
  const [wasVisible, setWasVisible] = useState(visible);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) {
      setService(initialService);
      setBusy(false);
    }
  }

  const suggestions = useMemo(() => searchPlaces(destQuery), [destQuery]);
  const routeInfo = useMemo(() => (destination ? estimateRoute(pickup, destination) : null), [pickup, destination]);
  const fare = useMemo(() => {
    if (!routeInfo) return 0;
    if (service === "bike") return bikeFare(routeInfo.distanceKm);
    if (service === "parcel") return parcelFare(routeInfo.distanceKm);
    return carFare(routeInfo.distanceKm, seats);
  }, [routeInfo, service, seats]);
  const platformCharge = routeInfo && service !== "parcel" ? platformChargeFor(fare) : 0;

  // Dues/suspension is reloaded every time the sheet opens so the notice is current.
  const [summary, setSummary] = useState<PlatformSummary | null>(null);
  useEffect(() => {
    if (!visible || !actorId) return;
    let cancelled = false;
    void backend.getPlatformSummary(actorId).then((s) => { if (!cancelled) setSummary(s); });
    return () => { cancelled = true; };
  }, [visible, actorId]);
  const needsPayment = !!summary && summary.unpaidCount >= PRICING.reminderAfterUnpaidRides;

  // Permission is requested when the rider opens the booking sheet, never at app launch.
  useEffect(() => {
    if (!visible) return;
    const state = useLocationStore.getState();
    if (!state.coords && state.permission !== "denied") void state.locate();
  }, [visible]);

  function chooseDestination(p: Place) {
    setDestination({ lat: p.lat, lng: p.lng });
    setDestLabel(p.name);
    setDestQuery(p.name);
  }

  async function pickGpsLocation() {
    setPickedPickup(null);
    const point = await useLocationStore.getState().locate();
    if (!point) toast(t("settings.locationDenied"), "info");
  }

  async function pickPhoto() {
    try {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, quality: 0.7 });
      if (!res.canceled && res.assets?.[0]) setPhoto(res.assets[0].uri);
    } catch {
      Alert.alert(t("common.error"));
    }
  }

  const canConfirm = !!destination && (service !== "parcel" || (receiverName.trim() && receiverPhone.trim()));

  async function confirm() {
    if (!actorId || busy) return;
    if (summary?.suspended) {
      toast(t("ride.accountSuspended"), "danger");
      return;
    }
    if (!destination) {
      toast(t("ride.chooseDestinationFirst"), "info");
      destInputRef.current?.focus();
      return;
    }
    if (service === "parcel" && (!receiverName.trim() || !receiverPhone.trim())) {
      toast(t("ride.parcelContactRequired"), "info");
      return;
    }
    setBusy(true);
    try {
      const parcel: ParcelDetails | null = service === "parcel" ? {
        receiver_name: receiverName.trim(), receiver_phone: receiverPhone.trim(),
        receiver_office: receiverOffice.trim() || null, size,
        weight_kg: Number(weight) || 0, note: note.trim() || null, photo_path: photo,
      } : null;
      const req = await backend.createRequest(actorId, {
        service, pickup, pickup_label: pickupLabel, destination, destination_label: destLabel, parcel,
        seats: service === "car" ? seats : undefined,
      });
      toast(t("ride.requestCreated"), "success");
      onClose();
      router.push(`/request/${req.id}`);
    } catch (e) {
      const msg = e instanceof Error && e.message === "suspended" ? t("ride.accountSuspended") : e instanceof Error ? e.message : t("common.error");
      if (e instanceof Error && e.message === "suspended") setSummary((s) => (s ? { ...s, suspended: true } : s));
      toast(msg, "danger");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.scrim}>
        <Pressable style={{ flex: 1 }} onPress={onClose} />
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <View style={styles.head}>
            <Text style={styles.title}>{service === "parcel" ? t("ride.sendParcel") : t("ride.requestRide")}</Text>
            <Pressable onPress={onClose} accessibilityLabel={t("common.close")} style={styles.close}><Ionicons name="close" size={24} color={colors.textMuted} /></Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
            {summary?.suspended ? (
              <View style={[styles.notice, { backgroundColor: colors.dangerSoft }]}>
                <Ionicons name="ban-outline" size={18} color={colors.danger} />
                <Text style={[styles.noticeText, { color: colors.danger }]}>
                  {t("ride.suspendedNotice", { reason: summary.due ? `${summary.due} TK` : t("ride.unpaidCharges") })}
                </Text>
              </View>
            ) : needsPayment ? (
              <View style={[styles.notice, { backgroundColor: colors.warningSoft }]}>
                <Ionicons name="alert-circle-outline" size={18} color={colors.warning} />
                <Text style={[styles.noticeText, { color: colors.text }]}>
                  {t("ride.payChargeNotice", { count: summary?.unpaidCount ?? 0, due: summary?.due ?? 0 })}
                </Text>
              </View>
            ) : null}

            <View style={styles.services}>
              <Chip label={t("ride.bike")} icon="bicycle-outline" active={service === "bike"} onPress={() => setService("bike")} />
              <Chip label={t("ride.car")} icon="car-sport-outline" active={service === "car"} onPress={() => setService("car")} />
              <Chip label={t("ride.parcel")} icon="cube-outline" active={service === "parcel"} onPress={() => setService("parcel")} />
            </View>

            {service === "car" ? (
              <View style={styles.seatBox}>
                <Text style={styles.fieldLabel}>{t("ride.seats")}</Text>
                <View style={styles.seatRow}>
                  {[1, 2, 3, 4].map((n) => (
                    <Pressable
                      key={n}
                      accessibilityRole="button"
                      accessibilityState={{ selected: seats === n }}
                      onPress={() => setSeats(n)}
                      style={[styles.seatChip, seats === n && styles.seatChipActive]}
                    >
                      <Text style={[styles.seatChipText, seats === n && styles.seatChipTextActive]}>
                        {n === PRICING.fullCarSeats ? t("ride.fullCar") : t("ride.seatCount", { count: n })}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <Text style={styles.seatHint}>{t("ride.seatHint", { rate: PRICING.carPerKmPerSeat })}</Text>
              </View>
            ) : null}

            <DhakaMap
              height={180}
              userLocation={gpsCoords ?? userLocation}
              userAccuracy={gpsAccuracy}
              pickup={pickup}
              destination={destination}
              route={destination ? [pickup, destination] : undefined}
              centerOverride={pickup}
              showControls={false}
            />

            {/* Pickup */}
            <View style={styles.field}>
              <View style={styles.fieldLabelRow}>
                <View style={[styles.marker, { backgroundColor: colors.accent }]}><Text style={styles.markerText}>A</Text></View>
                <Text style={styles.fieldLabel}>{t("ride.pickup")}</Text>
              </View>
              <View style={styles.pickupRow}>
                <Text style={styles.pickupValue} numberOfLines={1}>{pickupLabel}</Text>
                <Pressable onPress={() => setPicker("pickup")} style={styles.miniBtn} accessibilityRole="button">
                  <Ionicons name="map-outline" size={16} color={colors.primary} />
                  <Text style={styles.miniBtnText}>{t("ride.change")}</Text>
                </Pressable>
              </View>
              <Text style={styles.coords}>{pickup.lat.toFixed(6)}, {pickup.lng.toFixed(6)}</Text>
              <View style={styles.pickupActions}>
                <Pressable onPress={() => void pickGpsLocation()} style={styles.useCurrent}>
                  <Ionicons name="locate" size={15} color={colors.primary} />
                  <Text style={styles.useCurrentText}>{t("ride.useMyLocation")}</Text>
                </Pressable>
              </View>
            </View>

            {/* Destination autocomplete */}
            <View style={styles.field}>
              <View style={styles.fieldLabelRow}>
                <View style={[styles.marker, { backgroundColor: colors.primary }]}><Text style={styles.markerText}>B</Text></View>
                <Text style={styles.fieldLabel}>{t("ride.destination")}</Text>
                <Pressable onPress={() => setPicker("destination")} style={[styles.miniBtn, { marginLeft: "auto" }]} accessibilityRole="button">
                  <Ionicons name="map-outline" size={16} color={colors.primary} />
                  <Text style={styles.miniBtnText}>{t("ride.pickOnMap")}</Text>
                </Pressable>
              </View>
              <TextInput
                ref={destInputRef}
                value={destQuery}
                onChangeText={(v) => { setDestQuery(v); if (destination) { setDestination(null); setDestLabel(""); } }}
                placeholder={t("ride.searchDestination")}
                placeholderTextColor={colors.textMuted}
                style={styles.input}
              />
              {destQuery.length > 0 && !destination && suggestions.length > 0 ? (
                <View style={styles.suggestions}>
                  {suggestions.map((p) => (
                    <Pressable key={p.id} style={styles.suggestion} onPress={() => chooseDestination(p)}>
                      <Ionicons name="location-outline" size={18} color={colors.primary} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.suggestionName}>{p.name}</Text>
                        <Text style={styles.suggestionArea}>{p.area}, Dhaka</Text>
                      </View>
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </View>

            {/* Parcel fields */}
            {service === "parcel" ? (
              <View style={styles.parcelBox}>
                <Text style={styles.parcelTitle}>{t("ride.parcelDetails")}</Text>
                <TextInput value={receiverName} onChangeText={setReceiverName} placeholder={t("ride.receiverName")} placeholderTextColor={colors.textMuted} style={styles.input} />
                <TextInput value={receiverPhone} onChangeText={setReceiverPhone} placeholder={t("ride.receiverPhone")} placeholderTextColor={colors.textMuted} style={styles.input} keyboardType="phone-pad" />
                <TextInput value={receiverOffice} onChangeText={setReceiverOffice} placeholder={t("ride.receiverOffice")} placeholderTextColor={colors.textMuted} style={styles.input} />
                <Text style={styles.parcelHint}>
                  {destination ? t("ride.deliveryLocation", { place: destLabel }) : t("ride.deliveryLocationMissing")}
                </Text>
                <Text style={styles.parcelHint}>{t("ride.receiverOfficeHint")}</Text>
                <View style={styles.sizeRow}>
                  <Text style={styles.fieldLabel}>{t("ride.size")}</Text>
                  <View style={{ flexDirection: "row", gap: spacing.sm }}>
                    {(["small", "medium", "large"] as const).map((s) => (
                      <Chip key={s} label={t(`ride.${s}`)} active={size === s} onPress={() => setSize(s)} />
                    ))}
                  </View>
                </View>
                <TextInput value={weight} onChangeText={setWeight} placeholder={t("ride.weight")} placeholderTextColor={colors.textMuted} style={styles.input} keyboardType="numeric" />
                <TextInput value={note} onChangeText={setNote} placeholder={t("ride.note")} placeholderTextColor={colors.textMuted} style={[styles.input, { height: 70 }]} multiline />
                <Pressable onPress={() => void pickPhoto()} style={styles.photoBtn}>
                  {photo ? <Image source={{ uri: photo }} style={styles.photoThumb} /> : <Ionicons name="camera-outline" size={22} color={colors.primary} />}
                  <Text style={styles.photoText}>{t("ride.photo")}</Text>
                </Pressable>
              </View>
            ) : null}

            {/* Quote */}
            {routeInfo ? (
              <View style={styles.quote}>
                <View style={styles.quoteItem}><Text style={styles.quoteValue}>{routeInfo.distanceKm} km</Text><Text style={styles.quoteLabel}>{t("ride.distance")}</Text></View>
                <View style={styles.quoteDivider} />
                <View style={styles.quoteItem}><Text style={styles.quoteValue}>{routeInfo.durationMin} min</Text><Text style={styles.quoteLabel}>{t("ride.eta")}</Text></View>
                <View style={styles.quoteDivider} />
                <View style={styles.quoteItem}><Text style={[styles.quoteValue, { color: colors.primary }]}>{formatBdt(fare)}</Text><Text style={styles.quoteLabel}>{t("ride.fare")}</Text></View>
              </View>
            ) : (
              <Text style={styles.hint}>{t("ride.selectDestination")}</Text>
            )}

            {routeInfo && service === "parcel" ? (
              <View style={styles.chargeRow}>
                <Ionicons name="cube-outline" size={16} color={colors.textMuted} />
                <Text style={styles.chargeText}>{t("ride.parcelRate", { rate: PRICING.parcelPerKm })}</Text>
              </View>
            ) : null}

            {routeInfo && service !== "parcel" ? (
              <View style={styles.chargeRow}>
                <Ionicons name="receipt-outline" size={16} color={colors.textMuted} />
                <Text style={styles.chargeText}>
                  {t("ride.platformCharge", { amount: platformCharge })}{" "}
                  {t("ride.platformChargeTiers", {
                    low: PRICING.platformFee.under50,
                    mid: PRICING.platformFee.under100,
                    high: PRICING.platformFee.from100,
                  })}
                </Text>
              </View>
            ) : null}
          </ScrollView>

          <View style={styles.footer}>
            {summary?.suspended ? (
              <Text style={[styles.footerHint, { color: colors.danger }]}>{t("ride.accountSuspended")}</Text>
            ) : !canConfirm ? (
              <Text style={styles.footerHint}>
                {!destination ? t("ride.chooseDestinationFirst") : t("ride.parcelContactRequired")}
              </Text>
            ) : null}
            <Button
              title={busy ? t("ride.creating") : !destination ? t("ride.chooseDestination") : service === "parcel" ? t("ride.sendParcel") : t("ride.requestRide")}
              onPress={() => void confirm()}
              disabled={busy || !!summary?.suspended}
              loading={busy}
              variant="secondary"
            />
          </View>
        </View>

        <LocationPicker
          visible={picker !== null}
          mode={picker === "pickup" ? "pickup" : "destination"}
          title={picker === "pickup" ? t("ride.pickup") : t("ride.destination")}
          initial={picker === "pickup" ? pickup : destination ?? pickup}
          userLocation={gpsCoords ?? userLocation}
          userAccuracy={gpsAccuracy}
          onCancel={() => setPicker(null)}
          onConfirm={(point, label) => {
            if (picker === "pickup") {
              setPickedPickup({ point, label });
            } else {
              setDestination(point);
              setDestLabel(label);
              setDestQuery(label);
            }
            setPicker(null);
          }}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: colors.scrim, justifyContent: "flex-end" },
  sheet: { backgroundColor: colors.background, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, maxHeight: "92%", paddingBottom: Platform.OS === "ios" ? 20 : 0 },
  handle: { alignSelf: "center", width: 44, height: 5, borderRadius: 3, backgroundColor: colors.borderStrong, marginTop: spacing.sm },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  title: { fontSize: 20, fontWeight: "800", color: colors.text },
  close: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  body: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl },
  services: { flexDirection: "row", gap: spacing.sm },
  notice: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm, padding: spacing.md, borderRadius: radius.md },
  noticeText: { flex: 1, fontSize: 13, fontWeight: "600", lineHeight: 18 },
  seatBox: { gap: spacing.sm, backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing.md, borderWidth: 1, borderColor: colors.border },
  seatRow: { flexDirection: "row", gap: spacing.sm },
  seatChip: { flex: 1, alignItems: "center", paddingVertical: 10, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background },
  seatChipActive: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  seatChipText: { fontSize: 13, fontWeight: "700", color: colors.textMuted },
  seatChipTextActive: { color: colors.primary },
  seatHint: { fontSize: 12, color: colors.textMuted },
  chargeRow: { flexDirection: "row", alignItems: "flex-start", gap: 6, paddingHorizontal: spacing.xs },
  chargeText: { flex: 1, fontSize: 12, color: colors.textMuted, lineHeight: 17 },
  field: { backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing.md, gap: spacing.sm, borderWidth: 1, borderColor: colors.border },
  fieldLabelRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  marker: { width: 22, height: 22, borderRadius: 6, alignItems: "center", justifyContent: "center" },
  markerText: { color: colors.white, fontWeight: "800", fontSize: 12 },
  fieldLabel: { fontSize: 13, fontWeight: "800", color: colors.textMuted, textTransform: "uppercase", letterSpacing: 0.5 },
  pickupRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  pickupValue: { flex: 1, fontSize: 16, fontWeight: "700", color: colors.text },
  coords: { fontSize: 12, color: colors.textMuted },
  pickupActions: { flexDirection: "row", alignItems: "center", gap: spacing.lg },
  miniBtn: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.full, backgroundColor: colors.primarySoft },
  miniBtnText: { color: colors.primary, fontSize: 12, fontWeight: "700" },
  useCurrent: { flexDirection: "row", alignItems: "center", gap: 5 },
  useCurrentText: { color: colors.primary, fontSize: 13, fontWeight: "700" },
  input: { height: 50, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: spacing.md, fontSize: 15, color: colors.text, backgroundColor: colors.background },
  suggestions: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, overflow: "hidden", backgroundColor: colors.surface },
  suggestion: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border },
  suggestionName: { fontSize: 15, fontWeight: "700", color: colors.text },
  suggestionArea: { fontSize: 12, color: colors.textMuted },
  parcelBox: { gap: spacing.sm, backgroundColor: colors.accentSoft, borderRadius: radius.md, padding: spacing.md },
  parcelTitle: { fontSize: 15, fontWeight: "800", color: colors.accentDark },
  parcelHint: { fontSize: 12, color: colors.textMuted, lineHeight: 17 },
  sizeRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  photoBtn: { flexDirection: "row", alignItems: "center", gap: spacing.sm, padding: spacing.sm, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  photoThumb: { width: 40, height: 40, borderRadius: 8 },
  photoText: { fontSize: 13, color: colors.textMuted, fontWeight: "600" },
  quote: { flexDirection: "row", alignItems: "center", backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing.lg, borderWidth: 1, borderColor: colors.border },
  quoteItem: { flex: 1, alignItems: "center", gap: 2 },
  quoteValue: { fontSize: 18, fontWeight: "800", color: colors.text },
  quoteLabel: { fontSize: 12, color: colors.textMuted },
  quoteDivider: { width: 1, height: 32, backgroundColor: colors.border },
  hint: { textAlign: "center", color: colors.textMuted, fontSize: 13, padding: spacing.sm },
  footer: { padding: spacing.lg, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
  footerHint: { fontSize: 12, color: colors.textMuted, fontWeight: "600", textAlign: "center", marginBottom: spacing.sm },
});