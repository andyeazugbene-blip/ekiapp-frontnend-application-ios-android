import { Ionicons } from "@expo/vector-icons";
import { useIsFocused, type Href } from "expo-router";
import { StatusBar } from "expo-status-bar";
import React from "react";
import { StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { BackButton } from "./BackButton";

export const GREEN = "#076B51";
export const MINT = "#E7F4EE";
export const LINE = "#E2E9E5";
/** The page behind white cards. */
export const CANVAS = "#F7F8F7";

interface PageHeaderProps {
  title: string;
  subtitle?: React.ReactNode;
  /** Where back goes when the screen was opened directly. Leave out both this and `onBack` on a screen of the bottom bar. */
  back?: Href;
  /** For screens where back means something else, such as the previous step. */
  onBack?: () => void;
  left?: React.ReactNode;
  right?: React.ReactNode;
  /** The colour of the page under the header. */
  page?: string;
  /** False when the screen itself already keeps clear of the clock and battery. */
  safe?: boolean;
  children?: React.ReactNode;
}

/** The app's one header. Figma: the title on green, with the page rounded over it. */
export function PageHeader({ title, subtitle, back, onBack, left, right, page = CANVAS, safe = true, children }: PageHeaderProps) {
  // The clock and battery sit on green here, and on light pages everywhere else.
  const focused = useIsFocused();
  // The smallest phones get a smaller title, so a long one still shows in full.
  const narrow = useWindowDimensions().width < 360;
  const body = (
    <View style={styles.header}>
      {focused ? <StatusBar style="light" /> : null}
      <View style={styles.row}>
        {left}
        {onBack ? <BackButton onPress={onBack} /> : back ? <BackButton fallback={back} /> : null}
        <View style={styles.titles}>
          <Text style={[styles.title, narrow && styles.titleNarrow]} accessibilityRole="header" numberOfLines={narrow ? 3 : 2}>{title}</Text>
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        </View>
        {right}
      </View>
      {children}
      <View style={[styles.lip, { backgroundColor: page }]} />
    </View>
  );
  return safe ? <SafeAreaView edges={["top"]} style={styles.safe}>{body}</SafeAreaView> : body;
}

/** A small action in the header, such as the currency or "Mark all read". */
export function HeaderPill({ text, label, onPress }: { text: string; label?: string; onPress?: () => void }) {
  if (!onPress) return <View style={styles.pill}><Text style={styles.pillText}>{text}</Text></View>;
  return (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={label} activeOpacity={0.8} hitSlop={4} onPress={onPress} style={styles.pill}>
      <Text style={styles.pillText}>{text}</Text>
    </TouchableOpacity>
  );
}

/** An icon action in the header, the same size as the back button. */
export function HeaderIcon({ icon, label, onPress }: { icon: React.ComponentProps<typeof Ionicons>["name"]; label: string; onPress: () => void }) {
  return (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={label} activeOpacity={0.8} onPress={onPress} style={styles.icon}>
      <Ionicons name={icon} size={20} color="#FFFFFF" />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  safe: { backgroundColor: GREEN },
  header: { backgroundColor: GREEN, paddingTop: 14 },
  row: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 20 },
  titles: { flex: 1, gap: 2 },
  title: { color: "#FFFFFF", fontFamily: "Manrope-Bold", fontSize: 24, lineHeight: 30 },
  titleNarrow: { fontSize: 20, lineHeight: 26 },
  subtitle: { color: "#D7EBE2", fontFamily: "Outfit-Regular", fontSize: 14, lineHeight: 19 },
  lip: { height: 24, marginTop: 18, borderTopLeftRadius: 24, borderTopRightRadius: 24 },
  pill: { minHeight: 40, minWidth: 58, alignItems: "center", justifyContent: "center", paddingHorizontal: 14, borderRadius: 20, backgroundColor: "rgba(255,255,255,0.16)" },
  pillText: { color: "#FFFFFF", fontFamily: "Manrope-Bold", fontSize: 13 },
  icon: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.16)" },
});
