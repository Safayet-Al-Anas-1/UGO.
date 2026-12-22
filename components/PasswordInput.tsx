import React, { useState } from "react";
import { Pressable, StyleSheet, TextInputProps, View } from "react-native";
import { Icon } from "@/components/Icon";
import { Input } from "@/components/Input";
import { colors, useThemedStyles } from "@/constants/theme";
import { useT } from "@/i18n";

/**
 * A password field with the show/hide eye on its right edge. The eye is a 44 px
 * tap target even though the icon is 20 px.
 */
export function PasswordInput({ style, ...props }: TextInputProps) {
  const styles = useThemedStyles(makeStyles);
  const t = useT();
  const [visible, setVisible] = useState(false);
  return (
    <View style={styles.wrap}>
      <Input
        {...props}
        secureTextEntry={!visible}
        autoCapitalize="none"
        autoCorrect={false}
        style={[styles.input, style]}
      />
      <Pressable
        onPress={() => setVisible((v) => !v)}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={visible ? t("auth.hidePassword") : t("auth.showPassword")}
        style={styles.eye}
      >
        <Icon
          name={visible ? "eye-off-outline" : "eye-outline"}
          size={21}
          color={colors.textMuted}
        />
      </Pressable>
    </View>
  );
}

const makeStyles = () =>
  StyleSheet.create({
    wrap: { justifyContent: "center" },
    input: { paddingRight: 52 },
    eye: {
      position: "absolute",
      right: 4,
      width: 44,
      height: 44,
      alignItems: "center",
      justifyContent: "center",
    },
  });
