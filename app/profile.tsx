import React from "react";
import { useLocalSearchParams } from "expo-router";
import { ProfileView } from "@/features/profile/ProfileView";
import { ProfileSkeleton } from "@/components/Skeleton";
import { useAuthStore } from "@/stores/authStore";

type Tab = "posts" | "moments" | "rides" | "ratings" | "money";
const TABS: Tab[] = ["posts", "moments", "rides", "ratings", "money"];

export default function Profile() {
  const { tab } = useLocalSearchParams<{ tab?: Tab }>();
  const profile = useAuthStore((s) => s.profile);
  const loading = useAuthStore((s) => s.loading);
  if (!profile) return loading ? <ProfileSkeleton /> : null;
  const initialTab = tab && TABS.includes(tab) ? tab : undefined;
  return <ProfileView userId={profile.id} isOwn initialTab={initialTab} />;
}
