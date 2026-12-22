import React, { useEffect, useId } from "react";
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { Icon } from "@/components/Icon";
import { useIsFocused } from "expo-router";
import { colors, useThemedStyles } from "@/constants/theme";
import { useVideoStore } from "@/stores/videoStore";
import { MomentVideo } from "./MomentVideo";

/**
 * A video thumbnail that never renders a video file through <Image>.
 * The player is only mounted after the user taps, so a feed of video posts does
 * not start several decoders at once. Only one video in the whole app plays at
 * a time, and it pauses when its card leaves the viewport or the screen blurs.
 */
export function VideoThumb({
  uri,
  style,
  iconSize = 40,
  visible = true,
}: {
  uri: string;
  style?: StyleProp<ViewStyle>;
  iconSize?: number;
  /** False when the card is scrolled out of view in a feed. */
  visible?: boolean;
}) {
  const styles = useThemedStyles(makeStyles);
  const playerId = useId();
  const activeId = useVideoStore((s) => s.activeId);
  const setActive = useVideoStore((s) => s.setActive);
  const focused = useIsFocused();
  const isActive = activeId === playerId;

  // Leaving the tree (recycled row) must not leave a "playing" id behind.
  useEffect(
    () => () => {
      if (useVideoStore.getState().activeId === playerId) useVideoStore.getState().setActive(null);
    },
    [playerId],
  );

  if (isActive) {
    return (
      <View style={[styles.tile, style]}>
        <MomentVideo uri={uri} paused={!visible || !focused} />
        <Pressable
          style={styles.pauseBtn}
          onPress={() => setActive(null)}
          accessibilityRole="button"
          accessibilityLabel="Pause video"
        >
          <Icon name="pause" size={16} color={colors.white} />
        </Pressable>
      </View>
    );
  }

  return (
    <Pressable
      style={[styles.tile, style]}
      onPress={() => setActive(playerId)}
      accessibilityRole="button"
      accessibilityLabel="Play video"
    >
      <Icon name="play-circle" size={iconSize} color={colors.white} />
    </Pressable>
  );
}

const makeStyles = () => StyleSheet.create({
  tile: { alignItems: "center", justifyContent: "center", backgroundColor: colors.navy, overflow: "hidden" },
  pauseBtn: {
    position: "absolute", left: 8, bottom: 8, width: 28, height: 28, borderRadius: 14,
    backgroundColor: "rgba(0,0,0,0.5)", alignItems: "center", justifyContent: "center",
  },
});
