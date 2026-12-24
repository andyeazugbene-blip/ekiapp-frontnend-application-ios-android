import React, { type ReactNode } from "react";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

export function KitchenButton({ title, onPress, busy, line, disabled }: { title: string; onPress: () => void; busy?: boolean; line?: boolean; disabled?: boolean }) {
  const off = busy || disabled;
  return (
    <TouchableOpacity accessibilityRole="button" accessibilityState={{ disabled: off, busy }} activeOpacity={0.85} disabled={off} onPress={onPress} style={[styles.button, line && styles.line, off && styles.off]}>
      {busy ? <ActivityIndicator color={line ? "#076B51" : "#FFFFFF"} /> : <Text style={[styles.buttonText, line && styles.lineText]}>{title}</Text>}
    </TouchableOpacity>
  );
}

/** A question with its own yes and no, on the screen instead of in a pop-up. */
export function AskFirst({ question, body, yes, no = "Not now", busy, onYes, onNo }: { question: string; body?: string; yes: string; no?: string; busy?: boolean; onYes: () => void; onNo: () => void }) {
  return (
    <View style={styles.ask} accessibilityLiveRegion="polite">
      <Text style={styles.askTitle}>{question}</Text>
      {body ? <Text style={styles.text}>{body}</Text> : null}
      <KitchenButton title={yes} onPress={onYes} busy={busy} />
      <KitchenButton title={no} onPress={onNo} line disabled={busy} />
    </View>
  );
}

export type PillTone = "good" | "wait" | "plain" | "bad";
const PILLS: Record<PillTone, { bg: string; color: string }> = {
  good: { bg: "#E7F4EE", color: "#076B51" },
  wait: { bg: "#FFF6E0", color: "#8A5A00" },
  plain: { bg: "#EFF0F1", color: "#5F6B66" },
  bad: { bg: "#FEE9E9", color: "#B42318" },
};
export function Pill({ text, tone }: { text: string; tone: PillTone }) {
  return <View style={[styles.pill, { backgroundColor: PILLS[tone].bg }]}><Text style={[styles.pillText, { color: PILLS[tone].color }]}>{text}</Text></View>;
}

/** One line in a list. Tappable when `onPress` is given. */
export function Row({ icon, title, lines, pill, right, onPress, children }: { icon?: IconName; title: string; lines?: (string | null | undefined)[]; pill?: { text: string; tone: PillTone }; right?: string; onPress?: () => void; children?: ReactNode }) {
  const shown = (lines ?? []).filter((line): line is string => Boolean(line));
  const body = (
    <>
      {icon ? <View style={styles.icon}><Ionicons name={icon} size={20} color="#076B51" /></View> : null}
      <View style={styles.flex}>
        <Text style={styles.title}>{title}</Text>
        {shown.map((line, index) => <Text key={index} style={styles.text}>{line}</Text>)}
        {pill ? <Pill {...pill} /> : null}
        {children}
      </View>
      {right ? <Text style={styles.right}>{right}</Text> : null}
      {onPress ? <Ionicons name="chevron-forward" size={18} color="#5F6B66" /> : null}
    </>
  );
  if (!onPress) return <View style={styles.row}>{body}</View>;
  return <TouchableOpacity accessibilityRole="button" accessibilityLabel={[title, ...shown, pill?.text, right].filter(Boolean).join(". ")} activeOpacity={0.85} onPress={onPress} style={styles.row}>{body}</TouchableOpacity>;
}

export function Stepper({ label, value, min = 0, max = 999, onChange }: { label: string; value: number; min?: number; max?: number; onChange: (value: number) => void }) {
  const step = (change: number, name: string, icon: IconName) => {
    const next = value + change;
    const off = next < min || next > max;
    return (
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${label}: ${name}`} disabled={off} onPress={() => onChange(next)} style={[styles.step, off && styles.off]}>
        <Ionicons name={icon} size={20} color="#076B51" />
      </TouchableOpacity>
    );
  };
  return (
    <View style={styles.stepper}>
      <Text style={[styles.title, styles.flex]}>{label}</Text>
      {step(-1, "one less", "remove")}
      <Text style={styles.count} accessibilityLabel={`${value}`}>{value}</Text>
      {step(1, "one more", "add")}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  button: { minHeight: 52, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 14, backgroundColor: "#076B51", alignItems: "center", justifyContent: "center" },
  buttonText: { color: "#FFFFFF", fontFamily: "Manrope-Bold", fontSize: 16, textAlign: "center" },
  line: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#076B51" },
  lineText: { color: "#076B51" },
  off: { opacity: 0.45 },
  ask: { gap: 10, padding: 16, borderRadius: 16, borderWidth: 1, borderColor: "#E0C877", backgroundColor: "#FFF6E0" },
  askTitle: { color: "#1F2A26", fontFamily: "Manrope-Bold", fontSize: 16 },
  pill: { alignSelf: "flex-start", borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4, marginTop: 6 },
  pillText: { fontFamily: "Outfit-Medium", fontSize: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 60, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: "#E2E9E5", backgroundColor: "#FFFFFF" },
  icon: { width: 40, height: 40, borderRadius: 20, backgroundColor: "#E7F4EE", alignItems: "center", justifyContent: "center" },
  title: { color: "#1F2A26", fontFamily: "Manrope-SemiBold", fontSize: 15 },
  text: { color: "#5F6B66", fontFamily: "Outfit-Regular", fontSize: 13, lineHeight: 19, marginTop: 2 },
  right: { color: "#1F2A26", fontFamily: "Manrope-Bold", fontSize: 15 },
  stepper: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48 },
  step: { width: 44, height: 44, borderRadius: 12, borderWidth: 1, borderColor: "#E2E9E5", alignItems: "center", justifyContent: "center", backgroundColor: "#FFFFFF" },
  count: { minWidth: 28, textAlign: "center", color: "#1F2A26", fontFamily: "Manrope-Bold", fontSize: 16 },
});
