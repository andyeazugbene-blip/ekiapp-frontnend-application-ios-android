import React, { useCallback, useRef, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";

import { AddButton, Card, MonthGrid, Tick, type DayLook } from "../../components/home-cook/KitchenInputs";
import { Heading, Hint, LinkButton, Notice, SetupScreen, TextField } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { homeCookService, type HomeCookState } from "../../services/homeCookService";
import { kitchenService, shortDay, toCount, type CalendarDate, type CalendarMonth } from "../../services/kitchenService";
import { classifyFailure } from "../../utils/disputeHelpers";

const STATUS = { DRAFT: "Draft", OPEN: "Taking orders", CLOSED: "Not taking orders", CANCELLED: "Cancelled" } as const;
const OPEN_COLOR = "#076B51";
const DRAFT_COLOR = "#D9A400";
const BOOKED_COLOR = "#2F5FA8";
const isBooked = (entry: CalendarDate) => (entry.bookings?.length ?? 0) + (entry.events?.length ?? 0) > 0;
const TITLE = "Your cooking and bookings calendar";
const SUBTITLE = "Cooking days, made-to-order dates, bookings and experiences in one place.";

/** S05 and D02: every day at a glance, with bookings, days off and limits. */
export default function KitchenCalendarScreen() {
  return <KitchenCalendar />;
}

/** `tab` is the same calendar in the bottom bar. */
export function KitchenCalendar({ tab }: { tab?: boolean }) {
  const router = useRouter();
  const [kitchen, setKitchen] = useState<HomeCookState | null>(null);
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [data, setData] = useState<CalendarMonth | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [limit, setLimit] = useState("");
  const [busy, setBusy] = useState(false);
  const wanted = useRef(month);

  const load = useCallback(async (next: string) => {
    wanted.current = next;
    try {
      const [state, answer] = await Promise.all([homeCookService.state(), kitchenService.calendar(next)]);
      // Ignore a slow answer for a month the cook has already left.
      if (wanted.current !== next) return;
      setFailure(null);
      setKitchen(state);
      setData(answer);
    } catch (err) {
      if (wanted.current === next) setFailure(err);
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      void load(month);
    }, [load, month]),
  );

  const back = tab ? undefined : () => (router.canGoBack() ? router.back() : router.replace("/(vendor-onboarding)/kitchen-setup" as never));
  if (failure) return <SetupScreen title={TITLE} subtitle={SUBTITLE} tab={tab} onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={() => void load(month)} /></SetupScreen>;
  if (!data || !kitchen?.place) return <SetupScreen title={TITLE} subtitle={SUBTITLE} tab={tab} onBack={back}><LoadingState label="Loading..." /></SetupScreen>;

  const locale = kitchen.place.dateLocale;
  const cookingDays = kitchen.kitchen?.methods.includes("COOKING_DAY") ?? false;
  const find = (date: string) => (data.month === date.slice(0, 7) ? data.dates.find((entry) => entry.date === date) : undefined);
  const day = selected ? find(selected) : undefined;
  const look = (date: string): DayLook => {
    const entry = find(date);
    if (!entry) return {};
    const full = entry.limit !== null && entry.portions >= entry.limit;
    const count = entry.limit === null ? String(entry.portions) : `${entry.portions}/${entry.limit}`;
    return {
      muted: entry.closed || date < data.today,
      note: entry.closed ? "Off" : entry.portions === 0 ? undefined : full ? "Full" : count,
      dot: entry.cookingDays.some((cooking) => cooking.status === "OPEN") ? OPEN_COLOR : isBooked(entry) ? BOOKED_COLOR : entry.cookingDays.length > 0 ? DRAFT_COLOR : undefined,
      label: [entry.closed ? "Day off" : "", entry.portions ? `${entry.portions} portions ordered` : "", entry.cookingDays.length ? "Cooking day" : "", isBooked(entry) ? "Booking or event" : ""].filter(Boolean).join(", "),
    };
  };
  const empty = !data.dates.some((entry) => entry.closed || entry.portions > 0 || entry.cookingDays.length > 0 || isBooked(entry));
  const choose = (date: string) => {
    setError(null);
    setSelected(date);
    const own = find(date)?.ownLimit;
    setLimit(own ? String(own) : "");
  };
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (err) {
      setError(err instanceof Error ? err.message : "We couldn't save this. Try again.");
    } finally {
      setBusy(false);
    }
  };
  const setDate = (date: string, closed: boolean, dailyPortions: number | null) => void run(async () => setData(await kitchenService.setDate(date, { closed, dailyPortions })));
  const saveLimit = (date: string) => {
    if (limit.trim() && !toCount(limit)) return setError("Check the limit for this day.");
    setDate(date, false, toCount(limit));
  };
  const pause = (paused: boolean) =>
    void run(async () => {
      await kitchenService.setPaused(paused);
      setData((current) => (current ? { ...current, paused } : current));
    });
  const create = () => router.push((selected && selected >= data.today ? `/(kitchen)/kitchen-day?date=${selected}` : "/(kitchen)/kitchen-day") as never);

  return (
    <SetupScreen title={TITLE} subtitle={SUBTITLE} tab={tab} onBack={back} action={cookingDays ? "Create cooking day" : undefined} onAction={create} busy={busy} error={cookingDays ? error : null}>
      {!cookingDays && error ? <Notice tone="bad">{error}</Notice> : null}
      {data.paused ? <Notice tone="wait" title="New orders are paused" action="Take orders again" onAction={() => pause(false)}>Orders already confirmed still need fulfilling. Your foodstuffs still sell.</Notice> : null}
      <MonthGrid
        month={month}
        onMonth={(next) => {
          setMonth(next);
          setSelected(null);
        }}
        selected={selected}
        onSelect={choose}
        today={data.today}
        locale={locale}
        allowPast
        look={look}
      />
      <View style={styles.legend}>
        {cookingDays ? <Legend color={OPEN_COLOR} text="Taking orders" /> : null}
        {cookingDays ? <Legend color={DRAFT_COLOR} text="Draft or closed" /> : null}
        {data.dates.some(isBooked) ? <Legend color={BOOKED_COLOR} text="Booking or event" /> : null}
        <Text style={styles.small}>Numbers are portions ordered</Text>
      </View>

      {day ? (
        <>
          <Heading>{shortDay(day.date, locale)}</Heading>
          <Hint>{day.closed && day.orders === 0 ? "You're not cooking on this day." : `${day.orders} ${day.orders === 1 ? "order" : "orders"}, ${day.portions}${day.limit ? ` of ${day.limit}` : ""} portions`}</Hint>
          {day.cookingDays.map((cooking) => (
            <TouchableOpacity key={cooking.id} accessibilityRole="button" activeOpacity={0.85} onPress={() => router.push(`/(kitchen)/kitchen-day?id=${encodeURIComponent(cooking.id)}` as never)} style={styles.cooking}>
              <View style={styles.flex}>
                <Text style={styles.cookingTitle}>{cooking.name ?? "Cooking day"}</Text>
                <Text style={styles.small}>{day.closed && cooking.status === "OPEN" ? STATUS.CLOSED : STATUS[cooking.status]}</Text>
                {cooking.points?.map((point) => <Text key={point.name + point.from} style={styles.small}>{`Collection at ${point.name}, ${point.from} to ${point.to}`}</Text>)}
              </View>
              <Ionicons name="chevron-forward" size={18} color="#5F6B66" />
            </TouchableOpacity>
          ))}
          {(day.bookings ?? []).map((entry) => <Entry key={entry.id} title={entry.title} body={`${entry.kind === "PRIVATE_CHEF" ? "Chef visit" : "Party order"} at ${entry.from}, ${entry.guests} guests`} onPress={() => router.push(`/(kitchen)/kitchen-booking?id=${encodeURIComponent(entry.id)}` as never)} />)}
          {(day.events ?? []).map((entry) => <Entry key={entry.id} title={entry.title} body={`Dining event at ${entry.from}, ${entry.seats} seats`} onPress={() => router.push(`/(kitchen)/kitchen-event-date?id=${encodeURIComponent(entry.id)}` as never)} />)}
          {day.orders > 0 ? <LinkButton title="See orders and what to cook" onPress={() => router.push(`/(kitchen)/kitchen-prep?date=${day.date}` as never)} /> : null}
          {day.date >= data.today ? (
            <Card>
              <Tick label="Day off: take no new orders" on={day.closed} onChange={(closed) => setDate(day.date, closed, closed ? null : day.ownLimit)} />
              {day.closed && day.orders > 0 ? <Notice tone="bad" title="You still have orders for this day" action="Refund or offer a new date" onAction={() => router.push(`/(kitchen)/kitchen-change?date=${day.date}` as never)}>A day off only stops new orders.</Notice> : null}
              {day.closed ? null : (
                <>
                  <TextField label="Most portions, only for this day" value={limit} onChange={setLimit} keyboardType="number-pad" placeholder="Your usual limit" maxLength={6} />
                  <AddButton title="Save this limit" onPress={() => saveLimit(day.date)} />
                </>
              )}
            </Card>
          ) : null}
        </>
      ) : (
        <Hint>{empty ? "Your calendar is clear. Add the days you want to cook." : "Tap a day to see its orders, take it off or change its limit."}</Hint>
      )}
      {data.paused ? null : <LinkButton title="Pause kitchen" onPress={() => pause(true)} />}
    </SetupScreen>
  );
}

function Entry({ title, body, onPress }: { title: string; body: string; onPress: () => void }) {
  return (
    <TouchableOpacity accessibilityRole="button" activeOpacity={0.85} onPress={onPress} style={styles.cooking}>
      <View style={styles.flex}>
        <Text style={styles.cookingTitle}>{title}</Text>
        <Text style={styles.small}>{body}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color="#5F6B66" />
    </TouchableOpacity>
  );
}

function Legend({ color, text }: { color: string; text: string }) {
  return (
    <View style={styles.legendRow}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={styles.small}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  legend: { flexDirection: "row", flexWrap: "wrap", gap: 14 },
  legendRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  small: { color: "#5F6B66", fontFamily: "Outfit-Regular", fontSize: 12 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  cooking: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 60, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 14, borderWidth: 1, borderColor: "#E2E9E5", backgroundColor: "#FFFFFF" },
  cookingTitle: { color: "#1F2A26", fontFamily: "Manrope-SemiBold", fontSize: 15 },
});
