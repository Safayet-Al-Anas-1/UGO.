import React, { useEffect, useRef, useState } from "react";
import { View, Text, StyleSheet, TextInput, Pressable } from "react-native";
import { colors, radius, spacing, useThemedStyles } from "@/constants/theme";

interface Props {
  value: string;
  onChangeText: (value: string) => void;
  length?: number;
  autoFocus?: boolean;
  error?: boolean;
  editable?: boolean;
  onComplete?: (value: string) => void;
  accessibilityLabel?: string;
}

/**
 * Six separate digit boxes backed by one hidden input: typing advances the
 * boxes, backspace steps back, autofill/paste of a full code lands in all six.
 */
export function CodeInput({
  value,
  onChangeText,
  length = 6,
  autoFocus = false,
  error = false,
  editable = true,
  onComplete,
  accessibilityLabel,
}: Props) {
  const styles = useThemedStyles(makeStyles);
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [focused, setFocused] = useState(false);
  const completedRef = useRef<string>("");

  // When the parent clears the code (a failed attempt), allow the same digits
  // to auto-submit again without requiring a backspace first.
  useEffect(() => {
    if (value.length < length) completedRef.current = "";
  }, [value, length]);

  useEffect(() => {
    if (!autoFocus) return;
    const timer = setTimeout(() => inputRef.current?.focus(), 250);
    return () => clearTimeout(timer);
  }, [autoFocus]);

  function handleChange(raw: string) {
    const digits = raw.replace(/\D/g, "").slice(0, length);
    onChangeText(digits);
    if (digits.length === length && digits !== completedRef.current) {
      completedRef.current = digits;
      onComplete?.(digits);
    }
    if (digits.length < length) completedRef.current = "";
  }

  const activeIndex = Math.min(value.length, length - 1);

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        {Array.from({ length }).map((_, index) => {
          const digit = value[index] ?? "";
          const active = focused && index === activeIndex && value.length < length;
          return (
            <View
              key={index}
              style={[styles.box, active && styles.boxActive, error && styles.boxError, !editable && styles.boxLocked]}
            >
              <Text style={[styles.digit, error && styles.digitError]}>{digit}</Text>
            </View>
          );
        })}
      </View>
      <TextInput
        ref={inputRef}
        value={value}
        onChangeText={handleChange}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        editable={editable}
        keyboardType="number-pad"
        inputMode="numeric"
        textContentType="oneTimeCode"
        autoComplete="one-time-code"
        autoCorrect={false}
        caretHidden
        maxLength={length}
        accessibilityLabel={accessibilityLabel}
        style={styles.hiddenInput}
      />
      {!editable ? <Pressable style={StyleSheet.absoluteFill} onPress={() => inputRef.current?.focus()} /> : null}
    </View>
  );
}

const makeStyles = () => StyleSheet.create({
  wrap: { position: "relative" },
  row: { flexDirection: "row", justifyContent: "space-between", gap: spacing.sm },
  box: {
    flex: 1,
    height: 62,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  boxActive: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  boxError: { borderColor: colors.danger, backgroundColor: colors.dangerSoft },
  boxLocked: { backgroundColor: colors.surfaceAlt },
  digit: { fontSize: 26, fontWeight: "800", color: colors.text },
  digitError: { color: colors.danger },
  hiddenInput: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    opacity: 0,
    color: "transparent",
  },
});
