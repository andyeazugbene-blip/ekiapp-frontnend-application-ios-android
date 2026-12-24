import { Ionicons } from "@expo/vector-icons";
import { useRouter, type Href } from "expo-router";
import React from "react";
import { StyleSheet, TouchableOpacity, type StyleProp, type ViewStyle } from "react-native";

import { goBackOrReplace } from "../../utils/navigation";

interface BackButtonProps {
  /** Where to go when the screen was opened directly, so there is nothing to go back to. */
  fallback?: Href;
  /** For screens where back means something else, such as the previous step. */
  onPress?: () => void;
  /** Position and margins only: the button looks the same on every screen. */
  style?: StyleProp<ViewStyle>;
}

/** The app's one back button. */
export function BackButton({ fallback = "/", onPress, style }: BackButtonProps) {
  const router = useRouter();
  return (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" activeOpacity={0.8} hitSlop={8} onPress={onPress ?? (() => goBackOrReplace(router, fallback))} style={[styles.button, style]}>
      <Ionicons name="arrow-back" size={20} color="#076B51" />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: { width: 44, height: 44, borderRadius: 22, flexShrink: 0, alignItems: "center", justifyContent: "center", backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E4EDE8" },
});
