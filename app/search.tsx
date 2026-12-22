import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  TextInput,
  ActivityIndicator,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Icon } from "@/components/Icon";
import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/Button";
import { Chip, EmptyState, IconButton } from "@/components/ui";
import { colors, radius, spacing, useThemedStyles } from "@/constants/theme";
import { useT } from "@/i18n";
import { backend } from "@/lib/backend";
import { DHAKA_CENTER } from "@/lib/dhaka";
import { MIN_PEOPLE_QUERY, searchPeople } from "@/lib/people";
import { formatPhone } from "@/lib/phone";
import {
  autocompletePlaces,
  isRemotePlaceSearch,
  resolvePlace,
  type PlaceDetails,
  type PlaceSuggestion,
} from "@/lib/places";
import { displayName, type Profile } from "@/lib/types";
import { useAuthStore } from "@/stores/authStore";
import { useBookingIntent } from "@/stores/bookingIntentStore";
import { useDataStore, blockedUserIds } from "@/stores/dataStore";
import { toast } from "@/stores/toastStore";

type Tab = "people" | "places";
type PeopleResult = { term: string; rows: Profile[]; error: string | null };
type PlaceResult = { term: string; rows: PlaceSuggestion[]; limited: number | null };

const DEBOUNCE_MS = 300;
const MIN_PLACE_QUERY = 2;

export default function SearchScreen() {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const router = useRouter();
  const actorId = useAuthStore((s) => s.session?.user.id ?? null);
  const blocks = useDataStore((s) => s.blocks);
  const hidden = blockedUserIds(blocks, actorId);

  const [tab, setTab] = useState<Tab>("people");
  const [query, setQuery] = useState("");
  const [term, setTerm] = useState("");
  const [peopleResult, setPeopleResult] = useState<PeopleResult | null>(null);
  const [placeResult, setPlaceResult] = useState<PlaceResult | null>(null);
  const [selected, setSelected] = useState<PlaceDetails | null>(null);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [chatBusy, setChatBusy] = useState<string | null>(null);

  useEffect(() => {
    const id = setTimeout(() => setTerm(query.trim()), DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [query]);

  useEffect(() => {
    if (tab !== "people" || term.length < MIN_PEOPLE_QUERY) return;
    let active = true;
    searchPeople(term)
      .then((rows) => { if (active) setPeopleResult({ term, rows, error: null }); })
      .catch(() => { if (active) setPeopleResult({ term, rows: [], error: t("search.error") }); });
    return () => { active = false; };
  }, [term, tab, t]);

  useEffect(() => {
    if (tab !== "places" || term.length < MIN_PLACE_QUERY) return;
    // Each keystroke cancels the previous request, so a slow answer for "mir"
    // can never overwrite the rows for "mirpur".
    const controller = new AbortController();
    let active = true;
    autocompletePlaces(term, DHAKA_CENTER, controller.signal)
      .then((outcome) => { if (active) setPlaceResult({ term, rows: outcome.rows, limited: outcome.limited }); })
      .catch(() => { if (active) setPlaceResult({ term, rows: [], limited: null }); });
    return () => { active = false; controller.abort(); };
  }, [term, tab]);

  const people = (peopleResult?.term === term ? peopleResult.rows : []).filter((p) => !hidden.has(p.id));
  const peopleLoading = tab === "people" && term.length >= MIN_PEOPLE_QUERY && peopleResult?.term !== term;
  const peopleError = peopleResult?.term === term ? peopleResult.error : null;
  const places = placeResult?.term === term ? placeResult.rows : [];
  const placesLimited = placeResult?.term === term ? placeResult.limited : null;
  const placesLoading = tab === "places" && term.length >= MIN_PLACE_QUERY && placeResult?.term !== term;
  const tooShort = term.length < (tab === "people" ? MIN_PEOPLE_QUERY : MIN_PLACE_QUERY);

  async function openChat(profile: Profile) {
    if (!actorId || profile.id === actorId || chatBusy) return;
    setChatBusy(profile.id);
    try {
      const conversationId = await backend.startConversation(actorId, profile.id);
      router.push(`/chat/${conversationId}`);
    } catch {
      toast(t("search.error"), "danger");
    } finally {
      setChatBusy(null);
    }
  }

  async function choosePlace(suggestion: PlaceSuggestion) {
    if (resolvingId) return;
    setResolvingId(suggestion.id);
    try {
      const details = await resolvePlace(suggestion);
      if (!details) {
        toast(t("search.error"), "danger");
        return;
      }
      setSelected(details);
    } finally {
      setResolvingId(null);
    }
  }

  function useAsDestination() {
    if (!selected) return;
    useBookingIntent.getState().request({ lat: selected.lat, lng: selected.lng }, selected.name);
    if (router.canGoBack()) router.back();
    else router.replace("/(tabs)");
  }

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <IconButton name="arrow-back" onPress={() => router.back()} label={t("common.back")} />
        <Text style={styles.title}>{t("search.title")}</Text>
        <View style={styles.headerSpacer} />
      </View>

      <View style={styles.searchBox}>
        <Icon name="search" size={19} color={colors.textMuted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={tab === "people" ? t("search.peoplePlaceholder") : t("search.placesPlaceholder")}
          placeholderTextColor={colors.textMuted}
          style={styles.input}
          autoFocus
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          accessibilityLabel={t("search.title")}
        />
        {query.length > 0 ? (
          <Pressable onPress={() => { setQuery(""); setSelected(null); }} accessibilityRole="button" accessibilityLabel={t("common.cancel")}>
            <Icon name="close-circle" size={19} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </View>

      <View style={styles.tabs}>
        <Chip label={t("search.people")} icon="people" active={tab === "people"} onPress={() => setTab("people")} />
        <Chip label={t("search.places")} icon="location" active={tab === "places"} onPress={() => setTab("places")} />
      </View>

      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        {tab === "places" && !isRemotePlaceSearch ? (
          <Text style={styles.notice}>{t("search.placesFallback")}</Text>
        ) : null}

        {tab === "places" && placesLimited ? (
          <Text style={styles.error}>{t("search.placesLimited", { seconds: placesLimited })}</Text>
        ) : null}

        {tab === "places" && selected ? (
          <View style={styles.selectedCard}>
            <View style={styles.selectedHead}>
              <Icon name="location" size={18} color={colors.primary} />
              <Text style={styles.selectedName} numberOfLines={2}>{selected.name}</Text>
            </View>
            <Text style={styles.meta}>{selected.address}</Text>
            <Text style={styles.coords}>{selected.lat.toFixed(5)}, {selected.lng.toFixed(5)}</Text>
            <Button title={t("search.useAsDestination")} onPress={useAsDestination} />
          </View>
        ) : null}

        {tooShort ? (
          <EmptyState
            icon={tab === "people" ? "people-outline" : "map-outline"}
            title={tab === "people" ? t("search.peopleHint") : t("search.placesHint")}
            subtitle={tab === "people" ? t("search.peoplePrompt") : t("search.placesPrompt")}
          />
        ) : null}

        {tab === "people" && !tooShort ? (
          peopleLoading ? (
            <View style={styles.loading}><ActivityIndicator color={colors.primary} /><Text style={styles.meta}>{t("search.loading")}</Text></View>
          ) : peopleError ? (
            <Text style={styles.error}>{peopleError}</Text>
          ) : people.length === 0 ? (
            <EmptyState icon="person-outline" title={t("search.noPeople")} />
          ) : (
            people.map((profile) => {
              const isMe = profile.id === actorId;
              return (
                <Pressable
                  key={profile.id}
                  style={styles.row}
                  onPress={() => router.push({ pathname: "/user/[id]", params: { id: profile.id } })}
                  disabled={isMe}
                  accessibilityRole="button"
                  accessibilityLabel={displayName(profile)}
                >
                  <Avatar profile={profile} size={48} />
                  <View style={styles.rowBody}>
                    <View style={styles.rowTop}>
                      <Text style={styles.name} numberOfLines={1}>{displayName(profile)}</Text>
                      {isMe ? <Text style={styles.you}>{t("search.you")}</Text> : null}
                    </View>
                    <Text style={styles.meta} numberOfLines={1}>
                      {t("search.roll")} {profile.university_id || "—"}
                      {profile.phone ? ` · ${formatPhone(profile.phone)}` : ""}
                    </Text>
                    <Text style={styles.meta} numberOfLines={1}>
                      {profile.email}
                    </Text>
                  </View>
                  {chatBusy === profile.id ? (
                    <ActivityIndicator size="small" color={colors.primary} />
                  ) : isMe ? null : (
                    <Pressable
                      onPress={() => void openChat(profile)}
                      accessibilityRole="button"
                      accessibilityLabel={t("profile.message")}
                      hitSlop={8}
                    >
                      <Icon name="chatbubble-outline" size={20} color={colors.textMuted} />
                    </Pressable>
                  )}
                </Pressable>
              );
            })
          )
        ) : null}

        {tab === "places" && !tooShort ? (
          placesLoading ? (
            <View style={styles.loading}><ActivityIndicator color={colors.primary} /><Text style={styles.meta}>{t("search.loading")}</Text></View>
          ) : places.length === 0 ? (
            <EmptyState icon="location-outline" title={t("search.noPlaces")} />
          ) : (
            places.map((place) => (
              <Pressable
                key={`${place.source}:${place.id}`}
                style={[styles.row, selected?.id === place.id && styles.rowSelected]}
                onPress={() => void choosePlace(place)}
                accessibilityRole="button"
                accessibilityLabel={place.primary}
              >
                <View style={styles.pin}>
                  <Icon name="location-outline" size={20} color={colors.primary} />
                </View>
                <View style={styles.rowBody}>
                  <Text style={styles.name} numberOfLines={1}>{place.primary}</Text>
                  {place.secondary ? <Text style={styles.meta} numberOfLines={2}>{place.secondary}</Text> : null}
                </View>
                {resolvingId === place.id ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : (
                  <Icon name="chevron-forward" size={18} color={colors.textMuted} />
                )}
              </Pressable>
            ))
          )
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const makeStyles = () => StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.sm, paddingVertical: spacing.sm, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  title: { flex: 1, fontSize: 18, fontWeight: "800", color: colors.text },
  headerSpacer: { width: 44 },
  searchBox: { flexDirection: "row", alignItems: "center", gap: spacing.sm, marginHorizontal: spacing.lg, marginTop: spacing.md, paddingHorizontal: spacing.md, height: 48, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  input: { flex: 1, fontSize: 16, color: colors.text, paddingVertical: 0 },
  tabs: { flexDirection: "row", gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  body: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.sm },
  notice: { fontSize: 12, color: colors.textMuted, lineHeight: 18, marginBottom: spacing.xs },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: spacing.md },
  rowSelected: { borderColor: colors.primary },
  rowBody: { flex: 1, gap: 3 },
  rowTop: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  name: { flexShrink: 1, fontSize: 15, fontWeight: "800", color: colors.text },
  meta: { fontSize: 12, color: colors.textMuted },
  you: { fontSize: 11, fontWeight: "800", color: colors.primary, backgroundColor: colors.primarySoft, borderRadius: radius.sm, paddingHorizontal: 6, paddingVertical: 1 },
  pin: { width: 44, height: 44, borderRadius: radius.full, backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" },
  loading: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm, paddingVertical: spacing.xl },
  error: { fontSize: 13, color: colors.danger, textAlign: "center", paddingVertical: spacing.lg },
  selectedCard: { backgroundColor: colors.primarySoft, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.primary, padding: spacing.md, gap: spacing.xs, marginBottom: spacing.xs },
  selectedHead: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  selectedName: { flex: 1, fontSize: 16, fontWeight: "800", color: colors.text },
  coords: { fontSize: 12, color: colors.textMuted, marginBottom: spacing.xs },
});
