import React, { useCallback, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";

import { SmallCount } from "./SmallCount";
import { homeCookService, type HomeCookState } from "../../services/homeCookService";
import { kitchenService, money, type CookingDay } from "../../services/kitchenService";
import { kitService, type SideNumbers, type Today } from "../../services/kitService";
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
          if (userId) setCook(userId, next.enabled && Boolean(next.categories?.homeCook), next.categories?.foodstuffs !== false);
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
      <Ionicons name="chevron-forward" size={18} color="#5F6B66" />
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

type Choice = { value: BusinessView; label: string; icon: React.ComponentProps<typeof Ionicons>["name"] };
const ALL: Choice = { value: "ALL", label: "All business", icon: "layers-outline" };
const SIDES: Choice[] = [
  { value: "FOODSTUFFS", label: "Foodstuffs", icon: "basket-outline" },
  { value: "HOME_COOK", label: "Home Cook", icon: "restaurant-outline" },
];

/** G04: switches between the two sides of a store. Always there, also for a side they haven't set up yet. */
export function BusinessTabs({ state, view, onView, waiting = {} }: { state: HomeCookState | null; view: BusinessView; onView: (next: BusinessView) => void; waiting?: Partial<Record<BusinessView, number>> }) {
  if (!state?.categories) return null;
  const has = { ALL: true, FOODSTUFFS: state.categories.foodstuffs, HOME_COOK: Boolean(state.categories.homeCook) };
  const both = has.FOODSTUFFS && has.HOME_COOK;
  const choices = both ? [ALL, ...SIDES] : SIDES;
  return (
    <View style={styles.views}>
      <Text style={styles.heading} accessibilityRole="header">Your business</Text>
      <View style={styles.tabs} accessibilityRole="tablist">
        {choices.map(({ value, label, icon }) => {
          const on = view === value;
          // The two sides are kept apart, so each says when something waits there.
          const count = both && !on ? waiting[value] ?? 0 : 0;
          return (
            <TouchableOpacity key={value} accessibilityRole="tab" accessibilityLabel={!has[value] ? `${label}. Not set up yet` : count > 0 ? `${label}. ${count} waiting` : label} accessibilityState={{ selected: on }} aria-selected={on} activeOpacity={0.85} onPress={() => onView(value)} style={[styles.tab, both && styles.tabTall, on && styles.tabOn]}>
              <Ionicons name={icon} size={20} color={on ? "#FFFFFF" : "#076B51"} />
              <View style={styles.tabWords}>
                <Text style={[styles.tabText, both && styles.tabTextSmall, on && styles.tabTextOn]} numberOfLines={1}>{label}</Text>
                {has[value] ? null : <Text style={[styles.tabNote, on && styles.tabTextOn]} numberOfLines={1}>Set up</Text>}
              </View>
              <SmallCount count={count} style={styles.tabCount} />
            </TouchableOpacity>
          );
        })}
      </View>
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
      <Text style={styles.heading} accessibilityRole="header">Kitchen tools</Text>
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
      <Ionicons name="chevron-forward" size={18} color="#5F6B66" />
    </TouchableOpacity>
  );
}

const some = (count: number, one: string, many: string) => (count > 0 ? `${count} ${count === 1 ? one : many}` : null);

/** What a kitchen that can already sell has on today. Null until we know. */
export function useToday(state: HomeCookState | null): Today | null {
  const [today, setToday] = useState<Today | null>(null);
  const open = state?.categories?.homeCook?.status === "APPROVED";
  useFocusEffect(useCallback(() => {
    if (open) kitService.today().then(setToday, () => undefined);
  }, [open]));
  return open ? today : null;
}

/** Both sides on one card, for All business. Each line opens that side's own list. */
export function SidesCard({ state, listings }: { state: HomeCookState | null; listings: number }) {
  const router = useRouter();
  if (!state?.categories?.foodstuffs || !state.categories.homeCook) return null;
  const food = listings === 0 ? "Nothing listed yet." : `${listings} ${listings === 1 ? "listing" : "listings"}.`;
  const rows = [
    { icon: "basket-outline", title: "Your foodstuffs", body: food, route: "/(vendor)/foodstuff" },
    { icon: "restaurant-outline", title: "Your kitchen", body: summary(state), route: state.kitchen ? "/(vendor-onboarding)/kitchen-setup" : "/(vendor-onboarding)/kitchen" },
  ] as const;
  return (
    <View style={styles.rows}>
      {rows.map((row, index) => (
        <TouchableOpacity key={row.title} accessibilityRole="button" accessibilityLabel={`${row.title} ${row.body}`} activeOpacity={0.85} onPress={() => router.push(row.route as never)} style={[styles.row, index > 0 && styles.rowLine]}>
          <View style={styles.icon}><Ionicons name={row.icon} size={20} color="#076B51" /></View>
          <View style={styles.text}>
            <Text style={styles.title}>{row.title}</Text>
            <Text style={styles.body}>{row.body}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#5F6B66" />
        </TouchableOpacity>
      ))}
    </View>
  );
}

/** One side's own sales, for a seller with both. Nothing until that side has sold something. */
export function SideSales({ side }: { side: "FOODSTUFFS" | "HOME_COOK" }) {
  const [sales, setSales] = useState<{ numbers: SideNumbers; currency: string } | null>(null);
  useFocusEffect(useCallback(() => {
    let active = true;
    kitService.sides("30d").then((answer) => active && setSales({ numbers: side === "FOODSTUFFS" ? answer.foodstuffs : answer.homeCook, currency: answer.currency }), () => undefined);
    return () => { active = false; };
  }, [side]));
  if (!sales || sales.numbers.orders === 0) return null;
  const { orders, buyers, earningsMinor } = sales.numbers;
  return (
    <View style={styles.kitchen}>
      <Text style={styles.heading} accessibilityRole="header">{side === "FOODSTUFFS" ? "Your foodstuff sales" : "Your kitchen's sales"}</Text>
      <View style={[styles.card, styles.sales]}>
        <Text style={styles.body}>Last 30 days</Text>
        <Text style={styles.amount}>{money(earningsMinor, sales.currency)}</Text>
        <Text style={styles.body}>{`${orders} ${orders === 1 ? "order" : "orders"} · ${buyers} ${buyers === 1 ? "buyer" : "buyers"}`}</Text>
      </View>
    </View>
  );
}

/** Opens Today, with what is waiting. Foodstuffs has its own orders line instead. */
export function TodayCard({ state, today, view }: { state: HomeCookState | null; today: Today | null; view: BusinessView }) {
  const router = useRouter();
  if (state?.categories?.homeCook?.status !== "APPROVED" || view === "FOODSTUFFS") return null;
  const kitchenOnly = view === "HOME_COOK";
  const needs = [
    some((kitchenOnly ? today?.needs?.mealsToAccept : undefined) ?? today?.needs?.toAccept ?? 0, "order needs accepting", "orders need accepting"),
    some(today?.needs?.toQuote ?? 0, "quote to send", "quotes to send"),
    today?.needs?.balances ? `Balance due on ${today.needs.balances} ${today.needs.balances === 1 ? "booking" : "bookings"}` : null,
  ].filter(Boolean).join(" · ");
  const dates = today?.items.filter((item) => item.kind === "VISIT" || item.kind === "EVENT").length ?? 0;
  const parts = today ? [
    some(today.portions ?? today.toCook, "portion to prepare", "portions to prepare"),
    some(dates, "booking or event", "bookings or events"),
    !kitchenOnly ? some(today.toPack, "order to pack", "orders to pack") : null,
  ].filter(Boolean) : [];
  const body = !today ? (kitchenOnly ? "What to cook, in time order." : "What to pack and cook, in time order.") : parts.length > 0 ? parts.join(" · ") : kitchenOnly ? "Nothing to cook today." : "Nothing to pack or cook today.";
  return (
    <>
    {needs ? (
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={needs} activeOpacity={0.85} onPress={() => router.push("/(kitchen)/kitchen-today" as never)} style={[styles.card, styles.needs]}>
        <Ionicons name="alert-circle-outline" size={20} color="#8A5A00" />
        <Text style={styles.needsText}>{needs}</Text>
        <Ionicons name="chevron-forward" size={18} color="#8A5A00" />
      </TouchableOpacity>
    ) : null}
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Today. ${body}`} activeOpacity={0.85} onPress={() => router.push("/(kitchen)/kitchen-today" as never)} style={styles.card}>
      <View style={styles.icon}><Ionicons name="today-outline" size={20} color="#076B51" /></View>
      <View style={styles.text}>
        <Text style={styles.title}>Today</Text>
        <Text style={styles.body}>{body}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color="#5F6B66" />
    </TouchableOpacity>
    </>
  );
}

const styles = StyleSheet.create({
  views: { gap: 10, marginBottom: 14 },
  heading: { color: "#1F2A26", fontFamily: "Manrope-Bold", fontSize: 18 },
  tabs: { flexDirection: "row", gap: 10 },
  tab: { flex: 1, flexDirection: "row", gap: 8, minHeight: 56, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 16, borderWidth: 1, borderColor: "#E2E9E5", backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center" },
  tabOn: { backgroundColor: "#076B51", borderColor: "#076B51" },
  tabWords: { flexShrink: 1 },
  tabText: { color: "#1F2A26", fontFamily: "Manrope-Bold", fontSize: 15 },
  tabNote: { color: "#076B51", fontFamily: "Outfit-Regular", fontSize: 12, lineHeight: 16 },
  tabTextOn: { color: "#FFFFFF" },
  tabTall: { flexDirection: "column", gap: 6, minHeight: 76, paddingHorizontal: 4 },
  tabTextSmall: { fontSize: 13 },
  tabCount: { position: "absolute", top: 6, right: 6 },
  rows: { marginBottom: 16, borderRadius: 16, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2E9E5" },
  row: { flexDirection: "row", alignItems: "center", gap: 14, padding: 16 },
  rowLine: { borderTopWidth: 1, borderTopColor: "#E2E9E5" },
  sales: { flexDirection: "column", alignItems: "stretch", gap: 2 },
  amount: { color: "#076B51", fontFamily: "Manrope-Bold", fontSize: 26, lineHeight: 34 },
  kitchen: { gap: 10, marginBottom: 18 },
  tools: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  tool: { flexGrow: 1, flexBasis: "46%", minHeight: 76, padding: 14, gap: 8, borderRadius: 16, borderWidth: 1, borderColor: "#E2E9E5", backgroundColor: "#FFFFFF", justifyContent: "center" },
  toolText: { color: "#1F2A26", fontFamily: "Manrope-SemiBold", fontSize: 14 },
  trial: { backgroundColor: "#E7F4EE", borderColor: "#E2E9E5" },
  trialLink: { color: "#076B51", fontFamily: "Manrope-SemiBold", fontSize: 14, marginTop: 4 },
  needs: { backgroundColor: "#FFF6E0", borderColor: "#F1E2A8", gap: 10, paddingVertical: 14, marginBottom: 10 },
  needsText: { flex: 1, color: "#8A5A00", fontFamily: "Manrope-SemiBold", fontSize: 14, lineHeight: 20 },
  card: { flexDirection: "row", alignItems: "center", gap: 14, padding: 16, marginBottom: 16, borderRadius: 16, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2E9E5" },
  icon: { width: 42, height: 42, borderRadius: 21, backgroundColor: "#E7F4EE", alignItems: "center", justifyContent: "center" },
  text: { flex: 1 },
  offer: { flexDirection: "column", alignItems: "stretch", gap: 10 },
  offerTitle: { color: "#1F2A26", fontFamily: "Manrope-Bold", fontSize: 18 },
  point: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  pointText: { flex: 1, color: "#5F6B66", fontFamily: "Outfit-Regular", fontSize: 14, lineHeight: 20 },
  add: { minHeight: 52, marginTop: 6, borderRadius: 14, backgroundColor: "#076B51", alignItems: "center", justifyContent: "center" },
  addText: { color: "#FFFFFF", fontFamily: "Manrope-Bold", fontSize: 16 },
  title: { color: "#1F2A26", fontFamily: "Manrope-Bold", fontSize: 15 },
  body: { color: "#5F6B66", fontFamily: "Outfit-Regular", fontSize: 13, lineHeight: 18, marginTop: 2 },
});
