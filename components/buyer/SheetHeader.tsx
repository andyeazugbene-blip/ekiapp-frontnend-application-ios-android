import { useIsFocused } from "expo-router";
import { StatusBar } from "expo-status-bar";
import React from "react";
import { StyleSheet, Text, View } from "react-native";

export const GREEN = "#076B51";
export const MINT = "#E7F4EE";
export const LINE = "#E2E9E5";

/** Figma's buyer header: the title on green, with the white page rounded over it. The screen behind it is green too. */
export function SheetHeader({ title, left, right, children }: { title: string; left?: React.ReactNode; right?: React.ReactNode; children?: React.ReactNode }) {
  // The clock and battery sit on green here, and on light pages everywhere else.
  const focused = useIsFocused();
  return (
    <View style={styles.header}>
      {focused ? <StatusBar style="light" /> : null}
      <View style={styles.row}>
        {left}
        <Text style={styles.title} accessibilityRole="header" numberOfLines={1}>{title}</Text>
        {right}
      </View>
      {children}
      <View style={styles.lip} />
    </View>
  );
}

const styles = StyleSheet.create({
  header: { backgroundColor: GREEN, paddingTop: 14 },
  row: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 20 },
  title: { flex: 1, color: "#FFFFFF", fontFamily: "Manrope-Bold", fontSize: 26, lineHeight: 34 },
  lip: { height: 24, marginTop: 18, borderTopLeftRadius: 24, borderTopRightRadius: 24, backgroundColor: "#FFFFFF" },
});
