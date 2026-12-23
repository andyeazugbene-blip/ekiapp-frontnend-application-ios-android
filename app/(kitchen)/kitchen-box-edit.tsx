import React, { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";

import { linesOf, picksOf, useBoxContents } from "../../components/home-cook/BoxContents";
import { Card, Tick, TimeStepper } from "../../components/home-cook/KitchenInputs";
import { Stepper } from "../../components/home-cook/KitchenRows";
import { usableMeals, type MealLine } from "../../components/home-cook/MealLinePicker";
import { Chips, ChoiceCard, Heading, Hint, Notice, SetupScreen, TextField } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { WEEKDAYS, fromCents, kitchenService, money, moneySign, toCents, toCount, type Meal, type Schedule } from "../../services/kitchenService";
import { reasonOf } from "../../services/kitchenToolsService";
import { mealBoxService, type BoxFrequency, type MealBoxDetail } from "../../services/mealBoxService";
import { classifyFailure } from "../../utils/disputeHelpers";

const HOW_OFTEN: { value: BoxFrequency; label: string }[] = [{ value: "WEEKLY", label: "Weekly" }, { value: "TWO_WEEKLY", label: "Every 2 weeks" }, { value: "MONTHLY", label: "Monthly" }];

/** U01: a box buyers get every week or month. */
export default function KitchenBoxEditScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string }>();
  const [saved, setSaved] = useState<MealBoxDetail | null>(null);
  const [meals, setMeals] = useState<Meal[]>([]);
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [fixedMenu, setFixedMenu] = useState(true);
  const [lines, setLines] = useState<MealLine[]>([]);
  const [portions, setPortions] = useState(4);
  const [frequency, setFrequency] = useState<BoxFrequency>("WEEKLY");
  const [price, setPrice] = useState("");
  const [weekdays, setWeekdays] = useState<string[]>([]);
  const [from, setFrom] = useState("17:00");
  const [to, setTo] = useState("19:00");
  const [collectionOn, setCollectionOn] = useState(true);
  const [deliveryOn, setDeliveryOn] = useState(false);
  const [most, setMost] = useState("25");

  const load = useCallback(async () => {
    setFailure(null);
    try {
      const [menu, hours, box] = await Promise.all([kitchenService.meals(), kitchenService.schedule(), params.id ? mealBoxService.get(params.id) : null]);
      const usable = usableMeals(menu.items);
      setMeals(usable);
      if (box) {
        setTitle(box.title);
        setDescription(box.description ?? "");
        setFixedMenu(box.fixedMenu);
        setLines(linesOf(box.picks, usable));
        setPortions(box.portions);
        setFrequency(box.frequency);
        setPrice(fromCents(box.priceInCents));
        setWeekdays(box.weekdays.map(String));
        setFrom(box.fromTime);
        setTo(box.toTime);
        setCollectionOn(box.collectionOn);
        setDeliveryOn(box.deliveryOn);
        setMost(String(box.maxSubscribers));
      } else {
        setCollectionOn(hours.collectionOn);
        setDeliveryOn(!hours.collectionOn && hours.areas.length > 0);
        if (hours.windows[0]) {
          setFrom(hours.windows[0].from);
          setTo(hours.windows[0].to);
        }
      }
      setSaved(box);
      setSchedule(hours);
    } catch (err) {
      setFailure(err);
    }
  }, [params.id]);
  useEffect(() => void load(), [load]);
  useEffect(() => setError(null), [title, fixedMenu, lines, portions, price, weekdays, from, to, collectionOn, deliveryOn, most]);

  const currency = saved?.currency ?? schedule?.currency ?? "GBP";
  const contents = useBoxContents({ meals, currency, lines, onChange: setLines });
  const back = () => (router.canGoBack() ? router.back() : router.replace("/(kitchen)/kitchen-boxes" as never));
  const heading = params.id ? "Change this meal box" : "Create a regular meal box";
  if (failure) return <SetupScreen title={heading} onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!schedule) return <SetupScreen title={heading} onBack={back}><LoadingState label="Loading..." /></SetupScreen>;
  if (contents.picker) return <>{contents.picker}</>;

  const people = (saved?.active ?? 0) + (saved?.paused ?? 0);
  const cents = toCents(price);
  const lost = saved?.fixedMenu ? saved.picks.length - linesOf(saved.picks, meals).length : 0;
  const problem = (): string | null => {
    if (!title.trim()) return "Give the box a name.";
    if (fixedMenu && lines.length === 0) return "Add at least one meal.";
    if (!cents || cents < 100) return `Set a price of ${money(100, currency)} or more.`;
    if (weekdays.length === 0) return "Choose at least one day.";
    if (to <= from) return "The end time must be after the start time.";
    if (!collectionOn && !deliveryOn) return "Choose collection, delivery or both.";
    if (!toCount(most)) return "Say how many people can have this box.";
    return null;
  };
  const save = async () => {
    const stop = problem();
    if (stop) return setError(stop);
    setBusy(true);
    setError(null);
    try {
      const box = await mealBoxService.save(saved?.id ?? null, {
        title: title.trim(), description: description.trim(), fixedMenu, picks: fixedMenu ? picksOf(lines) : [], portions: fixedMenu ? null : portions, frequency, priceInCents: cents!,
        weekdays: weekdays.map(Number), fromTime: from, toTime: to, collectionOn, deliveryOn, maxSubscribers: toCount(most)!,
      });
      if (saved) return back();
      router.replace(`/(kitchen)/kitchen-box?id=${encodeURIComponent(box.id)}` as never);
    } catch (err) {
      setError(reasonOf(err, "We couldn't save this box. Try again."));
    } finally {
      setBusy(false);
    }
  };
  const flip = (day: string) => setWeekdays((all) => (all.includes(day) ? all.filter((entry) => entry !== day) : [...all, day]));

  return (
    <SetupScreen title={heading} subtitle="Buyers get meals from you every week or month. They can skip or cancel any time." onBack={back} action={saved ? "Save changes" : "Save meal box"} onAction={() => void save()} busy={busy} error={error}>
      {people > 0 ? <Notice tone="info" title={`${people} ${people === 1 ? "person has" : "people have"} this box`}>They keep the price they agreed to. If you change what's in it, we email them. How often it comes and the type of menu stay the same.</Notice> : null}
      {lost > 0 ? <Notice tone="wait" title="Check what's in the box">{`${lost === 1 ? "One meal isn't" : `${lost} meals aren't`} on your menu any more.`}</Notice> : null}
      <TextField label="Box name" value={title} onChange={setTitle} placeholder="Weekly soup box" maxLength={80} />
      <TextField label="Tell buyers about it (optional)" value={description} onChange={setDescription} multiline maxLength={600} />

      <Heading>What's in it</Heading>
      {people > 0 ? null : (
        <>
          <ChoiceCard title="Fixed menu" body="The same meals every time." selected={fixedMenu} onPress={() => setFixedMenu(true)} />
          <ChoiceCard title="Cook's choice" body="You choose the meals for each box. Buyers hear what's in it 3 days before." selected={!fixedMenu} onPress={() => setFixedMenu(false)} />
        </>
      )}
      {fixedMenu ? contents.list : people > 0 ? <Hint>{`Each box has at least ${portions} portions.`}</Hint> : <Card><Stepper label="Portions in each box" value={portions} min={1} max={100} onChange={setPortions} /></Card>}

      {people > 0 ? null : (
        <>
          <Heading>How often</Heading>
          <Chips label="How often" options={HOW_OFTEN} selected={[frequency]} onToggle={(value) => setFrequency(value as BoxFrequency)} />
        </>
      )}
      <TextField label={`Price per box (${moneySign(currency)})`} value={price} onChange={setPrice} keyboardType="decimal-pad" placeholder="32" maxLength={10} hint={people > 0 ? "A new price is only for new people." : undefined} />

      <Heading>Delivery or collection day</Heading>
      <Chips label="Days" options={WEEKDAYS} selected={weekdays} onToggle={flip} />
      <Hint>Buyers choose one of these days.</Hint>
      <Card><View style={{ flexDirection: "row", gap: 16 }}><TimeStepper label="From" value={from} onChange={setFrom} /><TimeStepper label="To" value={to} onChange={setTo} /></View></Card>
      <Card>
        <Tick label="Buyers can collect it" on={collectionOn} onChange={setCollectionOn} />
        <Tick label="I can deliver it" on={deliveryOn} onChange={setDeliveryOn} />
      </Card>
      {deliveryOn && schedule.areas.length === 0 ? <Notice tone="wait" title="Add a delivery area first" action="Open delivery areas" onAction={() => router.push("/(kitchen)/kitchen-hours" as never)}>We need to know where you deliver and what it costs.</Notice> : null}
      {deliveryOn && schedule.areas.length > 0 ? <Hint>Your usual delivery fee for their area is added to each box.</Hint> : null}

      <TextField label="Most subscribers" value={most} onChange={setMost} keyboardType="number-pad" maxLength={3} hint="We stop taking new people when it's full, or when your kitchen has no room on that day." />
      {saved ? null : <Hint>You can check the box before you publish it.</Hint>}
    </SetupScreen>
  );
}
