import React, { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";

import { useAllowancePrompt } from "../../components/home-cook/AllowancePrompt";
import { AddButton, Card, MonthGrid, TimeStepper, WindowsEditor, draftWindows, type WindowDraft } from "../../components/home-cook/KitchenInputs";
import { AskFirst, Row } from "../../components/home-cook/KitchenRows";
import { Chips, ChoiceCard, FieldTitle, Heading, Hint, LinkButton, Notice, SetupScreen, TextField } from "../../components/home-cook/SetupUI";
import { useUnsaved } from "../../components/home-cook/Unsaved";
import { ProfitCalculator } from "../../components/home-cook/ProfitCalculator";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { homeCookService, type HomeCookState } from "../../services/homeCookService";
import { addDays, kitchenService, shortDay, toCount, type CookingDay, type Meal, type Schedule } from "../../services/kitchenService";
import { classifyFailure } from "../../utils/disputeHelpers";
import { PUBLIC_DOMAIN } from "../../utils/shareLinks";

const LOOK = { DRAFT: "Draft", OPEN: "Taking orders", CLOSED: "Not taking orders", CANCELLED: "Cancelled" } as const;
const DEADLINES = [
  { value: "0", label: "Same day" },
  { value: "1", label: "Day before" },
  { value: "2", label: "2 days before" },
  { value: "3", label: "3 days before" },
];

/** S04: one day of cooking, with its own menu, limit and deadline. */
export default function KitchenDayScreen() {
  const router = useRouter();
  const allowance = useAllowancePrompt();
  const params = useLocalSearchParams<{ id?: string; date?: string; meal?: string; min?: string; repost?: string }>();
  const [kitchen, setKitchen] = useState<HomeCookState | null>(null);
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [menu, setMenu] = useState<Meal[]>([]);
  const [saved, setSaved] = useState<CookingDay | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copying, setCopying] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [date, setDate] = useState<string | null>(null);
  const [month, setMonth] = useState("");
  const [name, setName] = useState("");
  const [daysBefore, setDaysBefore] = useState("1");
  const [deadlineTime, setDeadlineTime] = useState("20:00");
  const [limit, setLimit] = useState("");
  const [minimum, setMinimum] = useState("");
  const [windows, setWindows] = useState<WindowDraft[]>([]);
  const [collection, setCollection] = useState(false);
  const [delivery, setDelivery] = useState(false);
  /** Meal id to its own limit, as typed. */
  const [picked, setPicked] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setFailure(null);
    try {
      const [state, hours, meals, day] = await Promise.all([homeCookService.state(), kitchenService.schedule(), kitchenService.meals(), params.id ? kitchenService.cookingDay(params.id) : null]);
      setMenu(meals.items);
      if (day) {
        setSaved(day);
        setDate(day.date);
        setMonth(day.date.slice(0, 7));
        setName(day.name ?? "");
        setDaysBefore(String(Math.round((Date.parse(day.date) - Date.parse(day.orderByDate)) / 86_400_000)));
        setDeadlineTime(day.orderByTime);
        setLimit(day.maxPortions ? String(day.maxPortions) : "");
        setMinimum(day.minPortions ? String(day.minPortions) : "");
        setWindows(draftWindows(day.windows));
        setCollection(day.collection);
        setDelivery(day.delivery);
        setPicked(Object.fromEntries(day.meals.map((meal) => [meal.mealId, meal.maxPortions ? String(meal.maxPortions) : ""])));
      } else {
        const start = params.date && params.date >= hours.today ? params.date : null;
        setDate(start);
        setMonth((start ?? hours.today).slice(0, 7));
        setWindows(draftWindows(hours.windows.length ? hours.windows : [{ from: "16:00", to: "18:00", maxOrders: null }]));
        setCollection(hours.collectionOn);
        setDelivery(hours.deliveryOn);
        // From an idea on "What buyers want": the meal and minimum are filled in, and stay editable.
        if (params.meal && meals.items.some((meal) => meal.id === params.meal)) setPicked({ [params.meal]: "" });
        if (params.min && /^\d{1,3}$/.test(params.min)) setMinimum(params.min);
      }
      setKitchen(state);
      setSchedule(hours);
      unsaved.loaded(true);
    } catch (err) {
      setFailure(err);
    }
  }, [params.id, params.date, params.meal, params.min]);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => setError(null), [date, daysBefore, deadlineTime, limit, minimum, windows, collection, delivery, picked]);

  // Places are added on their own screen, so only they are read again on the way back. What was typed here stays.
  const left = useRef(false);
  useFocusEffect(useCallback(() => {
    if (left.current && saved) void kitchenService.cookingDay(saved.id).then((day) => setSaved((current) => (current ? { ...current, points: day.points } : current)), () => undefined);
    left.current = true;
  }, [saved?.id]));

  const back = () => (router.canGoBack() ? router.back() : router.replace("/(kitchen)/kitchen-calendar" as never));
  const heading = params.id ? "Your cooking day" : "Create a cooking day";
  const unsaved = useUnsaved([date, name, daysBefore, deadlineTime, limit, minimum, windows, collection, delivery, picked]);
  if (failure) return <SetupScreen title={heading} onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!kitchen?.place || !schedule) return <SetupScreen title={heading} onBack={back}><LoadingState label="Loading..." /></SetupScreen>;

  const { dateLocale, words } = kitchen.place;
  const choices = menu.filter((meal) => meal.soldBy.includes("COOKING_DAY") || picked[meal.id] !== undefined);
  const ordered = saved?.portions ?? 0;
  const status = saved?.status ?? "DRAFT";

  const points = saved?.points ?? [];
  const elsewhere = points.some((point) => point.status === "OPEN");
  const problem = (draft = false): string | null => {
    if (!date) return "Choose a date.";
    if (Object.keys(picked).length === 0) return "Choose at least one meal.";
    if (windows.length === 0 && !elsewhere && !draft) return "Add a time.";
    if (windows.some((window) => window.to <= window.from)) return "Each end time must be after its start time.";
    if (!collection && !delivery && !elsewhere && !draft) return `Choose ${words.collection.toLowerCase()}, delivery or both.`;
    if (limit.trim() && !toCount(limit)) return "Check the most portions for the day.";
    if (minimum.trim() && !toCount(minimum)) return "Check the fewest portions worth cooking.";
    if (toCount(minimum) && toCount(limit) && toCount(minimum)! > toCount(limit)!) return "The fewest portions can't be more than the most portions.";
    if (Object.values(picked).some((value) => value.trim() && !toCount(value))) return "Check the limit for each meal.";
    return null;
  };
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (err) {
      if (allowance.caught(err)) return;
      setError(err instanceof Error ? err.message : "We couldn't save this cooking day. Try again.");
    } finally {
      setBusy(false);
    }
  };
  /** Saves first, because a place belongs to a cooking day that exists. */
  const openPoint = (id?: string) => {
    const open = (dayId: string) => router.push(`/(kitchen)/kitchen-point?day=${encodeURIComponent(dayId)}${id ? `&id=${encodeURIComponent(id)}` : ""}` as never);
    if (saved && (id || status !== "DRAFT")) return open(saved.id);
    save(false, open);
  };
  const save = (publish: boolean, next?: (dayId: string) => void) => {
    const stop = problem(Boolean(next));
    if (stop || !date) return setError(stop);
    void run(async () => {
      const day = await kitchenService.saveCookingDay(saved?.id ?? null, {
        date,
        name: name.trim(),
        orderByDate: addDays(date, -Number(daysBefore)),
        orderByTime: deadlineTime,
        maxPortions: toCount(limit),
        minPortions: toCount(minimum),
        windows: windows.map((window) => ({ from: window.from, to: window.to, maxOrders: toCount(window.maxOrders) })),
        collection,
        delivery,
        meals: Object.entries(picked).map(([mealId, value]) => ({ mealId, maxPortions: toCount(value) })),
      });
      // Kept even if publishing is refused, so trying again edits this day instead of adding another.
      setSaved(day);
      unsaved.saved();
      if (next) return next(day.id);
      if (publish && day.status !== "OPEN") await kitchenService.setCookingDayStatus(day.id, "OPEN");
      back();
    });
  };
  const change = (next: "OPEN" | "CLOSED") => {
    if (saved) void run(async () => setSaved(await kitchenService.setCookingDayStatus(saved.id, next)));
  };
  const copyTo = (target: string) => {
    if (!saved) return;
    setCopying(false);
    void run(async () => {
      const copy = await kitchenService.duplicateCookingDay(saved.id, target);
      router.replace(`/(kitchen)/kitchen-day?id=${encodeURIComponent(copy.id)}` as never);
    });
  };
  const remove = () => {
    if (!saved) return;
    void run(async () => {
      await kitchenService.deleteCookingDay(saved.id);
      unsaved.saved();
      back();
    });
  };
  const toggleMeal = (id: string) =>
    setPicked((all) => {
      const { [id]: had, ...rest } = all;
      return had === undefined ? { ...all, [id]: "" } : rest;
    });

  if (copying) {
    return (
      <SetupScreen key="copy" title="Duplicate cooking day" subtitle="Choose the new date" onBack={() => setCopying(false)}>
        <Notice tone="info">We copy the menu, limits and times. Orders are not copied.</Notice>
        <MonthGrid month={month} onMonth={setMonth} selected={null} today={schedule.today} locale={dateLocale} onSelect={copyTo} />
      </SetupScreen>
    );
  }

  const shareCard = () => {
    if (!saved || !kitchen.store) return;
    kitchenService.cardShared(saved.id).catch(() => undefined);
    void WebBrowser.openBrowserAsync(`${PUBLIC_DOMAIN}/store/${encodeURIComponent(kitchen.store.slug)}/card/day/${encodeURIComponent(saved.id)}`);
  };

  return (
    <SetupScreen
      key={saved?.id ?? "new"}
      title={heading}
      subtitle={saved ? `${LOOK[status]}${ordered ? ` · ${ordered} portions ordered` : ""}` : undefined}
      onBack={back}
      action={status === "CANCELLED" ? undefined : status === "DRAFT" ? "Publish cooking day" : "Save changes"}
      onAction={() => save(status === "DRAFT")}
      busy={busy}
      error={error}
    >
      {params.repost && saved && kitchen.store ? <Notice tone="info" title="Repost your card?" action="Repost" onAction={shareCard}>{`Your cooking day is now '${params.repost}'. The card you shared still shows the old state.`}</Notice> : null}
      {unsaved.prompt}
      {allowance.prompt}
      {allowance.drafted ? <Notice tone="wait" title="Saved as a draft">It isn't live. Publish it when you have room in your free allowance, or with membership.</Notice> : null}
      {status === "CLOSED" ? <Notice tone="wait" title="Not taking orders" action="Take orders again" onAction={() => change("OPEN")}>The deadline has passed, or you stopped new orders.</Notice> : null}

      <Heading>{date ? `Cooking on ${shortDay(date, dateLocale)}` : "Which day?"}</Heading>
      {ordered > 0 ? (
        <Notice tone="info">People have ordered for this day, so its date stays the same.</Notice>
      ) : (
        <MonthGrid month={month} onMonth={setMonth} selected={date} onSelect={setDate} today={schedule.today} locale={dateLocale} />
      )}
      <TextField label="Cooking day name (optional)" value={name} onChange={setName} placeholder="Jollof Saturday" maxLength={80} />

      <Heading>Meals and portions</Heading>
      {choices.length === 0 ? (
        <Notice tone="wait" title="No meals for cooking days yet" action="Open your menu" onAction={() => router.push("/(kitchen)/kitchen-menu" as never)}>Open a meal and turn on cooking days.</Notice>
      ) : null}
      {choices.map((meal) => {
        const limitText = picked[meal.id];
        return (
          <View key={meal.id} style={styles.stack}>
            <ChoiceCard multiple title={meal.title} body={meal.status === "LIVE" ? undefined : "Not on your menu yet, so buyers won't see it."} selected={limitText !== undefined} onPress={() => toggleMeal(meal.id)} />
            {limitText !== undefined ? <TextField label={`Most portions of ${meal.title}`} value={limitText} onChange={(value) => setPicked((all) => ({ ...all, [meal.id]: value }))} keyboardType="number-pad" placeholder="No limit" maxLength={6} /> : null}
          </View>
        );
      })}
      <TextField label="Most portions for the whole day" value={limit} onChange={setLimit} keyboardType="number-pad" placeholder="No limit" maxLength={6} />
      {saved?.goAhead === false && saved.status === "CANCELLED" ? <Notice tone="bad" title="Not enough orders">This day didn't reach your minimum, so every buyer was refunded in full.</Notice> : saved?.goAhead ? <Notice tone="good" title="Going ahead">Enough orders came in. Cook as planned.</Notice> : (
        <TextField label="Only cook if enough people order: minimum portions (optional)" value={minimum} onChange={setMinimum} keyboardType="number-pad" placeholder="No minimum" maxLength={6} />
      )}
      {saved?.goAhead == null ? (
        <ProfitCalculator
          currency={kitchen.store?.currency ?? "GBP"}
          portions={toCount(limit) ?? null}
          price={choices.filter((meal) => picked[meal.id] !== undefined).flatMap((meal) => meal.sizes.map((size) => size.priceInCents)).sort((a, b) => a - b)[0] ?? null}
          onUseMinimum={(count) => setMinimum(String(count))}
        />
      ) : null}
      {minimum.trim() && saved?.goAhead == null ? <Hint>{`If fewer than ${minimum.trim()} portions are paid for when orders close, the day is cancelled and every buyer is refunded in full. Buyers see how many have been ordered so far.`}</Hint> : null}

      <Heading>When do orders close?</Heading>
      <Card>
        <Chips label="Orders close" options={DEADLINES.some((option) => option.value === daysBefore) ? DEADLINES : [...DEADLINES, { value: daysBefore, label: `${daysBefore} days before` }]} selected={[daysBefore]} onToggle={setDaysBefore} />
        <TimeStepper label="At" value={deadlineTime} onChange={setDeadlineTime} />
        {date ? <Text style={styles.sum}>{`Orders close ${shortDay(addDays(date, -Number(daysBefore)), dateLocale)} at ${deadlineTime}`}</Text> : null}
      </Card>

      <Heading>How will buyers get their food?</Heading>
      {schedule.saved ? null : (
        <Notice tone="wait" title={`Set up ${words.collection.toLowerCase()} or delivery first`} action="Set it up" onAction={() => router.push("/(kitchen)/kitchen-hours" as never)}>Buyers need a way to get their food.</Notice>
      )}
      {schedule.collectionOn ? <ChoiceCard multiple icon="storefront-outline" title={words.collection} body={schedule.collectionArea ?? undefined} selected={collection} onPress={() => setCollection(!collection)} /> : null}
      {schedule.deliveryOn ? <ChoiceCard multiple icon="bicycle-outline" title="Local delivery" body={schedule.areas.map((entry) => entry.name).join(", ")} selected={delivery} onPress={() => setDelivery(!delivery)} /> : null}
      <FieldTitle>Times</FieldTitle>
      <WindowsEditor windows={windows} onChange={setWindows} />

      {status === "CANCELLED" && points.length === 0 ? null : (
        <>
          <Heading>Collection somewhere else</Heading>
          <Hint>Bring many orders to one place, like a church, campus or office. Each person still orders and pays alone.</Hint>
          {points.map((point) => <Row key={point.id} icon="location-outline" title={point.name} lines={[`${point.from} to ${point.to}`]} pill={point.status === "OPEN" ? undefined : { text: point.status === "CLOSED" ? "No new orders" : "Cancelled", tone: "plain" }} onPress={() => openPoint(point.id)} />)}
          {status === "CANCELLED" ? null : <AddButton title="Add a collection point" onPress={() => openPoint()} />}
        </>
      )}

      {status === "DRAFT" ? <LinkButton title="Save draft" onPress={() => save(false)} /> : null}
      {status === "OPEN" ? <LinkButton title="Close orders early" onPress={() => change("CLOSED")} /> : null}
      {saved && status !== "DRAFT" && kitchen.store ? (
        <LinkButton
          title="Share your next cooking day"
          onPress={shareCard}
        />
      ) : null}
      {saved && date && date >= schedule.today && (status === "DRAFT" || status === "OPEN") ? <LinkButton title="Cook this day with another seller" onPress={() => router.push(`/(kitchen)/kitchen-together-invite?day=${encodeURIComponent(saved.id)}` as never)} /> : null}
      {saved ? <LinkButton title="Duplicate cooking day" onPress={() => setCopying(true)} /> : null}
      {saved && status === "DRAFT" && deleting ? <AskFirst question="Delete this draft?" body="Your meals stay on your menu." yes="Delete draft" no="Keep it" busy={busy} onYes={remove} onNo={() => setDeleting(false)} /> : null}
      {saved && status === "DRAFT" && !deleting ? <LinkButton title="Delete this draft" onPress={() => setDeleting(true)} /> : null}
    </SetupScreen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 10 },
  sum: { color: "#076B51", fontFamily: "Manrope-SemiBold", fontSize: 14 },
});
