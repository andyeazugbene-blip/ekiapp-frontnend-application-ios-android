import React, { type ReactNode } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View, type KeyboardTypeOptions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { TAB_BAR_RESERVED_SPACE } from "../layout/tabBarConstants";
import { ScreenHeader } from "../shared/ScreenHeader";

type IconName = React.ComponentProps<typeof Ionicons>["name"];

/** Header, scrolling body and one main button that is always in reach. */
export function SetupScreen({
  title,
  subtitle,
  onBack,
  children,
  action,
  onAction,
  busy,
  actionDisabled,
  error,
  tab,
}: {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  children: ReactNode;
  action?: string;
  onAction?: () => void;
  busy?: boolean;
  actionDisabled?: boolean;
  error?: string | null;
  /** This screen sits above the bottom bar. */
  tab?: boolean;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.screen}>
      <StatusBar style="light" />
      <ScreenHeader title={title} subtitle={subtitle} onBack={onBack} />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView style={styles.flex} contentContainerStyle={[styles.body, tab && !action && { paddingBottom: TAB_BAR_RESERVED_SPACE + insets.bottom + 24 }]} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {children}
        </ScrollView>
        {action ? (
          <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 16) + (tab ? TAB_BAR_RESERVED_SPACE : 0) }]}>
            {error ? <ErrorText>{error}</ErrorText> : null}
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ disabled: Boolean(busy || actionDisabled), busy: Boolean(busy) }}
              activeOpacity={0.86}
              disabled={busy || actionDisabled}
              onPress={onAction}
              style={[styles.button, (busy || actionDisabled) && styles.buttonOff]}
            >
              {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.buttonText}>{action}</Text>}
            </TouchableOpacity>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </View>
  );
}

export function ErrorText({ children }: { children: ReactNode }) {
  return (
    <Text style={styles.error} accessibilityLiveRegion="polite" accessibilityRole="alert">
      {children}
    </Text>
  );
}

export function Heading({ children }: { children: ReactNode }) {
  return (
    <Text style={styles.heading} accessibilityRole="header">
      {children}
    </Text>
  );
}

export function Hint({ children }: { children: ReactNode }) {
  return <Text style={styles.hint}>{children}</Text>;
}

/** A large tappable option. `multiple` shows a tick box, otherwise a round choice. */
export function ChoiceCard({
  icon,
  title,
  body,
  note,
  selected,
  multiple,
  onPress,
}: {
  icon?: IconName;
  title: string;
  body?: string;
  note?: string | null;
  selected: boolean;
  multiple?: boolean;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity
      accessibilityRole={multiple ? "checkbox" : "radio"}
      aria-checked={selected}
      accessibilityLabel={[title, body, note].filter(Boolean).join(". ")}
      activeOpacity={0.85}
      onPress={onPress}
      style={[styles.choice, selected && styles.choiceOn]}
    >
      {icon ? (
        <View style={[styles.choiceIcon, selected && styles.choiceIconOn]}>
          <Ionicons name={icon} size={20} color={selected ? "#FFFFFF" : "#076B51"} />
        </View>
      ) : null}
      <View style={styles.flex}>
        <Text style={styles.choiceTitle}>{title}</Text>
        {body ? <Text style={styles.choiceBody}>{body}</Text> : null}
        {note ? <Text style={styles.choiceNote}>{note}</Text> : null}
      </View>
      <Ionicons
        name={multiple ? (selected ? "checkbox" : "square-outline") : selected ? "radio-button-on" : "radio-button-off"}
        size={22}
        color={selected ? "#076B51" : "#A7A7A7"}
      />
    </TouchableOpacity>
  );
}

export function Chips({ options, selected, onToggle, label }: { options: { value: string; label: string }[]; selected: string[]; onToggle: (value: string) => void; label: string }) {
  return (
    <View style={styles.chips} accessibilityLabel={label}>
      {options.map((option) => {
        const on = selected.includes(option.value);
        return (
          <TouchableOpacity
            key={option.value}
            accessibilityRole="checkbox"
            aria-checked={on}
            activeOpacity={0.85}
            onPress={() => onToggle(option.value)}
            style={[styles.chip, on && styles.chipOn]}
          >
            <Text style={[styles.chipText, on && styles.chipTextOn]}>{option.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

export function TextField({
  label,
  value,
  onChange,
  placeholder,
  hint,
  multiline,
  maxLength,
  autoCapitalize,
  keyboardType,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  hint?: string;
  multiline?: boolean;
  maxLength?: number;
  autoCapitalize?: "none" | "sentences" | "words" | "characters";
  keyboardType?: KeyboardTypeOptions;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        autoCapitalize={autoCapitalize}
        keyboardType={keyboardType}
        maxLength={maxLength}
        multiline={multiline}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor="#858585"
        style={[styles.input, multiline && styles.inputTall]}
        textAlignVertical={multiline ? "top" : "center"}
        value={value}
      />
      {hint ? <Hint>{hint}</Hint> : null}
    </View>
  );
}

export function FieldTitle({ children }: { children: ReactNode }) {
  return <Text style={styles.label}>{children}</Text>;
}

const TONES = {
  info: { bg: "#EAF6F2", color: "#076B51", icon: "information-circle-outline" },
  wait: { bg: "#FFF6D6", color: "#6B5200", icon: "time-outline" },
  bad: { bg: "#FEE9E9", color: "#9B2C2C", icon: "alert-circle-outline" },
  good: { bg: "#EAF6F2", color: "#076B51", icon: "checkmark-circle-outline" },
} as const;

export function Notice({ tone, title, children, action, onAction }: { tone: keyof typeof TONES; title?: string; children?: ReactNode; action?: string; onAction?: () => void }) {
  const look = TONES[tone];
  return (
    <View style={[styles.notice, { backgroundColor: look.bg }]}>
      <Ionicons name={look.icon} size={20} color={look.color} />
      <View style={styles.flex}>
        {title ? <Text style={[styles.noticeTitle, { color: look.color }]}>{title}</Text> : null}
        {children ? <Text style={styles.noticeBody}>{children}</Text> : null}
        {action && onAction ? (
          <TouchableOpacity onPress={onAction} accessibilityRole="button" style={styles.noticeAction}>
            <Text style={[styles.link, { color: look.color }]}>{action}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
}

export function LinkButton({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <TouchableOpacity onPress={onPress} accessibilityRole="button" style={styles.linkButton}>
      <Text style={styles.link}>{title}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#F9F9F9" },
  flex: { flex: 1 },
  body: { padding: 20, paddingBottom: 32, gap: 14, width: "100%", maxWidth: 640, alignSelf: "center" },
  footer: { paddingHorizontal: 20, paddingTop: 12, backgroundColor: "#FFFFFF", borderTopWidth: 1, borderTopColor: "#ECECEC", gap: 10 },
  button: { height: 52, borderRadius: 14, backgroundColor: "#076B51", alignItems: "center", justifyContent: "center", width: "100%", maxWidth: 600, alignSelf: "center" },
  buttonOff: { opacity: 0.45 },
  buttonText: { color: "#FFFFFF", fontFamily: "Manrope-Bold", fontSize: 16 },
  error: { color: "#9B2C2C", fontFamily: "Outfit-Medium", fontSize: 14, lineHeight: 20, textAlign: "center" },
  heading: { color: "#282828", fontFamily: "Manrope-Bold", fontSize: 18, lineHeight: 24 },
  hint: { color: "#687076", fontFamily: "Outfit-Regular", fontSize: 13, lineHeight: 19 },
  choice: { flexDirection: "row", alignItems: "center", gap: 14, padding: 16, borderRadius: 16, backgroundColor: "#FFFFFF", borderWidth: 1.5, borderColor: "#ECECEC" },
  choiceOn: { borderColor: "#076B51", backgroundColor: "#F3FAF7" },
  choiceIcon: { width: 42, height: 42, borderRadius: 21, backgroundColor: "#EAF6F2", alignItems: "center", justifyContent: "center" },
  choiceIconOn: { backgroundColor: "#076B51" },
  choiceTitle: { color: "#282828", fontFamily: "Manrope-Bold", fontSize: 15 },
  choiceBody: { color: "#687076", fontFamily: "Outfit-Regular", fontSize: 13, lineHeight: 18, marginTop: 2 },
  choiceNote: { color: "#6B5200", fontFamily: "Outfit-Medium", fontSize: 12, lineHeight: 17, marginTop: 6 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { minHeight: 40, maxWidth: "100%", justifyContent: "center", paddingHorizontal: 14, borderRadius: 20, backgroundColor: "#FFFFFF", borderWidth: 1.5, borderColor: "#DADADA" },
  chipOn: { backgroundColor: "#076B51", borderColor: "#076B51" },
  chipText: { color: "#282828", fontFamily: "Outfit-Medium", fontSize: 14 },
  chipTextOn: { color: "#FFFFFF" },
  field: { gap: 8 },
  label: { color: "#282828", fontFamily: "Manrope-SemiBold", fontSize: 14 },
  input: { minHeight: 50, borderRadius: 12, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#DADADA", color: "#282828", fontFamily: "Outfit-Regular", fontSize: 15, paddingHorizontal: 16 },
  inputTall: { minHeight: 96, paddingTop: 14, paddingBottom: 14 },
  notice: { flexDirection: "row", gap: 12, padding: 14, borderRadius: 14 },
  noticeTitle: { fontFamily: "Manrope-Bold", fontSize: 14, lineHeight: 20 },
  noticeBody: { color: "#3C4043", fontFamily: "Outfit-Regular", fontSize: 13, lineHeight: 19 },
  noticeAction: { paddingTop: 8, minHeight: 32, justifyContent: "center" },
  linkButton: { minHeight: 44, justifyContent: "center", alignItems: "center" },
  link: { color: "#076B51", fontFamily: "Manrope-SemiBold", fontSize: 14 },
});
