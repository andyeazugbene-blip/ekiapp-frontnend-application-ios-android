import React, { useCallback, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFocusEffect, useRouter } from "expo-router";

import { homeCookService, type HomeCookState } from "../../services/homeCookService";
import { kitService, type Today } from "../../services/kitService";
import { useAuthStore } from "../../stores/authStore";
import { useFeatureStore } from "../../stores/featureStore";

/** The seller's kitchen, refreshed whenever the screen comes back. Null while Home Cook is closed or can't be read. */
export function useKitchen(): HomeCookState | null {
  const [state, setState] = useState<HomeCookState | null>(null);
  const userId = useAuthStore((s) => s.user?.id);
  const setCook = useFeatureStore((s) => s.setCook);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      homeCookService.state().then(
        (next) => {
          if (!active) return;
          setState(next.enabled && next.store ? next : null);
          if (userId) setCook(userId, next.enabled && Boolean(next.categories?.homeCook));
        },
        () => undefined,
      );
      return () => {
        active = false;
      };
    }, [setCook, userId]),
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

const LATER = "eki_other_side_later";

/** CX07: offers the category this seller doesn't have yet. "Not now" puts it away on this phone; Settings still has it. */
export function OtherSideCard({ state }: { state: HomeCookState | null }) {
  const router = useRouter();
  const [hidden, setHidden] = useState(true);
  const storeId = state?.store?.id;
  useFocusEffect(useCallback(() => {
    if (storeId) AsyncStorage.getItem(LATER).then((saved) => setHidden(saved === storeId), () => undefined);
  }, [storeId]));
  if (!state?.categories || hidden) return null;
  const { foodstuffs, homeCook } = state.categories;
  // A new cook finishes their kitchen first.
  const offer = foodstuffs && !homeCook ? "HOME_COOK" : !foodstuffs && homeCook?.status === "APPROVED" ? "FOODSTUFFS" : null;
  if (!offer) return null;
  const category = offer === "HOME_COOK" ? "Home Cook" : "Foodstuffs";
  const later = () => { setHidden(true); if (storeId) void AsyncStorage.setItem(LATER, storeId).catch(() => undefined); };
  return (
    <View style={[styles.card, styles.offer]}>
      <Text style={styles.title} accessibilityRole="header">{offer === "HOME_COOK" ? "Sell your cooking too?" : "Sell foodstuff too?"}</Text>
      <Text style={styles.body}>{`Your store, buyers and earnings stay the same. ${category} needs its own checks.`}</Text>
      <View style={styles.buttons}>
        <TouchableOpacity accessibilityRole="button" activeOpacity={0.85} style={styles.add} onPress={() => router.push((offer === "HOME_COOK" ? "/(vendor-onboarding)/kitchen" : "/(kitchen)/kitchen-add-foodstuffs") as never)}>
          <Text style={styles.addText}>{`Add ${category}`}</Text>
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" activeOpacity={0.85} style={styles.later} onPress={later}>
          <Text style={styles.laterText}>Not now</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

/** Opens Today, with what is waiting. Only for a kitchen that can already sell. */
export function TodayCard({ state }: { state: HomeCookState | null }) {
  const router = useRouter();
  const [today, setToday] = useState<Today | null>(null);
  const open = state?.categories?.homeCook?.status === "APPROVED";
  useFocusEffect(useCallback(() => {
    if (open) kitService.today().then(setToday, () => undefined);
  }, [open]));
  if (!open) return null;
  const waiting = (today?.needs?.toAccept ?? 0) + (today?.needs?.toQuote ?? 0);
  const parts = today ? [waiting > 0 ? `${waiting} to answer` : null, today.toPack > 0 ? `${today.toPack} to pack` : null, today.toCook > 0 ? `${today.toCook} to cook or host` : null].filter(Boolean) : [];
  const body = !today ? "What to pack and cook, in time order." : parts.length > 0 ? parts.join(" · ") : "Nothing to pack or cook today.";
  return (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Today. ${body}`} activeOpacity={0.85} onPress={() => router.push("/(kitchen)/kitchen-today" as never)} style={styles.card}>
      <View style={styles.icon}><Ionicons name="today-outline" size={20} color="#076B51" /></View>
      <View style={styles.text}>
        <Text style={styles.title}>Today</Text>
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
  offer: { flexDirection: "column", alignItems: "stretch", gap: 4 },
  buttons: { flexDirection: "row", gap: 10, marginTop: 10 },
  add: { flex: 1, minHeight: 46, borderRadius: 12, backgroundColor: "#076B51", alignItems: "center", justifyContent: "center" },
  addText: { color: "#FFFFFF", fontFamily: "Manrope-Bold", fontSize: 14 },
  later: { minHeight: 46, paddingHorizontal: 16, alignItems: "center", justifyContent: "center" },
  laterText: { color: "#4B5157", fontFamily: "Manrope-SemiBold", fontSize: 14 },
  title: { color: "#282828", fontFamily: "Manrope-Bold", fontSize: 15 },
  body: { color: "#687076", fontFamily: "Outfit-Regular", fontSize: 13, lineHeight: 18, marginTop: 2 },
});
