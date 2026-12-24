/**
 * RemoteImage — Renders an image from a backend URL with neutral fallback.
 * Use for product images, vendor avatars, user avatars.
 */
import React, { useEffect, useState } from "react";
import { StyleSheet, Text, View, ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { PhotoSize } from "../../utils/smallPhoto";
import { SmallImage } from "./SmallImage";

interface RemoteImageProps {
  uri?: string | null;
  style?: ViewStyle;
  fallbackIcon?: React.ComponentProps<typeof Ionicons>["name"];
  fallbackColor?: string;
  fallbackBg?: string;
  borderRadius?: number;
  /** "full" for a photo as wide as the screen. */
  size?: PhotoSize;
  /** A store or person without a photo shows their initials instead of an empty picture. */
  fallbackName?: string;
}

export function RemoteImage({
  uri,
  style,
  fallbackIcon = "image-outline",
  fallbackColor = "#5F6B66",
  fallbackBg = "#F0E6D4",
  borderRadius = 12,
  size,
  fallbackName,
}: RemoteImageProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [uri]);

  const initials = fallbackName?.trim().split(/\s+/).slice(0, 2).map((word) => Array.from(word)[0]).join("").toUpperCase();

  if ((!uri || failed) && initials) {
    return (
      <View style={[styles.fallback, { borderRadius }, style, styles.named]}>
        <Text style={styles.initials} accessibilityElementsHidden importantForAccessibility="no">{initials}</Text>
      </View>
    );
  }

  if (!uri || failed) {
    return (
      <View style={[styles.fallback, { backgroundColor: fallbackBg, borderRadius }, style]}>
        <Ionicons name={fallbackIcon} size={24} color={fallbackColor} />
      </View>
    );
  }

  return (
    <SmallImage
      uri={uri}
      size={size}
      style={[{ borderRadius, width: "100%", height: "100%" }, style] as any}
      resizeMode="cover"
      onError={() => setFailed(true)}
    />
  );
}

const styles = StyleSheet.create({
  fallback: {
    alignItems: "center",
    justifyContent: "center",
  },
  named: { backgroundColor: "#DDF1EA" },
  initials: { color: "#076B51", fontFamily: "Manrope-Bold", fontSize: 26 },
});
