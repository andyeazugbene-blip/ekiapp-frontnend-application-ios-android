import React, { useCallback, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";

import { homeCookService, type HomeCookState } from "../../services/homeCookService";

/** The seller's kitchen, refreshed whenever the screen comes back. Null while Home Cook is closed or can't be read. */
export function useKitchen(): HomeCookState | null {
  const [state, setState] = useState<HomeCookState | null>(null);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      homeCookService.state().then(
        (next) => active && setState(next.enabled && next.store ? next : null),
        () => undefined,
      );
      return () => {
        active = false;
      };
    }, []),
  );
  return state;
}

function summary(state: HomeCookState): string {
  const status = state.categories?.homeCook?.status;
  if (!state.kitchen || !state.checklist) return "Set up your kitchen to start.";
  if (status === "IN_REVIEW") return "Your setup is under review.";
  if (status === "CHANGES_NEEDED") return "We need a little more information.";
  if (status === "DECLINED") return "Your kitchen wasn't approved. See why.";
  if (status === "PAUSED") return "New orders are paused. See why.";
  if (status === "APPROVED") return state.methods?.some((entry) => entry.canTakeOrders) ? "You can take orders." : "Approved. See when you can take orders.";
  const tasks = state.checklist.filter((task) => task.key !== "SUBMIT");
  return `${tasks.filter((task) => task.done).length} of ${tasks.length} setup steps done.`;
}

/**
 * Opens the seller's kitchen. `invite` also offers it to a seller who only
 * has Foodstuffs; without it nothing shows until they have started one.
 */
export function KitchenEntry({ state, invite }: { state: HomeCookState | null; invite?: boolean }) {
  const router = useRouter();
  if (!state) return null;
  const started = Boolean(state.categories?.homeCook);
  if (!started && !invite) return null;
  const title = started ? "Your kitchen" : "Sell your cooking too?";
  const body = started ? summary(state) : "Your store, buyers and earnings stay the same. Home Cook needs its own checks.";
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={`${title} ${body}`}
      activeOpacity={0.85}
      onPress={() => router.push((state.kitchen ? "/(vendor-onboarding)/kitchen-setup" : "/(vendor-onboarding)/kitchen") as never)}
      style={styles.card}
    >
      <View style={styles.icon}>
        <Ionicons name="restaurant-outline" size={20} color="#076B51" />
      </View>
      <View style={styles.text}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.body}>{body}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color="#858585" />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: "row", alignItems: "center", gap: 14, padding: 16, marginBottom: 16, borderRadius: 16, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#ECECEC" },
  icon: { width: 42, height: 42, borderRadius: 21, backgroundColor: "#EAF6F2", alignItems: "center", justifyContent: "center" },
  text: { flex: 1 },
  title: { color: "#282828", fontFamily: "Manrope-Bold", fontSize: 15 },
  body: { color: "#687076", fontFamily: "Outfit-Regular", fontSize: 13, lineHeight: 18, marginTop: 2 },
});
