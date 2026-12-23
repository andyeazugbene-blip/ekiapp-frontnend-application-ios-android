import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";

import { AskFirst } from "../../components/home-cook/KitchenRows";
import { Card, Tick, TimeStepper } from "../../components/home-cook/KitchenInputs";
import { Chips, FieldTitle, Heading, Hint, LinkButton, Notice, SetupScreen, TextField } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { courierService, type CourierSettings } from "../../services/courierService";
import { WEEKDAYS, fromCents, moneySign, toCents } from "../../services/kitchenService";
import { reasonOf } from "../../services/kitchenToolsService";
import { classifyFailure } from "../../utils/disputeHelpers";
import { flip } from "../../utils/mealDraft";

const TITLE = "Send your meals further";
const PACKAGING = [
  { value: "INSULATED_BOX", label: "Insulated box" },
  { value: "ICE_PACKS", label: "Ice packs" },
  { value: "FROZEN_SOLID", label: "Frozen solid" },
];
const JOURNEY = [{ value: "1", label: "Next day" }, { value: "2", label: "2 days" }];
const CUTOFF = [{ value: "0", label: "Same day" }, { value: "1", label: "Day before" }, { value: "2", label: "2 days before" }, { value: "3", label: "3 days before" }];
const AREAS = [{ value: "ALL", label: "Whole country" }, { value: "SOME", label: "Some areas" }];
const PRICES = [{ value: "FIXED", label: "Fixed" }, { value: "WEIGHT", label: "By weight" }];
/** Couriers don't collect on Sundays, and food sent on the other days would wait in a depot. */
const weekendDays = (journey: number): string[] => (journey === 1 ? ["6", "0"] : ["5", "6", "0"]);
const listOf = (text: string) => text.split(/[,\n]/).map((code) => code.trim()).filter(Boolean);
const kilos = (grams: number | null) => (grams === null ? "" : String(grams / 1000));
/** "0.6" kilograms as whole grams, or null when it isn't a weight. */
function toGrams(text: string): number | null {
  const value = Number(text.trim().replace(",", "."));
  return text.trim() && Number.isFinite(value) && value > 0 ? Math.round(value * 1000) : null;
}

/** F01. Chilled and frozen ready-made meals, sent by a courier the cook books. */
export default function KitchenCourierScreen() {
  const router = useRouter();
  const [settings, setSettings] = useState<CourierSettings | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [stopping, setStopping] = useState(false);

  const [meals, setMeals] = useState<Record<string, string>>({});
  const [packaging, setPackaging] = useState<string[]>([]);
  const [safe, setSafe] = useState(false);
  const [journey, setJourney] = useState("1");
  const [days, setDays] = useState<string[]>([]);
  const [cutoffDays, setCutoffDays] = useState("1");
  const [cutoffTime, setCutoffTime] = useState("12:00");
  const [where, setWhere] = useState("ALL");
  const [only, setOnly] = useState("");
  const [never, setNever] = useState("");
  const [carrier, setCarrier] = useState("");
  const [pricing, setPricing] = useState("FIXED");
  const [fee, setFee] = useState("");
  const [perKg, setPerKg] = useState("");
  const [box, setBox] = useState("");
  const [minimum, setMinimum] = useState("");
  const [heaviest, setHeaviest] = useState("5");

  const load = useCallback(async () => {
    setFailure(null);
    try {
      const saved = await courierService.get();
      setMeals(Object.fromEntries(saved.meals.filter((meal) => meal.courierGrams !== null).map((meal) => [meal.id, kilos(meal.courierGrams)])));
      setPackaging(saved.packaging);
      setJourney(String(saved.transitDays));
      setDays(saved.sendDays.map(String));
      setCutoffDays(String(saved.cutoffDays));
      setCutoffTime(saved.cutoffTime);
      setWhere(saved.postcodes.length > 0 ? "SOME" : "ALL");
      setOnly(saved.postcodes.join(", "));
      setNever(saved.notPostcodes.join(", "));
      setCarrier(saved.carrier);
      setPricing(saved.perKgInCents > 0 ? "WEIGHT" : "FIXED");
      setFee(saved.feeInCents === null ? "" : fromCents(saved.feeInCents));
      setPerKg(saved.perKgInCents ? fromCents(saved.perKgInCents) : "");
      setBox(saved.packagingFeeInCents ? fromCents(saved.packagingFeeInCents) : "");
      setMinimum(saved.minOrderInCents ? fromCents(saved.minOrderInCents) : "");
      setHeaviest(kilos(saved.maxGrams));
      setSettings(saved);
    } catch (err) {
      setFailure(err);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => setError(null), [meals, packaging, safe, days, where, only, carrier, fee, perKg, heaviest]);

  const back = () => (router.canGoBack() ? router.back() : router.replace("/(kitchen)/kitchen-hours" as never));
  if (failure) return <SetupScreen title={TITLE} onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!settings) return <SetupScreen title={TITLE} onBack={back}><LoadingState label="Loading..." /></SetupScreen>;
  if (!settings.allowed) return <SetupScreen title={TITLE} onBack={back}><Notice tone="info" title="Not open to you yet">{settings.reason ?? ""}</Notice></SetupScreen>;

  const symbol = moneySign(settings.currency);
  const blocked = weekendDays(Number(journey));
  const sendDays = days.filter((day) => !blocked.includes(day));
  const cold = settings.meals.filter((meal) => meal.canSend);

  const problem = (): string | null => {
    const chosen = Object.entries(meals);
    if (chosen.length === 0) return "Choose at least one meal to send.";
    for (const [id, weight] of chosen) if (toGrams(weight) === null) return `Add the packed weight of ${cold.find((meal) => meal.id === id)?.title ?? "each meal"}.`;
    if (packaging.length === 0) return "Choose how you keep the food cold.";
    if (!safe) return "Tick the box once you've tested your packaging.";
    if (sendDays.length === 0) return "Choose the days you send parcels.";
    if (where === "SOME" && listOf(only).length === 0) return "Add the postcodes you send to.";
    if (!carrier.trim()) return "Add the courier you use.";
    if (toCents(fee) === null) return "Add the delivery price. Use 0 if it's free.";
    if (pricing === "WEIGHT" && toCents(perKg) === null) return "Add the price for each extra kilogram.";
    if (toCents(box || "0") === null) return "Check the packaging price.";
    if (toCents(minimum || "0") === null) return "Check the smallest order.";
    if (toGrams(heaviest) === null) return "Add the heaviest parcel you send.";
    return null;
  };
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
      back();
    } catch (err) {
      setError(reasonOf(err, "We couldn't save this. Try again."));
    } finally {
      setBusy(false);
    }
  };
  const save = () => {
    const stop = problem();
    if (stop) return setError(stop);
    void run(() => courierService.save({
      active: true, safe, packaging, carrier: carrier.trim(), sendDays: sendDays.map(Number), transitDays: Number(journey), cutoffDays: Number(cutoffDays), cutoffTime,
      postcodes: where === "SOME" ? listOf(only) : [], notPostcodes: listOf(never),
      feeInCents: toCents(fee) ?? 0, perKgInCents: pricing === "WEIGHT" ? toCents(perKg) ?? 0 : 0, packagingFeeInCents: toCents(box || "0") ?? 0, minOrderInCents: toCents(minimum || "0") ?? 0, maxGrams: toGrams(heaviest) ?? 0,
      meals: cold.map((meal) => ({ id: meal.id, courierGrams: meal.id in meals ? toGrams(meals[meal.id]) : null })),
    }));
  };
  const toggleMeal = (id: string) => setMeals((all) => {
    const { [id]: chosen, ...rest } = all;
    return chosen === undefined ? { ...all, [id]: "" } : rest;
  });

  if (cold.length === 0) {
    return (
      <SetupScreen title={TITLE} onBack={back}>
        <Notice tone="info" title="Add a chilled or frozen meal first" action="Add a meal" onAction={() => router.push("/(kitchen)/kitchen-meal" as never)}>Only ready-made meals that are chilled or frozen can go by courier.</Notice>
      </SetupScreen>
    );
  }

  return (
    <SetupScreen title={TITLE} onBack={back} action="Save courier settings" onAction={save} busy={busy && !stopping} error={stopping ? null : error}>
      <Heading>Which meals do you send?</Heading>
      <Card>
        {cold.map((meal) => (
          <View key={meal.id}>
            <Tick label={`${meal.title} (${meal.storage === "FROZEN" ? "frozen" : "chilled"})`} on={meal.id in meals} onChange={() => toggleMeal(meal.id)} />
            {meal.id in meals ? <TextField label="Packed weight of one portion (kg)" value={meals[meal.id]} onChange={(weight) => setMeals((all) => ({ ...all, [meal.id]: weight }))} keyboardType="decimal-pad" placeholder="0.6" /> : null}
          </View>
        ))}
      </Card>

      <Heading>Packaging</Heading>
      <Chips label="Packaging" options={PACKAGING} selected={packaging} onToggle={(value) => setPackaging((all) => flip(all, value))} />
      <Hint>Keep food at a safe temperature for the whole journey.</Hint>
      <Tick label="I've tested this packaging. The food stays cold for the whole journey." on={safe} onChange={setSafe} />

      <Heading>Delivery days</Heading>
      <FieldTitle>How long does the courier take?</FieldTitle>
      <Chips label="Journey" options={JOURNEY} selected={[journey]} onToggle={setJourney} />
      <FieldTitle>Days you send parcels</FieldTitle>
      <Chips label="Sending days" options={WEEKDAYS.filter((day) => !blocked.includes(day.value))} selected={sendDays} onToggle={(value) => setDays((all) => flip(all, value))} />
      <Hint>Avoid days when meals would sit in a depot over the weekend.</Hint>
      <FieldTitle>Last time to order</FieldTitle>
      <Chips label="Order by" options={CUTOFF} selected={[cutoffDays]} onToggle={setCutoffDays} />
      <View style={styles.time}><TimeStepper label="Time" value={cutoffTime} onChange={setCutoffTime} /></View>

      <Heading>Areas you send to</Heading>
      <Chips label="Areas" options={AREAS} selected={[where]} onToggle={setWhere} />
      {where === "SOME" ? <TextField label="Postcodes you send to" value={only} onChange={setOnly} placeholder="M, L, LS, SE15" autoCapitalize="characters" hint="Put a comma between each one. Letters alone cover the whole area." /> : null}
      <TextField label="Postcodes you don't send to (optional)" value={never} onChange={setNever} autoCapitalize="characters" multiline hint="Couriers usually take longer to reach islands and remote places." />

      <Heading>Delivery price</Heading>
      <TextField label="Courier you use" value={carrier} onChange={setCarrier} placeholder="DPD" maxLength={60} />
      <Chips label="Pricing" options={PRICES} selected={[pricing]} onToggle={setPricing} />
      <View style={styles.row}>
        <View style={styles.flex}><TextField label={pricing === "WEIGHT" ? `First kg (${symbol})` : `Price (${symbol})`} value={fee} onChange={setFee} keyboardType="decimal-pad" placeholder="9.95" /></View>
        {pricing === "WEIGHT" ? <View style={styles.flex}><TextField label={`Each extra kg (${symbol})`} value={perKg} onChange={setPerKg} keyboardType="decimal-pad" placeholder="1.50" /></View> : null}
      </View>
      <View style={styles.row}>
        <View style={styles.flex}><TextField label={`Packaging (${symbol})`} value={box} onChange={setBox} keyboardType="decimal-pad" placeholder="0" /></View>
        <View style={styles.flex}><TextField label={`Smallest order (${symbol})`} value={minimum} onChange={setMinimum} keyboardType="decimal-pad" placeholder="None" /></View>
      </View>
      <TextField label="Heaviest parcel (kg)" value={heaviest} onChange={setHeaviest} keyboardType="decimal-pad" hint="Buyers can't order more than this in one parcel." />

      {settings.active ? (
        stopping
          ? <AskFirst question="Stop sending meals by courier?" body={error ?? "Buyers can't choose it any more. Orders you already have stay as they are."} yes="Stop" busy={busy} onYes={() => void run(() => courierService.stop())} onNo={() => setStopping(false)} />
          : <LinkButton title="Stop sending by courier" onPress={() => setStopping(true)} />
      ) : null}
    </SetupScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: "row", gap: 10 },
  time: { maxWidth: 220 },
});
