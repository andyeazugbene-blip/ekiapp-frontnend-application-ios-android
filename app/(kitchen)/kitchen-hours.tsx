import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";

import { Row } from "../../components/home-cook/KitchenRows";
import { AddButton, Card, Tick, TimeStepper, WindowsEditor, draftWindows, type WindowDraft } from "../../components/home-cook/KitchenInputs";
import { Chips, ChoiceCard, FieldTitle, Heading, Hint, LinkButton, SetupScreen, TextField } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { homeCookService, type HomeCookState } from "../../services/homeCookService";
import { WEEKDAYS, fromCents, kitchenService, moneySign, newId, toCents, toCount, type Schedule } from "../../services/kitchenService";
import { classifyFailure } from "../../utils/disputeHelpers";
import { flip } from "../../utils/mealDraft";

interface AreaDraft {
  key: string;
  name: string;
  postcodes: string;
  fee: string;
  min: string;
  /** Empty: every day. */
  days: string[];
  orderBy: string | null;
}
const NOTICE = [
  { value: "0", label: "Same day" },
  { value: "24", label: "1 day" },
  { value: "48", label: "2 days" },
  { value: "72", label: "3 days" },
  { value: "168", label: "1 week" },
];
const AHEAD = [
  { value: "14", label: "2 weeks" },
  { value: "30", label: "1 month" },
  { value: "60", label: "2 months" },
  { value: "90", label: "3 months" },
];
/** Adds the saved value to the list when it isn't one of the usual choices. */
const withSaved = (options: { value: string; label: string }[], value: string, unit: string) =>
  options.some((option) => option.value === value) ? options : [...options, { value, label: `${value} ${unit}` }];
const TITLE = "Collection and delivery";

/** O06: collection, local delivery, times and the daily limit. */
export default function KitchenHoursScreen() {
  const router = useRouter();
  const [kitchen, setKitchen] = useState<HomeCookState | null>(null);
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [collection, setCollection] = useState(false);
  const [delivery, setDelivery] = useState(false);
  const [area, setArea] = useState("");
  const [address, setAddress] = useState("");
  const [note, setNote] = useState("");
  const [areas, setAreas] = useState<AreaDraft[]>([]);
  const [weekdays, setWeekdays] = useState<string[]>([]);
  const [windows, setWindows] = useState<WindowDraft[]>([]);
  const [notice, setNotice] = useState("48");
  const [ahead, setAhead] = useState("30");
  const [limit, setLimit] = useState("");

  const load = useCallback(async () => {
    setFailure(null);
    try {
      const [state, saved] = await Promise.all([homeCookService.state(), kitchenService.schedule()]);
      setCollection(saved.collectionOn);
      setDelivery(saved.deliveryOn);
      setArea(saved.collectionArea ?? "");
      setAddress(saved.collectionAddress ?? "");
      setNote(saved.collectionNote ?? "");
      setAreas(saved.areas.map((entry) => ({ key: newId(), name: entry.name, postcodes: entry.postcodes.join(", "), fee: fromCents(entry.feeInCents), min: entry.minOrderInCents ? fromCents(entry.minOrderInCents) : "", days: (entry.weekdays ?? []).map(String), orderBy: entry.orderByTime ?? null })));
      setWeekdays(saved.weekdays.map(String));
      setWindows(draftWindows(saved.windows));
      setNotice(String(saved.noticeHours));
      setAhead(String(saved.horizonDays));
      setLimit(saved.dailyPortions ? String(saved.dailyPortions) : "");
      setKitchen(state);
      setSchedule(saved);
    } catch (err) {
      setFailure(err);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => setError(null), [collection, delivery, area, address, areas, weekdays, windows, limit]);

  const back = () => (router.canGoBack() ? router.back() : router.replace("/(vendor-onboarding)/kitchen-setup" as never));
  if (failure) return <SetupScreen title={TITLE} onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!kitchen?.place || !schedule) return <SetupScreen title={TITLE} onBack={back}><LoadingState label="Loading..." /></SetupScreen>;

  const { words } = kitchen.place;
  // "postcode" reads better in the middle of a sentence, but ZIP code and Eircode keep their capitals.
  const codeInText = /^(ZIP|Eir)/.test(words.postcode) ? words.postcode : words.postcode.toLowerCase();
  const symbol = moneySign(schedule.currency);
  const regular = kitchen.kitchen?.methods.some((method) => method === "MADE_TO_ORDER" || method === "READY_MADE") ?? false;
  const addArea = () => setAreas((all) => [...all, { key: newId(), name: "", postcodes: "", fee: "", min: "", days: [], orderBy: null }]);
  const setOne = (key: string, change: Partial<AreaDraft>) => setAreas((all) => all.map((entry) => (entry.key === key ? { ...entry, ...change } : entry)));

  const problem = (): string | null => {
    if (!collection && !delivery) return `Choose ${words.collection.toLowerCase()}, delivery or both.`;
    if (collection && !area.trim()) return "Add the area buyers collect from.";
    if (collection && !address.trim()) return "Add the full address. Buyers see it only after they pay.";
    if (delivery && areas.length === 0) return "Add an area you deliver to.";
    for (const entry of delivery ? areas : []) {
      const name = entry.name.trim();
      if (!name) return "Give each delivery area a name.";
      if (!entry.postcodes.trim()) return `Add the ${codeInText}s you deliver to in ${name}.`;
      if (toCents(entry.fee || "0") === null) return `Check the delivery fee for ${name}.`;
      if (toCents(entry.min || "0") === null) return `Check the smallest order for ${name}.`;
    }
    if (regular && weekdays.length === 0) return "Choose the days you hand food over.";
    if (regular && windows.length === 0) return "Add a time.";
    if (windows.some((window) => window.to <= window.from)) return "Each end time must be after its start time.";
    if (limit.trim() && !toCount(limit)) return "Check your daily limit.";
    return null;
  };
  const save = async () => {
    const stop = problem();
    if (stop) return setError(stop);
    setBusy(true);
    try {
      await kitchenService.saveSchedule({
        collectionOn: collection,
        deliveryOn: delivery,
        collectionArea: area.trim() || null,
        collectionAddress: address.trim() || null,
        collectionNote: note.trim() || null,
        areas: areas
          .filter((entry) => entry.name.trim() && entry.postcodes.trim())
          .map((entry) => ({
            name: entry.name.trim(),
            postcodes: entry.postcodes.split(/[,\n]/).map((code) => code.trim()).filter(Boolean),
            feeInCents: toCents(entry.fee || "0") ?? 0,
            minOrderInCents: toCents(entry.min || "0") ?? 0,
            weekdays: entry.days.map(Number),
            orderByTime: entry.orderBy,
          })),
        weekdays: weekdays.map(Number),
        windows: windows.map((window) => ({ from: window.from, to: window.to, maxOrders: toCount(window.maxOrders) })),
        noticeHours: Number(notice),
        horizonDays: Number(ahead),
        dailyPortions: toCount(limit),
      });
      back();
    } catch (err) {
      setError(err instanceof Error ? err.message : "We couldn't save this. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <SetupScreen title={TITLE} onBack={back} action="Save" onAction={() => void save()} busy={busy} error={error}>
      <Heading>How will buyers get their food?</Heading>
      <Hint>Where can buyers find or receive your offering? Choose the places you can currently serve. You can add more later.</Hint>
      <Hint>Choose what you offer.</Hint>
      <ChoiceCard multiple icon="storefront-outline" title={words.collection} body="Buyers come to you. They see your area only. The exact address is shared after they pay." selected={collection} onPress={() => setCollection(!collection)} />
      {collection ? (
        <Card>
          <TextField label="Area buyers see before they order" value={area} onChange={setArea} placeholder="Leeds city centre" maxLength={80} />
          <TextField label="Full address" value={address} onChange={setAddress} placeholder={`House number, street, ${codeInText}`} maxLength={300} multiline hint="Private. Buyers see it only after they pay." />
          <TextField label="Note for buyers (optional)" value={note} onChange={setNote} placeholder="Ring the side bell" maxLength={300} />
        </Card>
      ) : null}

      <ChoiceCard
        multiple
        icon="bicycle-outline"
        title="Local delivery"
        body="You or a driver bring the food."
        selected={delivery}
        onPress={() => {
          if (!delivery && areas.length === 0) addArea();
          setDelivery(!delivery);
        }}
      />
      {delivery ? (
        <View style={styles.stack}>
          {areas.map((entry) => (
            <Card key={entry.key}>
              <TextField label="Area name" value={entry.name} onChange={(name) => setOne(entry.key, { name })} placeholder="Central Leeds" maxLength={60} />
              <TextField label={`${words.postcode}s you deliver to`} value={entry.postcodes} onChange={(postcodes) => setOne(entry.key, { postcodes })} placeholder={kitchen.kitchen?.countryCode === "GB" ? "LS1, LS2, LS6" : undefined} autoCapitalize="characters" hint="Put a comma between each one." />
              <View style={styles.row}>
                <View style={styles.flex}><TextField label={`Delivery fee (${symbol})`} value={entry.fee} onChange={(fee) => setOne(entry.key, { fee })} keyboardType="decimal-pad" placeholder="0" /></View>
                <View style={styles.flex}><TextField label={`Smallest order (${symbol})`} value={entry.min} onChange={(min) => setOne(entry.key, { min })} keyboardType="decimal-pad" placeholder="None" /></View>
              </View>
              <FieldTitle>Days you deliver here</FieldTitle>
              <Chips label={`Delivery days for ${entry.name.trim() || "this area"}`} options={WEEKDAYS} selected={entry.days} onToggle={(day) => setOne(entry.key, { days: flip(entry.days, day) })} />
              <Hint>Choose none to deliver on every day you're open.</Hint>
              <Tick label="Stop same-day orders at a set time" on={entry.orderBy !== null} onChange={(on) => setOne(entry.key, { orderBy: on ? "12:00" : null })} />
              {entry.orderBy !== null ? <View style={styles.time}><TimeStepper label="Cut-off time" value={entry.orderBy} onChange={(orderBy) => setOne(entry.key, { orderBy })} /></View> : null}
              {areas.length > 1 ? <LinkButton title={`Remove ${entry.name.trim() || "this area"}`} onPress={() => setAreas((all) => all.filter((other) => other.key !== entry.key))} /> : null}
            </Card>
          ))}
          <AddButton title="Add another area" onPress={addArea} />
        </View>
      ) : null}

      {kitchen.kitchen?.methods.includes("READY_MADE") && kitchen.place.mealCourier && schedule.saved ? (
        <Row icon="cube-outline" title="Courier for chilled or frozen meals" lines={["Send further than you deliver"]} onPress={() => router.push("/(kitchen)/kitchen-courier" as never)} />
      ) : null}

      {regular ? (
        <>
          <Heading>When can buyers get their food?</Heading>
          <FieldTitle>Days</FieldTitle>
          <Chips label="Days" options={WEEKDAYS} selected={weekdays} onToggle={(value) => setWeekdays((all) => flip(all, value))} />
          <FieldTitle>Times</FieldTitle>
          <WindowsEditor windows={windows} onChange={setWindows} />
          <FieldTitle>How much notice do you need?</FieldTitle>
          <Chips label="Notice" options={withSaved(NOTICE, notice, "hours")} selected={[notice]} onToggle={setNotice} />
          <FieldTitle>How far ahead can people order?</FieldTitle>
          <Chips label="How far ahead" options={withSaved(AHEAD, ahead, "days")} selected={[ahead]} onToggle={setAhead} />
        </>
      ) : (
        <Hint>You set the times for each cooking day in your calendar.</Hint>
      )}

      <Heading>Your daily limit</Heading>
      <TextField label="Most portions you can cook in a day" value={limit} onChange={setLimit} keyboardType="number-pad" placeholder="No limit" maxLength={6} hint="We stop orders when you reach this, whichever way you sell." />
    </SetupScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  stack: { gap: 12 },
  row: { flexDirection: "row", gap: 10 },
  time: { maxWidth: 220 },
});
