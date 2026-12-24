import React from "react";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";

/** A small red number for things that wait. Nothing at zero. */
export function SmallCount({ count, style }: { count: number; style?: StyleProp<ViewStyle> }) {
  if (count <= 0) return null;
  return (
    <View style={[styles.pill, style]}>
      <Text style={styles.text}>{count > 99 ? "99+" : count}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 6, backgroundColor: "#FDECEC", alignItems: "center", justifyContent: "center" },
  text: { color: "#B42318", fontFamily: "Manrope-Bold", fontSize: 11 },
});
