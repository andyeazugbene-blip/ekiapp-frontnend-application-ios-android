import React, { useCallback, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFocusEffect, useRouter } from "expo-router";

import { homeCookService, type HomeCookState } from "../../services/homeCookService";
import { kitchenService, type CookingDay } from "../../services/kitchenService";
import { kitService, type Today } from "../../services/kitService";
import { membershipService } from "../../services/membershipService";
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
  if (status === "IN_REVIEW") return "Home Cook is being checked. Buyers will see it when it's approved.";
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
  const body = started ? summary(state) : "Your store, buyers and earnings stay the same. Home Cook needs its own checks before buyers can order.";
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
      <Text style={styles.body}>{`Your store, buyers and earnings stay the same. ${category} needs its own checks before buyers can order.`}</Text>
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

export type BusinessView = "ALL" | "FOODSTUFFS" | "HOME_COOK";
const VIEWS: [BusinessView, string][] = [["ALL", "All business"], ["FOODSTUFFS", "Foodstuffs"], ["HOME_COOK", "Home Cook"]];
export const sellsBoth = (state: HomeCookState | null): boolean => Boolean(state?.categories?.foodstuffs && state.categories.homeCook);

/** G04: for a seller with both, what the dashboard is about. Nothing for a seller with one category. */
export function BusinessTabs({ state, view, onView }: { state: HomeCookState | null; view: BusinessView; onView: (next: BusinessView) => void }) {
  if (!sellsBoth(state)) return null;
  return (
    <View style={styles.views}>
      <Text style={styles.heading} accessibilityRole="header">Your business</Text>
      <View style={styles.tabs} accessibilityRole="tablist">
        {VIEWS.map(([value, label]) => (
          <TouchableOpacity key={value} accessibilityRole="tab" accessibilityState={{ selected: view === value }} activeOpacity={0.85} onPress={() => onView(value)} style={[styles.tab, view === value && styles.tabOn]}>
            <Text style={[styles.tabText, view === value && styles.tabTextOn]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}

/** T02: how long the free trial has left. Nothing outside a trial. */
export function TrialCard({ state }: { state: HomeCookState | null }) {
  const router = useRouter();
  const [days, setDays] = useState(0);
  const on = Boolean(state);
  useFocusEffect(useCallback(() => {
    if (on) membershipService.status().then((status) => setDays(status.kind === "TRIAL" && status.trial ? status.trial.daysLeft : 0), () => undefined);
  }, [on]));
  if (!on || days <= 0) return null;
  const title = days === 1 ? "Last day of your free trial." : `${days} days left in your trial.`;
  return (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${title} Explore your business tools`} activeOpacity={0.85} onPress={() => router.push("/(vendor)/membership" as never)} style={[styles.card, styles.trial]}>
      <View style={styles.text}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.trialLink}>Explore your business tools →</Text>
        <Text style={styles.body}>No card required. No automatic charges.</Text>
      </View>
    </TouchableOpacity>
  );
}

const weekday = (date: string) => new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));

/** G04: the next cooking day taking orders, ready to share. */
export function TellBuyersCard({ state }: { state: HomeCookState | null }) {
  const router = useRouter();
  const [day, setDay] = useState<CookingDay | null>(null);
  const open = state?.categories?.homeCook?.status === "APPROVED";
  useFocusEffect(useCallback(() => {
    if (open) kitchenService.cookingDays().then(({ upcoming }) => setDay(upcoming.filter((entry) => entry.status === "OPEN" && entry.portionsLeft !== 0).sort((a, b) => a.date.localeCompare(b.date))[0] ?? null), () => undefined);
  }, [open]));
  if (!open || !day) return null;
  const title = `Tell buyers about ${weekday(day.date)}'s cooking day`;
  return (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={title} activeOpacity={0.85} onPress={() => router.push(`/(kitchen)/kitchen-day?id=${encodeURIComponent(day.id)}` as never)} style={styles.card}>
      <View style={styles.icon}><Ionicons name="megaphone-outline" size={20} color="#076B51" /></View>
      <View style={styles.text}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.body}>{day.portionsLeft === null ? "Share a card or send a message." : `${day.portionsLeft} ${day.portionsLeft === 1 ? "portion" : "portions"} left. Share a card or send a message.`}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color="#858585" />
    </TouchableOpacity>
  );
}

const some = (count: number, one: string, many: string) => (count > 0 ? `${count} ${count === 1 ? one : many}` : null);

/** Opens Today, with what is waiting. Only for a kitchen that can already sell. */
export function TodayCard({ state, view = "ALL" }: { state: HomeCookState | null; view?: BusinessView }) {
  const router = useRouter();
  const [today, setToday] = useState<Today | null>(null);
  const open = state?.categories?.homeCook?.status === "APPROVED";
  useFocusEffect(useCallback(() => {
    if (open) kitService.today().then(setToday, () => undefined);
  }, [open]));
  if (!open) return null;
  const cooks = view !== "FOODSTUFFS";
  const needs = [
    some(today?.needs?.toAccept ?? 0, "order needs accepting", "orders need accepting"),
    cooks ? some(today?.needs?.toQuote ?? 0, "quote to send", "quotes to send") : null,
    cooks && today?.needs?.balances ? `Balance due on ${today.needs.balances} ${today.needs.balances === 1 ? "booking" : "bookings"}` : null,
  ].filter(Boolean).join(" · ");
  const dates = today?.items.filter((item) => item.kind === "VISIT" || item.kind === "EVENT").length ?? 0;
  const parts = today ? [
    cooks ? some(today.portions ?? today.toCook, "portion to prepare", "portions to prepare") : null,
    cooks ? some(dates, "booking or event", "bookings or events") : null,
    view !== "HOME_COOK" ? some(today.toPack, "order to pack", "orders to pack") : null,
  ].filter(Boolean) : [];
  const body = !today ? "What to pack and cook, in time order." : parts.length > 0 ? parts.join(" · ") : cooks ? "Nothing to pack or cook today." : "Nothing to pack today.";
  return (
    <>
    {needs ? (
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={needs} activeOpacity={0.85} onPress={() => router.push("/(kitchen)/kitchen-today" as never)} style={[styles.card, styles.needs]}>
        <Ionicons name="alert-circle-outline" size={20} color="#6B5200" />
        <Text style={styles.needsText}>{needs}</Text>
        <Ionicons name="chevron-forward" size={18} color="#6B5200" />
      </TouchableOpacity>
    ) : null}
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Today. ${body}`} activeOpacity={0.85} onPress={() => router.push("/(kitchen)/kitchen-today" as never)} style={styles.card}>
      <View style={styles.icon}><Ionicons name="today-outline" size={20} color="#076B51" /></View>
      <View style={styles.text}>
        <Text style={styles.title}>Today</Text>
        <Text style={styles.body}>{body}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color="#858585" />
    </TouchableOpacity>
    </>
  );
}

const styles = StyleSheet.create({
  views: { gap: 10, marginBottom: 14 },
  heading: { color: "#1A1A1A", fontFamily: "Manrope-Bold", fontSize: 18 },
  tabs: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tab: { minHeight: 44, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1, borderColor: "#DCE4E0", backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center" },
  tabOn: { backgroundColor: "#076B51", borderColor: "#076B51" },
  tabText: { color: "#282828", fontFamily: "Manrope-SemiBold", fontSize: 14 },
  tabTextOn: { color: "#FFFFFF" },
  trial: { backgroundColor: "#EAF6F2", borderColor: "#CFE8DF" },
  trialLink: { color: "#076B51", fontFamily: "Manrope-SemiBold", fontSize: 14, marginTop: 4 },
  needs: { backgroundColor: "#FFF6D6", borderColor: "#F1E2A8", gap: 10, paddingVertical: 14, marginBottom: 10 },
  needsText: { flex: 1, color: "#6B5200", fontFamily: "Manrope-SemiBold", fontSize: 14, lineHeight: 20 },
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
