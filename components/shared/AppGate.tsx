import React, { useEffect, useState } from "react";
import { ActivityIndicator, AppState, Linking, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";

import { useReturnToApp } from "../../hooks/useReturnToApp";
import { useFeatureStore } from "../../stores/featureStore";
import { updateNeededFrom } from "../../utils/appVersion";

const CHECK_EVERY_MS = 5 * 60_000;

/**
 * Follows Admin's App control page: asks what is switched on when the app
 * opens, when someone comes back to it, and every five minutes while it is
 * open. Covers the app while it is closed or this build is too old; the
 * screens stay as they were underneath.
 */
export function AppGate({ children }: { children: React.ReactNode }) {
  const load = useFeatureStore((s) => s.load);
  const closed = useFeatureStore((s) => s.closed);
  const oldestBuild = useFeatureStore((s) => s.oldestBuild);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    void load();
    const timer = setInterval(() => {
      if (AppState.currentState === "active") void load();
    }, CHECK_EVERY_MS);
    return () => clearInterval(timer);
  }, [load]);
  useReturnToApp(() => void load());

  const store = updateNeededFrom(oldestBuild);
  const covered = closed || store !== null;

  const tryAgain = async () => {
    setChecking(true);
    await load();
    setChecking(false);
  };

  return (
    <View style={styles.fill}>
      <View style={styles.fill} accessibilityElementsHidden={covered} aria-hidden={covered} importantForAccessibility={covered ? "no-hide-descendants" : "auto"}>
        {children}
      </View>
      {covered ? (
        <View style={styles.cover} accessibilityViewIsModal>
          <SafeAreaView style={styles.page}>
            <View style={styles.icon}>
              <Ionicons name={closed ? "construct-outline" : "arrow-up-circle-outline"} size={34} color="#076B51" />
            </View>
            <Text style={styles.title} accessibilityRole="header">{closed ? "We'll be right back" : "Please update Eki"}</Text>
            <Text style={styles.body}>
              {closed
                ? "Eki is closed for a short while so we can improve it. Your orders and your money are safe."
                : "This version of Eki no longer works. Get the new one from the store. It's free, and your account stays as it is."}
            </Text>
            {!closed && store ? (
              <TouchableOpacity accessibilityRole="button" activeOpacity={0.86} style={styles.button} onPress={() => void Linking.openURL(store).catch(() => undefined)}>
                <Text style={styles.buttonText}>Update Eki</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity accessibilityRole="button" activeOpacity={0.86} style={styles.button} disabled={checking} onPress={() => void tryAgain()}>
                {checking ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.buttonText}>Try again</Text>}
              </TouchableOpacity>
            )}
          </SafeAreaView>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  cover: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, zIndex: 100, elevation: 100, backgroundColor: "#FFFFFF" },
  page: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 32, gap: 12 },
  icon: { width: 72, height: 72, borderRadius: 24, backgroundColor: "#E7F4EE", alignItems: "center", justifyContent: "center", marginBottom: 8 },
  title: { fontSize: 24, fontFamily: "Manrope-Bold", color: "#1F2A26", textAlign: "center" },
  body: { fontSize: 16, lineHeight: 23, fontFamily: "Outfit-Regular", color: "#5F6B66", textAlign: "center", maxWidth: 340 },
  button: { marginTop: 12, minWidth: 200, height: 50, borderRadius: 14, backgroundColor: "#076B51", paddingHorizontal: 24, alignItems: "center", justifyContent: "center" },
  buttonText: { fontSize: 16, fontFamily: "Manrope-SemiBold", color: "#FFFFFF" },
});
