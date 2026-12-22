import React, { useEffect } from "react";
import { StyleSheet, View, Pressable, type StyleProp, type ViewStyle } from "react-native";
import { Icon } from "@/components/Icon";
import { useVideoPlayer, VideoView } from "expo-video";
import { colors, useThemedStyles } from "@/constants/theme";
import { useVideoStore } from "@/stores/videoStore";

interface Props {
  uri: string;
  paused?: boolean;
  /** Hide the speaker toggle on surfaces that bring their own controls. */
  soundToggle?: boolean;
  /** Where the speaker sits; defaults to the bottom-right corner. */
  soundStyle?: StyleProp<ViewStyle>;
}

/**
 * Single playback primitive for story/post videos. Sound is on by default and
 * the speaker button follows the one shared mute choice; photos never go
 * through this component.
 */
export function MomentVideo({ uri, paused = false, soundToggle = true, soundStyle }: Props) {
  const styles = useThemedStyles(makeStyles);
  const muted = useVideoStore((s) => s.muted);
  const toggleMuted = useVideoStore((s) => s.toggleMuted);

  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    // Play with sound: muted stays false unless the viewer silenced videos.
    p.volume = 1;
    p.muted = useVideoStore.getState().muted;
    p.play();
  });

  // expo-video exposes the player as an imperative object whose properties are
  // meant to be assigned; the React compiler's immutability rule misreads that.
  /* eslint-disable react-hooks/immutability */
  useEffect(() => {
    player.muted = muted;
    player.volume = 1;
  }, [player, muted]);
  /* eslint-enable react-hooks/immutability */

  useEffect(() => {
    if (paused) player.pause();
    else player.play();
  }, [paused, player]);

  return (
    <View style={StyleSheet.absoluteFill}>
      {/* Taps belong to the surrounding surface (viewer gestures, feed tiles). */}
      <VideoView
        player={player}
        style={StyleSheet.absoluteFill}
        contentFit="contain"
        nativeControls={false}
        pointerEvents="none"
      />
      {soundToggle ? (
        <Pressable
          onPress={toggleMuted}
          style={[styles.soundBtn, soundStyle]}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={muted ? "Unmute video" : "Mute video"}
          accessibilityState={{ selected: muted }}
        >
          <Icon name={muted ? "volume-mute" : "volume-high"} size={16} color={colors.white} />
        </Pressable>
      ) : null}
    </View>
  );
}

const makeStyles = () => StyleSheet.create({
  soundBtn: {
    position: "absolute", right: 10, bottom: 10, width: 32, height: 32, borderRadius: 16,
    backgroundColor: "rgba(0,0,0,0.45)", alignItems: "center", justifyContent: "center",
  },
});
