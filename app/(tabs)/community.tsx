import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View, Text, StyleSheet, FlatList, Pressable } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Icon } from "@/components/Icon";
import { MomentsStrip } from "@/features/moments/MomentsStrip";
import { PostCard } from "@/features/community/PostCard";
import { EmptyState } from "@/components/ui";
import { FeedSkeleton } from "@/components/Skeleton";
import { AppWordmark } from "@/components/AppWordmark";
import { colors, radius, shadow, spacing, useThemedStyles } from "@/constants/theme";
import { useT } from "@/i18n";
import { buildEngagement, rankForYou, rankLatest } from "@/lib/recommend";
import type { Post } from "@/lib/types";
import { useAuthStore } from "@/stores/authStore";
import { useDataStore, blockedUserIds } from "@/stores/dataStore";
import { useInterestStore } from "@/stores/interestStore";

type FeedTab = "foryou" | "latest";

const VIEWABILITY = { itemVisiblePercentThreshold: 50, minimumViewTime: 800 };
const DWELL_MIN_MS = 8000;
const PAGE_SIZE = 12;

export default function Community() {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const router = useRouter();
  const actorId = useAuthStore((s) => s.session?.user.id ?? null);
  const posts = useDataStore((s) => s.posts);
  const likes = useDataStore((s) => s.likes);
  const comments = useDataStore((s) => s.comments);
  const blocks = useDataStore((s) => s.blocks);
  const markSeen = useDataStore((s) => s.markCommunitySeen);
  const interest = useInterestStore((s) => s.profile);
  const loadInterest = useInterestStore((s) => s.load);
  const ready = useDataStore((s) => s.ready);
  const [tab, setTab] = useState<FeedTab>("foryou");
  const [limit, setLimit] = useState(PAGE_SIZE);
  // Only the card filling most of the viewport may keep its video playing.
  const [activePostId, setActivePostId] = useState<string | null>(null);

  useEffect(() => {
    if (actorId) void loadInterest(actorId);
  }, [actorId, loadInterest]);

  useEffect(() => {
    markSeen();
  }, [markSeen, posts.length]);

  const visible = useMemo(() => {
    const hidden = blockedUserIds(blocks, actorId);
    return posts.filter((p) => !hidden.has(p.user_id));
  }, [posts, blocks, actorId]);

  const engagement = useMemo(() => buildEngagement(likes, comments), [likes, comments]);

  const feed = useMemo(
    () => (tab === "latest" ? rankLatest(visible) : rankForYou(visible, interest, engagement)),
    [tab, visible, interest, engagement],
  );

  // Render a page at a time; the rest of the ranked feed loads on scroll.
  const page = useMemo(() => feed.slice(0, limit), [feed, limit]);

  const renderPost = useCallback(
    ({ item }: { item: Post }) => <PostCard post={item} videoVisible={item.id === activePostId} />,
    [activePostId],
  );
  const loadMore = useCallback(() => {
    setLimit((current) => (current >= feed.length ? current : current + PAGE_SIZE));
  }, [feed.length]);

  // Dwell tracking: when a post leaves the viewport, feed its screen time into
  // the interest profile so long reads teach the feed what this user likes.
  const feedRef = useRef<Post[]>(feed);
  useEffect(() => {
    feedRef.current = feed;
  }, [feed]);

  const shownAt = useRef(new Map<string, number>());

  const flush = useCallback((id: string) => {
    const start = shownAt.current.get(id);
    if (start == null) return;
    shownAt.current.delete(id);
    const ms = Date.now() - start;
    if (ms < DWELL_MIN_MS) return;
    const post = feedRef.current.find((p) => p.id === id);
    if (post) useInterestStore.getState().recordDwell(post, ms);
  }, []);

  const flushAll = useCallback(() => {
    for (const id of [...shownAt.current.keys()]) flush(id);
  }, [flush]);

  useEffect(() => () => flushAll(), [flushAll]);

  const [onViewableItemsChanged] = useState(
    () =>
      ({ viewableItems }: { viewableItems: { item: Post }[] }) => {
        const now = Date.now();
        const visibleIds = new Set(viewableItems.map((v) => v.item.id));
        for (const id of [...shownAt.current.keys()]) if (!visibleIds.has(id)) flush(id);
        for (const id of visibleIds) if (!shownAt.current.has(id)) shownAt.current.set(id, now);
        setActivePostId(viewableItems[0]?.item.id ?? null);
      },
  );

  const [viewabilityConfig] = useState(VIEWABILITY);

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.appbar}>
        <AppWordmark size={26} />
        <Text style={styles.title} numberOfLines={1}>{t("community.title")}</Text>
        
      </View>

      <View style={styles.tabs}>
        {(["foryou", "latest"] as const).map((key) => (
          <Pressable
            key={key}
            onPress={() => { setTab(key); setLimit(PAGE_SIZE); }}
            style={[styles.tab, tab === key && styles.tabActive]}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === key }}
          >
            <Icon
              name={key === "foryou" ? "sparkles" : "time-outline"}
              size={16}
              color={tab === key ? colors.white : colors.textMuted}
            />
            <Text style={[styles.tabText, tab === key && styles.tabTextActive]}>
              {key === "foryou" ? t("community.forYou") : t("community.latest")}
            </Text>
          </Pressable>
        ))}
      </View>

      {!ready && feed.length === 0 ? (
        <View style={styles.body}>
          <FeedSkeleton rows={3} />
        </View>
      ) : (
        <FlatList
          data={page}
          keyExtractor={(p) => p.id}
          renderItem={renderPost}
          ListHeaderComponent={<View style={styles.strip}><MomentsStrip /></View>}
          ListEmptyComponent={<EmptyState icon="people-outline" title={t("community.empty")} />}
          contentContainerStyle={styles.body}
          ListFooterComponent={<View style={{ height: 96 }} />}
          onViewableItemsChanged={onViewableItemsChanged}
          viewabilityConfig={viewabilityConfig}
          onEndReached={loadMore}
          onEndReachedThreshold={0.6}
          removeClippedSubviews
          initialNumToRender={6}
          maxToRenderPerBatch={6}
          windowSize={7}
        />
      )}

      <Pressable style={styles.fab} onPress={() => router.push("/create-post")} accessibilityRole="button" accessibilityLabel={t("community.createPost")}>
        <Icon name="add" size={30} color={colors.navy} />
      </Pressable>
    </SafeAreaView>
  );
}

const makeStyles = () => StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  appbar: { height: 56, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  title: { flex: 1, textAlign: "center", fontSize: 18, fontWeight: "800", color: colors.text },
  tabs: { flexDirection: "row", gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  tab: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: spacing.md, paddingVertical: 7, borderRadius: radius.full, backgroundColor: colors.surfaceAlt },
  tabActive: { backgroundColor: colors.primarySolid },
  tabText: { fontSize: 13, fontWeight: "800", color: colors.textMuted },
  tabTextActive: { color: colors.white },
  strip: { marginHorizontal: -spacing.lg, marginTop: -spacing.lg, marginBottom: spacing.lg },
  body: { padding: spacing.lg, gap: spacing.md },
  fab: { position: "absolute", right: 20, bottom: 24, width: 60, height: 60, borderRadius: 30, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center", ...shadow.float },
});
