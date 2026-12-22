/**
 * Animated ULAB GO! splash — native Android/iOS.
 *
 * The login banner's blue gradient with the full "ULAB GO!" lockup centred as
 * ONE group. Both words are laid out in the same row from the first frame, so
 * the lockup reserves its final space immediately and never shifts; "GO!" only
 * slides inside its own slot.
 *
 * Layout matches the web loader (config/splashHtml.ts): full-screen overlay,
 * safe-area aware, centred horizontally and vertically, font size derived from
 * the viewport width (≈12.5% of it), which leaves generous side margins on a
 * 360 px phone.
 *
 * Timeline (SPLASH.timing in config/branding.ts):
 *   0.0–0.6s  ULAB fades in, scales 0.9 → 1 in place
 *   0.6–1.3s  GO! slides out from behind ULAB, "!" bounces
 *   1.3–2.0s  the complete lockup holds, then fades out
 *
 * Uses React Native's built-in Animated API (native driver). Boot runs behind
 * the overlay, so the splash never delays the app: the fade-out starts as soon
 * as the entrance is done and boot has finished. The web build does not mount
 * this component — app/+html.tsx runs the CSS equivalent.
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SPLASH, SPLASH_GRADIENT, SPLASH_WORD } from "@/config/branding";

interface Props {
  /** Application boot finished. The logo holds until this is true. */
  ready: boolean;
  /** Overlay fully faded — the gate can unmount it. */
  onFinish: () => void;
  /** First layout pass: the native splash screen can be hidden now. */
  onReady?: () => void;
}

export function AnimatedSplash({ ready, onFinish, onReady }: Props) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // Same clamp as the web loader: the whole lockup spans ~57% of the width at
  // 360 px, leaving >20% on each side.
  const fontSize = Math.round(Math.min(Math.max(width * 0.125, 26), 64));
  const lineHeight = Math.round(fontSize * 1.1);
  const gap = Math.round(fontSize * SPLASH.gapRatio);

  // One Animated.Value per mount. Held in state (not a ref) so render never
  // reads a ref, which the React Compiler lint rules reject.
  const [overlay] = useState(() => new Animated.Value(1));
  const [ulabOpacity] = useState(() => new Animated.Value(0));
  const [ulabScale] = useState(() => new Animated.Value(0.9));
  const [goOpacity] = useState(() => new Animated.Value(0));
  const [goShift] = useState(() => new Animated.Value(0));
  const [bang] = useState(() => new Animated.Value(0));

  const [ulabWidth, setUlabWidth] = useState(0);
  const [reducedMotion, setReducedMotion] = useState<boolean | null>(null);
  const [phase, setPhase] = useState<"animating" | "waiting" | "leaving">("animating");

  const started = useRef(false);
  const leaving = useRef(false);

  const bangOffset = bang.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -Math.round(fontSize * 0.16)],
  });

  const leave = useCallback(
    (duration: number) => {
      if (leaving.current) return;
      leaving.current = true;
      setPhase("leaving");
      Animated.timing(overlay, {
        toValue: 0,
        duration,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) onFinish();
      });
    },
    [onFinish, overlay, setPhase],
  );

  const start = useCallback(() => {
    if (started.current) return;
    started.current = true;

    if (reducedMotion) {
      // Respect the OS preference: the final layout, no movement, short hold.
      ulabOpacity.setValue(1);
      ulabScale.setValue(1);
      goOpacity.setValue(1);
      goShift.setValue(0);
      bang.setValue(0);
      setTimeout(() => leave(SPLASH.reducedMotion.fadeOut), SPLASH.reducedMotion.hold);
      return;
    }

    // GO! starts hidden behind ULAB and slides out to its place in the lockup.
    goShift.setValue(-(ulabWidth || fontSize * 2.6));
    Animated.sequence([
      Animated.parallel([
        Animated.timing(ulabOpacity, {
          toValue: 1,
          duration: SPLASH.timing.ulabFadeIn,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(ulabScale, {
          toValue: 1,
          duration: SPLASH.timing.ulabFadeIn,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
      Animated.parallel([
        Animated.timing(goShift, {
          toValue: 0,
          duration: SPLASH.timing.slideOut,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(goOpacity, {
          toValue: 1,
          duration: Math.round(SPLASH.timing.slideOut * 0.5),
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.sequence([
          Animated.delay(Math.round(SPLASH.timing.slideOut * 0.42)),
          Animated.timing(bang, {
            toValue: 1,
            duration: 150,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(bang, {
            toValue: 0,
            duration: 220,
            easing: Easing.out(Easing.bounce),
            useNativeDriver: true,
          }),
        ]),
      ]),
    ]).start(({ finished }) => {
      if (finished) setPhase("waiting");
    });
  }, [
    bang,
    fontSize,
    goOpacity,
    goShift,
    leave,
    reducedMotion,
    setPhase,
    ulabOpacity,
    ulabScale,
    ulabWidth,
  ]);

  // Read the OS reduced-motion setting once, and follow later changes.
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (alive) setReducedMotion(enabled);
      })
      .catch(() => {
        if (alive) setReducedMotion(false);
      });
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", (enabled: boolean) => {
      setReducedMotion(enabled);
    });
    return () => {
      alive = false;
      subscription.remove();
    };
  }, []);

  // Start once ULAB has been measured and the motion preference is known.
  useEffect(() => {
    if (!ulabWidth || reducedMotion === null) return;
    start();
  }, [reducedMotion, start, ulabWidth]);

  // Never measure forever: a font that fails to lay out must not trap the splash.
  useEffect(() => {
    const timer = setTimeout(() => {
      if (started.current) return;
      setUlabWidth((value) => value || Math.round(fontSize * 2.6));
    }, 400);
    return () => clearTimeout(timer);
  }, [fontSize]);

  // Entrance finished and the app is ready: fade into the first screen. When
  // boot is quicker than the animation the extra hold is skipped entirely.
  useEffect(() => {
    if (phase !== "waiting" || !ready) return;
    leave(SPLASH.timing.fadeOut);
  }, [leave, phase, ready]);

  const word = { fontSize, lineHeight, includeFontPadding: false } as const;

  return (
    <Animated.View
      style={[
        styles.overlay,
        {
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
          paddingLeft: insets.left,
          paddingRight: insets.right,
          opacity: overlay,
        },
      ]}
      onLayout={onReady}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <LinearGradient
        colors={[...SPLASH_GRADIENT]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.gradient}
      />

      {/* The lockup: one row, centred as a group. Both words are in the flow from
          the start, so the group's final width is reserved before GO! moves. */}
      <View style={styles.lockup}>
        <Animated.Text
          onLayout={(event) => {
            const next = Math.round(event.nativeEvent.layout.width);
            if (next && next !== ulabWidth) setUlabWidth(next);
          }}
          style={[
            styles.word,
            word,
            {
              color: SPLASH_WORD.ulab,
              opacity: ulabOpacity,
              transform: [{ scale: ulabScale }],
            },
          ]}
        >
          ULAB
        </Animated.Text>

        <Animated.View
          style={[
            styles.goSlot,
            {
              marginLeft: gap,
              opacity: goOpacity,
              transform: [{ translateX: goShift }],
            },
          ]}
        >
          <Text style={[styles.word, word, { color: SPLASH_WORD.go }]}>GO</Text>
          <Animated.Text
            style={[
              styles.word,
              word,
              { color: SPLASH_WORD.go, transform: [{ translateY: bangOffset }] },
            ]}
          >
            !
          </Animated.Text>
        </Animated.View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 1000,
    elevation: 1000,
    overflow: "hidden",
  },
  gradient: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  lockup: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "center",
  },
  goSlot: {
    flexDirection: "row",
    alignItems: "baseline",
  },
  word: {
    fontWeight: SPLASH.fontWeight,
    letterSpacing: SPLASH.letterSpacing,
  },
});
