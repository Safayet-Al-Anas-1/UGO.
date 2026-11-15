import React, { useEffect } from "react";
import { View, Text, StyleSheet, ScrollView, Pressable } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { MomentsStrip } from "@/features/moments/MomentsStrip";
import { PostCard } from "@/features/community/PostCard";
import { EmptyState } from "@/components/ui";
import { Logo } from "@/components/Logo";
import { colors, spacing, shadow } from "@/constants/theme";
import { useT } from "@/i18n";
import { useDataStore } from "@/stores/dataStore";

export default function Community() {
  const t = useT();
  const router = useRouter();
  const posts = useDataStore((s) => s.posts);
  const markSeen = useDataStore((s) => s.markCommunitySeen);

  useEffect(() => {
    markSeen();
  }, [markSeen, posts.length]);

  return (
    <SafeAreaView style={styles.safe} edges={["top"]}>
      <View style={styles.appbar}>
        <Logo size={26} />
        <Text style={styles.title}>{t("community.title")}</Text>
        <View style={{ width: 40 }} />
      </View>
      <ScrollView contentContainerStyle={styles.body} stickyHeaderIndices={[0]}>
        <View style={styles.stickyStrip}><MomentsStrip /></View>
        <View style={styles.feed}>
          {posts.length === 0 ? (
            <EmptyState icon="people-outline" title={t("community.empty")} />
          ) : (
            posts.map((p) => <PostCard key={p.id} post={p} />)
          )}
        </View>
      </ScrollView>

      <Pressable style={styles.fab} onPress={() => router.push("/create-post")} accessibilityRole="button" accessibilityLabel={t("community.createPost")}>
        <Ionicons name="add" size={30} color={colors.navy} />
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  appbar: { height: 56, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing.lg, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  title: { fontSize: 18, fontWeight: "800", color: colors.text },
  body: { paddingBottom: 96 },
  stickyStrip: { backgroundColor: colors.background },
  feed: { padding: spacing.lg, gap: spacing.md },
  fab: { position: "absolute", right: 20, bottom: 24, width: 60, height: 60, borderRadius: 30, backgroundColor: colors.accent, alignItems: "center", justifyContent: "center", ...shadow.float },
});