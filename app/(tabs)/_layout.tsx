import React from "react";
import { Tabs } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useT } from "@/i18n";
import { colors } from "@/constants/theme";
import { useAuthStore } from "@/stores/authStore";
import { useDataStore, unreadChatCount, communityBadge } from "@/stores/dataStore";

export default function TabsLayout() {
  const t = useT();
  const actorId = useAuthStore((s) => s.session?.user.id ?? null);
  const conversations = useDataStore((s) => s.conversations);
  const posts = useDataStore((s) => s.posts);
  const moments = useDataStore((s) => s.moments);
  const seenAt = useDataStore((s) => s.communitySeenAt);

  const chatUnread = unreadChatCount(conversations);
  const communityUnread = communityBadge(posts, moments, actorId, seenAt);

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarLabelStyle: { fontSize: 11, fontWeight: "700" },
        tabBarStyle: {
          borderTopColor: colors.border,
          backgroundColor: colors.white,
          height: 64,
          paddingTop: 6,
          paddingBottom: 8,
        },
        tabBarItemStyle: { paddingVertical: 2 },
        headerShown: false,
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: t("tabs.home"), tabBarIcon: ({ color, size, focused }) => <Ionicons name={focused ? "home" : "home-outline"} color={color as string} size={size} /> }}
      />
      <Tabs.Screen
        name="rideshare"
        options={{ title: t("tabs.rideshare"), tabBarIcon: ({ color, size, focused }) => <Ionicons name={focused ? "car" : "car-outline"} color={color as string} size={size} /> }}
      />
      <Tabs.Screen
        name="chat"
        options={{
          title: t("tabs.chat"),
          tabBarBadge: chatUnread > 0 ? chatUnread : undefined,
          tabBarBadgeStyle: { backgroundColor: colors.danger, color: colors.white, fontSize: 10, fontWeight: "700" },
          tabBarIcon: ({ color, size, focused }) => <Ionicons name={focused ? "chatbubbles" : "chatbubbles-outline"} color={color as string} size={size} />,
        }}
      />
      <Tabs.Screen
        name="community"
        options={{
          title: t("tabs.community"),
          tabBarBadge: communityUnread > 0 ? communityUnread : undefined,
          tabBarBadgeStyle: { backgroundColor: colors.accent, color: colors.navy, fontSize: 10, fontWeight: "700" },
          tabBarIcon: ({ color, size, focused }) => <Ionicons name={focused ? "people" : "people-outline"} color={color as string} size={size} />,
        }}
      />
    </Tabs>
  );
}