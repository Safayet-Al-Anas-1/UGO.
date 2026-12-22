import React from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import { Image } from "expo-image";
import { colors, useThemedStyles } from "@/constants/theme";
import { initials, type Profile } from "@/lib/types";

export function hueFromId(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 360;
  return h;
}

type Ring = "unseen" | "seen" | "none";

export function Avatar({
  profile,
  uri,
  size = 48,
  ring = "none",
  onPress,
}: {
  profile?: Profile | null;
  uri?: string | null;
  size?: number;
  ring?: Ring;
  onPress?: () => void;
}) {
  const styles = useThemedStyles(makeStyles);
  const hue = profile ? hueFromId(profile.id) : 210;
  const src = uri ?? profile?.avatar_path ?? null;
  const border = Math.max(2, Math.round(size * 0.06));
  const inner = size - border * 2 - (ring !== "none" ? 4 : 0);

  const body = (
    <View
      style={[
        styles.circle,
        {
          width: inner,
          height: inner,
          borderRadius: inner / 2,
          backgroundColor: `hsl(${hue}, 62%, 88%)`,
          margin: ring !== "none" ? 2 : 0,
        },
      ]}
    >
      {src ? (
        <Image
          source={{ uri: src }}
          style={{ width: inner, height: inner, borderRadius: inner / 2 }}
          contentFit="cover"
          cachePolicy="memory-disk"
          transition={120}
          recyclingKey={src}
        />
      ) : (
        <Text style={{ color: `hsl(${hue}, 55%, 32%)`, fontWeight: "800", fontSize: inner * 0.4 }}>
          {initials(profile)}
        </Text>
      )}
    </View>
  );

  const wrapped =
    ring === "unseen" ? (
      <View style={{ width: size, height: size, borderRadius: size / 2, borderWidth: border, borderColor: colors.brandYellow, alignItems: "center", justifyContent: "center" }}>
        {body}
      </View>
    ) : ring === "seen" ? (
      <View style={{ width: size, height: size, borderRadius: size / 2, borderWidth: border, borderColor: colors.borderStrong, alignItems: "center", justifyContent: "center" }}>
        {body}
      </View>
    ) : (
      <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>{body}</View>
    );

  if (onPress) {
    return (
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={profile ? `${profile.first_name} avatar` : "avatar"}>
        {wrapped}
      </Pressable>
    );
  }
  return wrapped;
}

const makeStyles = () => StyleSheet.create({
  circle: { alignItems: "center", justifyContent: "center", overflow: "hidden" },
});