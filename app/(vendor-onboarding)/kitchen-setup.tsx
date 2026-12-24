import React, { useCallback, useRef, useState } from "react";
import { Linking, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";

import { KitchenButton } from "../../components/home-cook/KitchenRows";
import { Heading, Hint, Notice, SetupScreen } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { useBusinessSide } from "../../hooks/useBusinessSide";
import { METHOD_COPY, dayText, homeCookService, type HomeCookState, type KitchenCheck, type PlaceRules } from "../../services/homeCookService";
import { classifyFailure } from "../../utils/disputeHelpers";
import { savePendingSupplier } from "../../utils/pendingSupplier";

/** Everyday tools, shown once the kitchen sells meals. */
const TODAY_TOOL = { title: "Today", body: "Everything to pack and cook, in time order", icon: "today-outline", route: "/(kitchen)/kitchen-today" } as const;
const SIDES_TOOL = { title: "How each side is doing", body: "Foodstuffs, Home Cook and both together", icon: "stats-chart-outline", route: "/(kitchen)/kitchen-sides" } as const;
const TOOLS = [
  { title: "Your preparation list", body: "Orders, packing list and labels", icon: "list-outline", route: "/(kitchen)/kitchen-prep" },
  { title: "Group deliveries", body: "Many orders handed over at one place", icon: "location-outline", route: "/(kitchen)/kitchen-groups" },
  { title: "Markets and pop-ups", body: "Sell at a stall, with one QR code and pre-orders", icon: "storefront-outline", route: "/(kitchen)/kitchen-stalls" },
  { title: "Cook together", body: "Share a cooking day with another seller you know", icon: "people-outline", route: "/(kitchen)/kitchen-together" },
  { title: "Regular meal boxes", body: "The same buyers, every week or month", icon: "cube-outline", route: "/(kitchen)/kitchen-boxes" },
  { title: "Shopping list", body: "What to buy, your recipes and what a day cost", icon: "cart-outline", route: "/(kitchen)/kitchen-shopping" },
  { title: "Your suppliers", body: "Reorder from sellers you already buy from", icon: "storefront-outline", route: "/(kitchen)/kitchen-suppliers" },
  { title: "Your menu", body: "Add meals, sizes and extras", icon: "restaurant-outline", route: "/(kitchen)/kitchen-menu" },
  { title: "How buyers get their food", body: "Collection, delivery and times", icon: "bag-handle-outline", route: "/(kitchen)/kitchen-hours" },
  { title: "Your calendar", body: "Cooking days, days off and limits", icon: "calendar-outline", route: "/(kitchen)/kitchen-calendar" },
  { title: "What buyers want", body: "Who's waiting, and polls on what to cook next", icon: "people-outline", route: "/(kitchen)/kitchen-demand" },
  { title: "Your month in the kitchen", body: "Share what you cooked, with the numbers you choose", icon: "sparkles-outline", route: "/(kitchen)/kitchen-wrapped" },
  { title: "Membership", body: "Free trial, your allowance and paused listings", icon: "ribbon-outline", route: "/(vendor)/membership" },
] as const;
/** Bookings and events, each shown only to sellers who chose that way of selling. */
const BOOKING_TOOLS = [
  { title: "Bookings", body: "Requests, quotes and booked parties", icon: "chatbubbles-outline", route: "/(kitchen)/kitchen-bookings", methods: ["PARTY_ORDER", "PRIVATE_CHEF"] },
  { title: "Private chef", body: "Your profile, days and packages", icon: "person-outline", route: "/(kitchen)/kitchen-chef", methods: ["PRIVATE_CHEF"] },
  { title: "Dining experiences", body: "Places, events, seats and guests", icon: "wine-outline", route: "/(kitchen)/kitchen-events", methods: ["DINING_EXPERIENCE"] },
] as const;

const ROUTES: Record<string, string> = {
  KITCHEN: "/(vendor-onboarding)/kitchen",
  METHODS: "/(vendor-onboarding)/kitchen-methods",
  CHECKS: "/(vendor-onboarding)/kitchen-checks",
  IDENTITY: "/(vendor-verification)",
  PAYOUT: "/(vendor)/payout-account",
};

/** O04: the first offering matches the first way of selling the cook chose. */
function offeringRoute(methods: readonly string[]): string {
  if (methods.some((method) => method !== "PRIVATE_CHEF" && method !== "DINING_EXPERIENCE")) return "/(kitchen)/kitchen-menu";
  return methods[0] === "DINING_EXPERIENCE" ? "/(kitchen)/kitchen-events" : methods[0] === "PRIVATE_CHEF" ? "/(kitchen)/kitchen-chef" : ROUTES.METHODS;
}

/** What the local rule still waits for, in the words each country uses. Null once it's settled. */
function waitingFor(place: PlaceRules, checks: KitchenCheck[]): string | null {
  const check = checks.find((entry) => entry.key === "FOOD_REGISTRATION");
  if (!check?.required || check.status === "APPROVED") return null;
  if (place.waiting.kind === "ON_NOTIFICATION") return place.countryCode === "CA" ? `once ${place.authority} has your notification.` : `once you've notified ${place.authority}.`;
  if (place.waiting.kind === "ON_APPROVAL") return place.countryCode === "US" ? `once ${place.authority} issues your permit.` : `once ${place.authority} confirms your registration.`;
  return null;
}

export default function KitchenSetupScreen() {
  const router = useRouter();
  const business = useBusinessSide();
  const [state, setState] = useState<HomeCookState | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [supplier, setSupplier] = useState<string | null>(null);
  const loaded = useRef(false);

  const load = useCallback(async () => {
    try {
      const next = await homeCookService.state();
      if (next.enabled && !next.kitchen) {
        router.replace("/(vendor-onboarding)/kitchen" as never);
        return;
      }
      loaded.current = true;
      setFailure(null);
      setState(next);
      if (next.kitchen) void savePendingSupplier().then((name) => { if (name) setSupplier(name); });
    } catch (err) {
      // Keep showing the last good answer if a refresh fails.
      if (!loaded.current) setFailure(err);
    }
  }, [router]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const leave = () => router.replace("/(vendor)" as never);
  if (failure) return <SetupScreen title="Your kitchen" onBack={leave}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!state) return <SetupScreen title="Your kitchen" onBack={leave}><LoadingState label="Loading..." /></SetupScreen>;
  if (!state.enabled || !state.kitchen || !state.place || !state.checklist) {
    return <SetupScreen title="Your kitchen" onBack={leave}><Notice tone="info" title="Home Cook isn't open yet">We'll let you know when you can add a kitchen.</Notice></SetupScreen>;
  }

  const { place, kitchen } = state;
  const status = state.categories?.homeCook?.status ?? "SETTING_UP";
  const note = state.categories?.homeCook?.sellerNote;
  const missing = state.missingForReview ?? [];
  const sellsMeals = kitchen.methods.some((method) => method === "COOKING_DAY" || method === "MADE_TO_ORDER" || method === "READY_MADE");
  const bookingTools = BOOKING_TOOLS.filter((tool) => tool.methods.some((method) => (kitchen.methods as string[]).includes(method)));
  const tools = [...(status === "APPROVED" ? [TODAY_TOOL] : []), ...TOOLS, ...(state.categories?.foodstuffs && business !== "HOME_COOK" && status === "APPROVED" ? [SIDES_TOOL] : [])];
  const expiring = (state.checks ?? []).filter((check) => check.expiry && check.required && !check.renewal);
  const canSubmit = status === "SETTING_UP" || status === "CHANGES_NEEDED";
  const tasks = state.checklist.filter((task) => task.key !== "SUBMIT");
  // An older server doesn't say whether there is an offering yet, so the step stays out.
  if (state.hasOffering !== undefined) tasks.splice(2, 0, { key: "OFFERING", title: "Add your first offering", minutes: 3, done: state.hasOffering });
  if (state.hasHandover != null) tasks.splice(3, 0, { key: "HANDOVER", title: "How buyers get their food", minutes: 2, done: state.hasHandover });
  const routeOf = (key: string) => key === "HANDOVER" ? "/(kitchen)/kitchen-hours" : (key === "OFFERING" ? offeringRoute(kitchen.methods) : ROUTES[key]);
  const nextStep = tasks.find((task) => !task.done);
  const doneCount = tasks.filter((task) => task.done).length;
  const placeName = kitchen.regionName ?? kitchen.countryName;
  const ready = (state.methods ?? []).filter((entry) => entry.canTakeOrders);
  const waits = waitingFor(place, state.checks ?? []);
  const signedUp = state.signUps ? `${state.signUps} ${state.signUps === 1 ? "person" : "people"} signed up` : null;
  const availableFrom = (state.methods ?? []).flatMap((entry) => entry.blockers).find((blocker) => blocker.availableFrom)?.availableFrom;

  const act = async (work: () => Promise<void>, fallback: string) => {
    setError(null);
    setBusy(true);
    try {
      await work();
    } catch (err) {
      setError(err instanceof Error ? err.message : fallback);
    } finally {
      setBusy(false);
    }
  };
  const submit = () => act(async () => setState(await homeCookService.submit()), "We couldn't send your kitchen. Try again.");
  const wait = () => act(async () => { await homeCookService.joinWaitlist(); setWaiting(true); }, "We couldn't add you to the list. Try again.");

  // While setting up, the steps come before the everyday tools.
  const steps = (
    <>
      <Heading>Your setup</Heading>
      <View style={styles.card}>
        {tasks.map((task, index) => (
          <TouchableOpacity
            key={task.key}
            accessibilityRole="button"
            accessibilityLabel={`${task.title}. ${task.done ? "Done" : `About ${task.minutes} minutes`}`}
            activeOpacity={0.8}
            onPress={() => router.push(routeOf(task.key) as never)}
            style={[styles.row, index > 0 && styles.rowLine]}
          >
            <Ionicons name={task.done ? "checkmark-circle" : "ellipse-outline"} size={24} color={task.done ? "#076B51" : "#5F6B66"} />
            <View style={styles.flex}>
              <Text style={styles.rowTitle}>{task.title}</Text>
              <Text style={styles.rowBody}>{task.done ? "Done" : task.key === "OFFERING" && sellsMeals ? "Start with one dish you're known for. About 3 min" : `About ${task.minutes} min`}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#5F6B66" />
          </TouchableOpacity>
        ))}
      </View>
      {canSubmit && missing.length > 0 ? <Hint>{`Before you submit: ${missing.join(", ")}.`}</Hint> : null}
      {canSubmit ? <Hint>{state.identity?.neededBeforeOrders ? "Verify your identity to receive orders. You can do it after you submit." : "You can verify your identity and set up payouts after you submit."}</Hint> : null}
    </>
  );

  return (
    <SetupScreen
      title={status === "SETTING_UP" && missing.length === 0 ? "Your business is taking shape" : status === "SETTING_UP" && doneCount > 0 ? `Your kitchen is ${doneCount} ${doneCount === 1 ? "step" : "steps"} in` : state.store?.name ?? "Your kitchen"}
      subtitle={status === "SETTING_UP" && missing.length > 0 ? "Finish these in any order. Everything saves as you go, on any device." : `${kitchen.city} · ${doneCount} of ${tasks.length} steps done`}
      onBack={leave}
      action={canSubmit ? (missing.length > 0 && nextStep ? "Do the next step" : "Submit for review") : undefined}
      onAction={() => (missing.length > 0 && nextStep ? router.push(routeOf(nextStep.key) as never) : void submit())}
      busy={busy}
      actionDisabled={missing.length > 0 && !nextStep}
      error={error}
    >
      {supplier ? <Notice tone="good" title={`${supplier} is saved as your supplier`} action="See my suppliers" onAction={() => router.push("/(kitchen)/kitchen-suppliers" as never)} /> : null}
      {status === "IN_REVIEW" ? <Notice tone="wait" title="Your setup is under review">We'll let you know when this offering can accept orders or bookings. You can keep building your menu.</Notice> : null}
      {status === "CHANGES_NEEDED" ? <Notice tone="bad" title="We need a little more information">{note ?? "Open your setup requirements to see what's needed."}</Notice> : null}
      {status === "DECLINED" ? <Notice tone="bad" title="Your kitchen wasn't approved">{note ?? "Contact Eki support to talk about it."}</Notice> : null}
      {status === "PAUSED" ? <Notice tone="bad" title="New orders are paused">{note ?? "Contact Eki support to talk about it."}</Notice> : null}
      {expiring.length > 0 ? (
        <Notice tone={expiring.some((check) => check.expiry === "EXPIRED") ? "bad" : "wait"} title={expiring.some((check) => check.expiry === "EXPIRED") ? "A document has expired" : "A document expires soon"} action="Update documents" onAction={() => router.push(ROUTES.CHECKS as never)}>
          {expiring.map((check) => check.title).join(", ")}
        </Notice>
      ) : null}
      {status === "APPROVED" && ready.length > 0 ? <Notice tone="good" title="You can take orders">{ready.map((entry) => METHOD_COPY[entry.method].title).join(", ")}</Notice> : null}
      {status === "APPROVED" && ready.length > 0 && state.store ? <Notice tone="info" title="Let buyers know you're open" action="Share my store" onAction={() => router.push("/(vendor)/promo-link" as never)}>Post your store to WhatsApp status today, so the people who already know your cooking can order.{signedUp ? ` ${signedUp}.` : ""}</Notice> : null}
      {status === "APPROVED" && ready.length === 0 && place.ordersOpen && !availableFrom ? (
        <Notice tone="bad" title="You can't take orders yet">{state.methods?.[0]?.blockers[0]?.message ?? "Open your setup requirements to see what's needed."}</Notice>
      ) : null}
      {availableFrom ? <Notice tone="wait" title={`You can take paid orders from ${dayText(availableFrom, place.dateLocale)}`}>{`This is the waiting time after you register with ${place.authority}.`}</Notice> : null}
      {place.ordersOpen && !availableFrom && waits ? <Notice tone="wait" title={`You can take paid orders ${waits}`} action={place.guidanceUrl ? "Open the official guidance" : undefined} onAction={() => place.guidanceUrl && void Linking.openURL(place.guidanceUrl)} /> : null}
      {status !== "APPROVED" && status !== "DECLINED" && state.store ? (
        <Notice tone="info" title="Bring your buyers" action="Share my store" onAction={() => router.push("/(vendor)/promo-link" as never)}>
          {`People can follow your store before you open and hear when you cook.${signedUp ? ` ${signedUp}.` : ""}`}
        </Notice>
      ) : null}
      {!place.ordersOpen ? (
        <Notice tone="wait" title={`Paid orders aren't open in ${placeName} yet`} action={waiting ? undefined : "Tell me when it opens"} onAction={() => void wait()}>
          {waiting ? "We'll tell you as soon as it opens. Keep building your store until then." : place.reviewed ? "You can build your store and menu now." : "Your local requirements are still being checked. You can finish your menu while we review them."}
        </Notice>
      ) : null}

      {canSubmit ? steps : null}
      {canSubmit ? <KitchenButton title="Preview my store" line onPress={() => router.push("/(vendor)/store-preview" as never)} /> : null}

      {sellsMeals ? (
        <>
          <Heading>Your food</Heading>
          <View style={styles.card}>
            {tools.map((tool, index) => (
              <TouchableOpacity key={tool.route} accessibilityRole="button" accessibilityLabel={`${tool.title}. ${tool.body}`} activeOpacity={0.8} onPress={() => router.push(tool.route as never)} style={[styles.row, index > 0 && styles.rowLine]}>
                <Ionicons name={tool.icon} size={24} color="#076B51" />
                <View style={styles.flex}>
                  <Text style={styles.rowTitle}>{tool.title}</Text>
                  <Text style={styles.rowBody}>{tool.body}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color="#5F6B66" />
              </TouchableOpacity>
            ))}
          </View>
        </>
      ) : null}

      {bookingTools.length > 0 ? (
        <>
          <Heading>Bookings and events</Heading>
          <View style={styles.card}>
            {bookingTools.map((tool, index) => (
              <TouchableOpacity key={tool.route} accessibilityRole="button" accessibilityLabel={`${tool.title}. ${tool.body}`} activeOpacity={0.8} onPress={() => router.push(tool.route as never)} style={[styles.row, index > 0 && styles.rowLine]}>
                <Ionicons name={tool.icon} size={24} color="#076B51" />
                <View style={styles.flex}>
                  <Text style={styles.rowTitle}>{tool.title}</Text>
                  <Text style={styles.rowBody}>{tool.body}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color="#5F6B66" />
              </TouchableOpacity>
            ))}
          </View>
        </>
      ) : null}

      {canSubmit ? null : steps}
      {place.businessTip ? <Notice tone="info" title="Good to know">{place.businessTip}</Notice> : null}
      {status !== "APPROVED" ? <Notice tone="info" title="Need help getting started?" action="Contact Eki support" onAction={() => router.push("/(vendor)/contact-support" as never)} /> : null}
    </SetupScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { backgroundColor: "#FFFFFF", borderRadius: 16, borderWidth: 1, borderColor: "#E2E9E5", paddingHorizontal: 16 },
  row: { flexDirection: "row", alignItems: "center", gap: 14, minHeight: 64, paddingVertical: 12 },
  rowLine: { borderTopWidth: 1, borderTopColor: "#E2E9E5" },
  rowTitle: { color: "#1F2A26", fontFamily: "Manrope-SemiBold", fontSize: 15 },
  rowBody: { color: "#5F6B66", fontFamily: "Outfit-Regular", fontSize: 13, marginTop: 2 },
});
