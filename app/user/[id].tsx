import React from "react";
import { useLocalSearchParams } from "expo-router";
import { ProfileView } from "@/features/profile/ProfileView";
import { useAuthStore } from "@/stores/authStore";

export default function UserProfile() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const actorId = useAuthStore((s) => s.session?.user.id ?? null);
  if (!id) return null;
  return <ProfileView userId={id} isOwn={id === actorId} />;
}
