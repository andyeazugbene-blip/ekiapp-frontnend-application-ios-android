import React, { useCallback, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";

import { homeCookService, type HomeCookState } from "../../services/homeCookService";
import { kitchenService, type CookingDay } from "../../services/kitchenService";
import { kitService, type Today } from "../../services/kitService";
import { membershipService } from "../../services/membershipService";
import { useAuthStore } from "../../stores/authStore";
import { useFeatureStore, type BusinessView } from "../../stores/featureStore";

/** The seller's kitchen, refreshed whenever the screen comes back. Null while Home Cook is closed or can't be read. */
export const useKitchen = (): HomeCookState | null => useKitchenAnswer().kitchen;

/** The same, and whether we have an answer yet, so a screen doesn't first show the wrong side. */
export function useKitchenAnswer(): { kitchen: HomeCookState | null; answered: boolean } {
  const [state, setState] = useState<HomeCookState | null>(null);
  const [answered, setAnswered] = useState(false);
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
      ).finally(() => active && setAnswered(true));
      return () => {
        active = false;
      };
    }, [setCook, userId]),
  );
  return { kitchen: state, answered };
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

/** Which part of the business is on screen: what they last opened, or else whatever they sell. */
export function businessView(state: HomeCookState | null, side: BusinessView | null): BusinessView {
  if (!state?.categories) return "FOODSTUFFS";
  const { foodstuffs, homeCook } = state.categories;
  if (side && (side !== "ALL" || (foodstuffs && homeCook))) return side;
  return foodstuffs && homeCook ? "ALL" : homeCook ? "HOME_COOK" : "FOODSTUFFS";
}

const SIDES: { value: BusinessView; label: string; icon: React.ComponentProps<typeof Ionicons>["name"] }[] = [
  { value: "FOODSTUFFS", label: "Foodstuffs", icon: "basket-outline" },
  { value: "HOME_COOK", label: "Home Cook", icon: "restaurant-outline" },
];

/** G04: switches between the two sides of a store. Always there, also for a side they haven't set up yet. */
export function BusinessTabs({ state, view, onView }: { state: HomeCookState | null; view: BusinessView; onView: (next: BusinessView) => void }) {
  if (!state?.categories) return null;
  const has = { ALL: true, FOODSTUFFS: state.categories.foodstuffs, HOME_COOK: Boolean(state.categories.homeCook) };
  const both = has.FOODSTUFFS && has.HOME_COOK;
  return (
    <View style={styles.views}>
      <Text style={styles.heading} accessibilityRole="header">Your business</Text>
      <View style={styles.tabs} accessibilityRole="tablist">
        {SIDES.map(({ value, label, icon }) => {
          const on = view === value;
          return (
            <TouchableOpacity key={value} accessibilityRole="tab" accessibilityLabel={has[value] ? label : `${label}. Not set up yet`} accessibilityState={{ selected: on }} aria-selected={on} activeOpacity={0.85} onPress={() => onView(value)} style={[styles.tab, on && styles.tabOn]}>
              <Ionicons name={icon} size={20} color={on ? "#FFFFFF" : "#076B51"} />
              <View style={styles.tabWords}>
                <Text style={[styles.tabText, on && styles.tabTextOn]} numberOfLines={1}>{label}</Text>
                {has[value] ? null : <Text style={[styles.tabNote, on && styles.tabTextOn]} numberOfLines={1}>Set up</Text>}
              </View>
            </TouchableOpacity>
          );
        })}
      </View>
      {both ? (
        <TouchableOpacity accessibilityRole="tab" accessibilityState={{ selected: view === "ALL" }} aria-selected={view === "ALL"} activeOpacity={0.85} onPress={() => onView("ALL")} style={[styles.all, view === "ALL" && styles.tabOn]}>
          <Text style={[styles.tabText, view === "ALL" && styles.tabTextOn]}>All business</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const START = {
  HOME_COOK: {
    title: "Sell your cooking too?",
    points: ["Meals, party orders, private chef and dining experiences", "Your store, buyers and earnings stay the same", "Home Cook needs its own checks before buyers can order"],
    button: "Add Home Cook",
    route: "/(vendor-onboarding)/kitchen",
  },
  FOODSTUFFS: {
    title: "Sell foodstuff too?",
    points: ["Ingredients, groceries and packaged food", "Your store, buyers and earnings stay the same", "Foodstuffs needs its own checks before buyers can order"],
    button: "Add Foodstuffs",
    route: "/(kitchen)/kitchen-add-foodstuffs",
  },
} as const;

/** The side on screen, when this seller hasn't set it up yet. */
export function missingSide(state: HomeCookState | null, view: BusinessView): keyof typeof START | null {
  if (!state?.categories) return null;
  if (view === "HOME_COOK" && !state.categories.homeCook) return "HOME_COOK";
  return view === "FOODSTUFFS" && !state.categories.foodstuffs ? "FOODSTUFFS" : null;
}

/** CX07: what a side is, and the way in. */
export function StartSide({ side }: { side: keyof typeof START }) {
  const router = useRouter();
  const { title, points, button, route } = START[side];
  return (
    <View style={[styles.card, styles.offer]}>
      <Text style={styles.offerTitle} accessibilityRole="header">{title}</Text>
      {points.map((point) => (
        <View key={point} style={styles.point}>
          <Ionicons name="checkmark-circle" size={18} color="#076B51" />
          <Text style={styles.pointText}>{point}</Text>
        </View>
      ))}
      <TouchableOpacity accessibilityRole="button" activeOpacity={0.85} style={styles.add} onPress={() => router.push(route as never)}>
        <Text style={styles.addText}>{button}</Text>
      </TouchableOpacity>
    </View>
  );
}

type Tool = { icon: React.ComponentProps<typeof Ionicons>["name"]; title: string; route: string };

/** The everyday places in a kitchen, on the seller's front page. */
export function KitchenTools({ state }: { state: HomeCookState | null }) {
  const router = useRouter();
  if (!state?.kitchen) return null;
  const has = (...methods: string[]) => methods.some((method) => (state.kitchen!.methods as string[]).includes(method));
  const sellsMeals = has("COOKING_DAY", "MADE_TO_ORDER", "READY_MADE");
  const tools: Tool[] = [
    { icon: "book-outline", title: "Your menu", route: "/(kitchen)/kitchen-menu" },
    { icon: "calendar-outline", title: "Calendar", route: "/(kitchen)/kitchen-calendar" },
    ...(sellsMeals ? [{ icon: "list-outline", title: "What to cook", route: "/(kitchen)/kitchen-prep" } as Tool] : []),
    ...(has("PARTY_ORDER", "PRIVATE_CHEF") ? [{ icon: "chatbubbles-outline", title: "Bookings", route: "/(kitchen)/kitchen-bookings" } as Tool] : []),
    ...(has("DINING_EXPERIENCE") ? [{ icon: "wine-outline", title: "Experiences", route: "/(kitchen)/kitchen-events" } as Tool] : []),
    { icon: "bag-handle-outline", title: "Collection and delivery", route: "/(kitchen)/kitchen-hours" },
    { icon: "apps-outline", title: "All kitchen tools", route: "/(vendor-onboarding)/kitchen-setup" },
  ];
  return (
    <View style={styles.kitchen}>
      <Text style={styles.heading} accessibilityRole="header">Your kitchen</Text>
      <View style={styles.tools}>
        {tools.map((tool) => (
          <TouchableOpacity key={tool.title} accessibilityRole="button" accessibilityLabel={tool.title} activeOpacity={0.85} onPress={() => router.push(tool.route as never)} style={styles.tool}>
            <Ionicons name={tool.icon} size={22} color="#076B51" />
            <Text style={styles.toolText}>{tool.title}</Text>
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
  tabs: { flexDirection: "row", gap: 10 },
  tab: { flex: 1, flexDirection: "row", gap: 8, minHeight: 56, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 16, borderWidth: 1, borderColor: "#DCE4E0", backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center" },
  tabOn: { backgroundColor: "#076B51", borderColor: "#076B51" },
  tabWords: { flexShrink: 1 },
  tabText: { color: "#282828", fontFamily: "Manrope-Bold", fontSize: 15 },
  tabNote: { color: "#076B51", fontFamily: "Outfit-Regular", fontSize: 12, lineHeight: 16 },
  tabTextOn: { color: "#FFFFFF" },
  all: { minHeight: 44, borderRadius: 14, borderWidth: 1, borderColor: "#DCE4E0", backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center" },
  kitchen: { gap: 10, marginBottom: 18 },
  tools: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  tool: { flexGrow: 1, flexBasis: "46%", minHeight: 76, padding: 14, gap: 8, borderRadius: 16, borderWidth: 1, borderColor: "#ECECEC", backgroundColor: "#FFFFFF", justifyContent: "center" },
  toolText: { color: "#282828", fontFamily: "Manrope-SemiBold", fontSize: 14 },
  trial: { backgroundColor: "#EAF6F2", borderColor: "#CFE8DF" },
  trialLink: { color: "#076B51", fontFamily: "Manrope-SemiBold", fontSize: 14, marginTop: 4 },
  needs: { backgroundColor: "#FFF6D6", borderColor: "#F1E2A8", gap: 10, paddingVertical: 14, marginBottom: 10 },
  needsText: { flex: 1, color: "#6B5200", fontFamily: "Manrope-SemiBold", fontSize: 14, lineHeight: 20 },
  card: { flexDirection: "row", alignItems: "center", gap: 14, padding: 16, marginBottom: 16, borderRadius: 16, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#ECECEC" },
  icon: { width: 42, height: 42, borderRadius: 21, backgroundColor: "#EAF6F2", alignItems: "center", justifyContent: "center" },
  text: { flex: 1 },
  offer: { flexDirection: "column", alignItems: "stretch", gap: 10 },
  offerTitle: { color: "#1A1A1A", fontFamily: "Manrope-Bold", fontSize: 18 },
  point: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  pointText: { flex: 1, color: "#4B5157", fontFamily: "Outfit-Regular", fontSize: 14, lineHeight: 20 },
  add: { minHeight: 52, marginTop: 6, borderRadius: 14, backgroundColor: "#076B51", alignItems: "center", justifyContent: "center" },
  addText: { color: "#FFFFFF", fontFamily: "Manrope-Bold", fontSize: 15 },
  title: { color: "#282828", fontFamily: "Manrope-Bold", fontSize: 15 },
  body: { color: "#687076", fontFamily: "Outfit-Regular", fontSize: 13, lineHeight: 18, marginTop: 2 },
});
