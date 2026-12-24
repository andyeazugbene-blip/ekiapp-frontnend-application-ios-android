import React from "react";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import type { ClassifiedFailure } from "../../utils/disputeHelpers";

export function LoadingState({ label = "Loading..." }: { label?: string }) {
  return (
    <View style={styles.block} accessibilityRole="progressbar" accessibilityLabel={label}>
      <ActivityIndicator color="#076B51" />
      <Text style={styles.body}>{label}</Text>
    </View>
  );
}

const ICON: Record<ClassifiedFailure["kind"], React.ComponentProps<typeof Ionicons>["name"]> = {
  offline: "cloud-offline-outline",
  not_found: "search-outline",
  forbidden: "lock-closed-outline",
  auth: "log-in-outline",
  conflict: "alert-circle-outline",
  kitchen: "restaurant-outline",
  server: "construct-outline",
  other: "alert-circle-outline",
};

const TITLE: Record<ClassifiedFailure["kind"], string> = {
  offline: "You're offline",
  not_found: "We can't find this page",
  forbidden: "You can't open this",
  auth: "For your security, please log in again",
  conflict: "This can't be done right now",
  kitchen: "Set up your kitchen first",
  server: "Something went wrong on our side",
  other: "Something went wrong",
};

/** Full-section failure view with retry. Not-found and forbidden are final, so retry is hidden for them. */
export function FailureState({
  failure,
  onRetry,
  actionLabel,
  onAction,
}: {
  failure: ClassifiedFailure;
  onRetry?: () => void;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const retryable = !["not_found", "forbidden", "auth", "kitchen"].includes(failure.kind);
  const router = useRouter();
  const own = failure.kind === "auth" ? { label: "Log in", to: "/(auth)/login" } : failure.kind === "kitchen" ? { label: "Set up your kitchen", to: "/(vendor-onboarding)/kitchen" } : null;
  return (
    <View style={styles.block}>
      <View style={styles.iconWrap}>
        <Ionicons name={ICON[failure.kind]} size={30} color="#076B51" />
      </View>
      <Text style={styles.title}>
        {TITLE[failure.kind]}
      </Text>
      <Text style={styles.body}>{failure.message}</Text>
      {own ? (
        <TouchableOpacity onPress={() => router.push(own.to as never)} activeOpacity={0.85} style={styles.button} accessibilityRole="button">
          <Text style={styles.buttonText}>{own.label}</Text>
        </TouchableOpacity>
      ) : null}
      {retryable && onRetry ? (
        <TouchableOpacity onPress={onRetry} activeOpacity={0.85} style={styles.button} accessibilityRole="button" accessibilityLabel="Try again">
          <Text style={styles.buttonText}>Try again</Text>
        </TouchableOpacity>
      ) : null}
      {failure.kind === "server" ? (
        <TouchableOpacity onPress={() => router.push("/support" as never)} activeOpacity={0.85} style={styles.linkButton} accessibilityRole="button">
          <Text style={styles.linkText}>Contact support</Text>
        </TouchableOpacity>
      ) : null}
      {actionLabel && onAction ? (
        <TouchableOpacity onPress={onAction} activeOpacity={0.85} style={styles.linkButton} accessibilityRole="button">
          <Text style={styles.linkText}>{actionLabel}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { paddingVertical: 60, paddingHorizontal: 28, alignItems: "center", gap: 10 },
  iconWrap: { width: 64, height: 64, borderRadius: 20, backgroundColor: "#E7F4EE", alignItems: "center", justifyContent: "center" },
  title: { fontSize: 16, fontFamily: "Manrope-Bold", color: "#1F2A26", marginTop: 8, textAlign: "center" },
  body: { fontSize: 13, lineHeight: 19, fontFamily: "Outfit-Regular", color: "#5F6B66", textAlign: "center" },
  button: { marginTop: 12, height: 44, borderRadius: 12, backgroundColor: "#076B51", paddingHorizontal: 24, alignItems: "center", justifyContent: "center" },
  buttonText: { fontSize: 14, fontFamily: "Manrope-SemiBold", color: "#FFFFFF" },
  linkButton: { marginTop: 6, paddingVertical: 8 },
  linkText: { fontSize: 14, fontFamily: "Manrope-SemiBold", color: "#076B51" },
});
