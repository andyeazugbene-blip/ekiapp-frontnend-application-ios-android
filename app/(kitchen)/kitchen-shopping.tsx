import React, { useCallback, useEffect, useState } from "react";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";

import { Card } from "../../components/home-cook/KitchenInputs";
import { Row } from "../../components/home-cook/KitchenRows";
import { Chips, FieldTitle, Heading, Hint, LinkButton, Notice, SetupScreen, TextField } from "../../components/home-cook/SetupUI";
import { DatePickerField } from "../../components/shared/DatePickerField";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { ApiRequestError } from "../../services/api";
import { shortDay } from "../../services/kitchenService";
import { kitchenSupplyService, type ListStep, type ShoppingHome } from "../../services/kitchenSupplyService";
import { reasonOf } from "../../services/kitchenToolsService";
import { classifyFailure } from "../../utils/disputeHelpers";

const STEP: Record<ListStep, { text: string; tone: "good" | "wait" | "plain" }> = { CHECK: { text: "Check what you have", tone: "wait" }, BUY: { text: "Ready to shop", tone: "good" }, COSTS: { text: "Add your costs", tone: "wait" }, DONE: { text: "Finished", tone: "plain" } };
const daysText = (dates: string[]) => dates.map((date) => shortDay(date)).join(", ");

/** I02: choose the days, get one list. */
export default function KitchenShoppingScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ date?: string }>();
  const [home, setHome] = useState<ShoppingHome | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [dates, setDates] = useState<string[]>(params.date ? [params.date] : []);
  const [planning, setPlanning] = useState(false);
  const [extra, setExtra] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fix, setFix] = useState<{ title: string; to: string } | null>(null);

  const load = useCallback(async () => {
    try { setHome(await kitchenSupplyService.shopping()); setFailure(null); } catch (err) { setFailure((old: unknown) => old ?? err); }
  }, []);
  useFocusEffect(useCallback(() => { setError(null); setFix(null); void load(); }, [load]));
  useEffect(() => { setError(null); setFix(null); }, [dates, extra]);

  const back = () => (router.canGoBack() ? router.back() : router.replace("/(vendor-onboarding)/kitchen-setup" as never));
  if (!home) return <SetupScreen title="Shopping list" onBack={back}>{failure ? <FailureState failure={classifyFailure(failure)} onRetry={() => { setFailure(null); void load(); }} /> : <LoadingState label="Loading..." />}</SetupScreen>;

  const go = (path: string) => router.push(`/(kitchen)/${path}` as never);
  const known = home.days.map((day) => day.date);
  const days = [...home.days, ...dates.filter((date) => !known.includes(date)).map((date) => ({ date, name: null, orders: 0 }))].sort((a, b) => a.date.localeCompare(b.date));
  const flip = (date: string) => setDates((all) => (all.includes(date) ? all.filter((entry) => entry !== date) : [...all, date]));
  const make = async () => {
    if (dates.length === 0) return setError("Choose the day you're shopping for.");
    const counts = Object.entries(extra).filter(([, text]) => text.trim());
    if (counts.some(([, text]) => !/^\d{1,5}$/.test(text.trim()))) return setError("Use whole portions, such as 10.");
    setBusy(true);
    setError(null);
    setFix(null);
    try {
      const list = await kitchenSupplyService.createList({ dates, extra: Object.fromEntries(counts.map(([id, text]) => [id, Number(text)])) });
      setDates([]); setExtra({}); setPlanning(false);
      go(`kitchen-shopping-list?id=${encodeURIComponent(list.id)}`);
    } catch (err) {
      const details = err instanceof ApiRequestError ? (err.details as { mealId?: string; listId?: string } | undefined) : undefined;
      const code = err instanceof ApiRequestError ? err.code : undefined;
      if (code === "RECIPE_NEEDED" && details?.mealId) setFix({ title: "Add the recipe", to: `kitchen-recipe?id=${encodeURIComponent(details.mealId)}` });
      if (code === "LIST_EXISTS" && details?.listId) setFix({ title: "Open that list", to: `kitchen-shopping-list?id=${encodeURIComponent(details.listId)}` });
      if (code === "NOTHING_TO_COOK") setPlanning(true);
      setError(reasonOf(err, "We couldn't make your list. Try again."));
    } finally {
      setBusy(false);
    }
  };

  const noRecipe = home.meals.filter((meal) => !meal.hasRecipe);
  const open = home.lists.filter((list) => list.step !== "DONE");
  const done = home.lists.filter((list) => list.step === "DONE");
  const listRow = (list: ShoppingHome["lists"][number]) => <Row key={list.id} icon="cart-outline" title={daysText(list.dates)} lines={[list.step === "BUY" ? `${list.items} ${list.items === 1 ? "thing" : "things"} to buy` : null]} pill={STEP[list.step]} onPress={() => go(`kitchen-shopping-list?id=${encodeURIComponent(list.id)}`)} />;

  if (home.meals.length === 0) return <SetupScreen title="Shopping list" onBack={back}><Notice tone="wait" title="Add a meal first" action="Open your menu" onAction={() => go("kitchen-menu")}>Then save its recipe, and we'll work out your shopping.</Notice></SetupScreen>;
  return (
    <SetupScreen title="Shopping list" subtitle="What do I need to buy?" onBack={back} action="Make my shopping list" onAction={() => void make()} busy={busy} error={fix ? null : error}>
      {fix && error ? <Notice tone="wait" title={error} action={fix.title} onAction={() => go(fix.to)} /> : null}
      {open.length > 0 ? <Heading>Your lists</Heading> : null}
      {open.map(listRow)}

      <Heading>Which day are you cooking for?</Heading>
      {days.length > 0 ? <Chips label="Days" options={days.map((day) => ({ value: day.date, label: `${day.date === home.today ? "Today" : shortDay(day.date)}${day.name ? ` · ${day.name}` : ""} (${day.orders} ${day.orders === 1 ? "order" : "orders"})` }))} selected={dates} onToggle={flip} /> : <Hint>No orders or cooking days yet. Pick a day below.</Hint>}
      <Card><DatePickerField label="Another day" value={null} onChange={(date) => setDates((all) => (all.includes(date) ? all : [...all, date]))} minimumDate={new Date()} placeholder="Choose a day" /></Card>
      <Hint>We count paid orders only. Choose more than one day to shop once.</Hint>

      {planning ? (
        <Card>
          <FieldTitle>Portions to make on top of your orders</FieldTitle>
          {home.meals.filter((meal) => meal.hasRecipe).map((meal) => <TextField key={meal.mealId} label={meal.title} value={extra[meal.mealId] ?? ""} onChange={(text) => setExtra((all) => ({ ...all, [meal.mealId]: text }))} keyboardType="number-pad" placeholder="0" maxLength={5} />)}
          {home.meals.every((meal) => !meal.hasRecipe) ? <Hint>Save a recipe first. Your meals are listed below.</Hint> : null}
        </Card>
      ) : <LinkButton title="I want to make extra portions" onPress={() => setPlanning(true)} />}

      <Heading>Your recipes</Heading>
      {noRecipe.length > 0 ? <Hint>A meal needs a recipe before it can go on a list.</Hint> : null}
      {home.meals.map((meal) => <Row key={meal.mealId} title={meal.title} pill={meal.hasRecipe ? { text: "Recipe saved", tone: "good" } : { text: "Add recipe", tone: "wait" }} onPress={() => go(`kitchen-recipe?id=${encodeURIComponent(meal.mealId)}`)} />)}

      {done.length > 0 ? <Heading>Finished</Heading> : null}
      {done.map(listRow)}
    </SetupScreen>
  );
}
