import React, { useCallback, useEffect, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";

import { MonthGrid } from "../../components/home-cook/KitchenInputs";
import { Chips, FieldTitle, Heading, Notice, SetupScreen, TextField } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { kitchenService, shortDay, type Meal } from "../../services/kitchenService";
import { kitchenToolsService, reasonOf, type FoodProblem } from "../../services/kitchenToolsService";
import { classifyFailure } from "../../utils/disputeHelpers";

const TITLE = "Food safety problem";
const PROBLEMS: { value: FoodProblem; label: string }[] = [
  { value: "ILLNESS", label: "Someone is ill" },
  { value: "ALLERGY", label: "Wrong allergen information" },
  { value: "FOREIGN_OBJECT", label: "Something in the food" },
  { value: "UNDERCOOKED", label: "Not cooked properly" },
  { value: "STORAGE", label: "Not kept at the right temperature" },
  { value: "OTHER", label: "Something else" },
];

export default function KitchenReportScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ date?: string }>();
  const [meals, setMeals] = useState<Meal[] | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [kind, setKind] = useState<FoodProblem | null>(null);
  const [mealId, setMealId] = useState("");
  const [date, setDate] = useState<string | null>(null);
  const [month, setMonth] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<{ buyers: number; outsideBuyers: number } | null>(null);
  const [today, setToday] = useState("");

  const load = useCallback(async () => {
    setFailure(null);
    try {
      const [menu, hours] = await Promise.all([kitchenService.meals(), kitchenService.schedule()]);
      setToday(hours.today);
      setDate(params.date ?? hours.today);
      setMonth((params.date ?? hours.today).slice(0, 7));
      setMeals(menu.items);
    } catch (err) {
      setFailure(err);
    }
  }, [params.date]);
  useEffect(() => void load(), [load]);
  useEffect(() => setError(null), [kind, date, description]);

  const back = () => (router.canGoBack() ? router.back() : router.replace("/(kitchen)/kitchen-prep" as never));
  if (failure) return <SetupScreen title={TITLE} onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!meals) return <SetupScreen title={TITLE} onBack={back}><LoadingState label="Loading..." /></SetupScreen>;

  if (sent) {
    return (
      <SetupScreen title={TITLE} onBack={back} action="Done" onAction={back}>
        <Notice tone="good" title="Eki has your report">{`${sent.buyers} ${sent.buyers === 1 ? "buyer" : "buyers"} on Eki had this food. We'll contact them with you.`}</Notice>
        {sent.outsideBuyers > 0 ? <Notice tone="bad" title={`${sent.outsideBuyers} more ordered from you directly`}>Call them now. We can't reach people who didn't order on Eki.</Notice> : null}
        <Notice tone="wait" title="What to do now">Don't serve or throw away any of this food. Keep it apart, labelled and cold. Your local food authority may ask for it.</Notice>
      </SetupScreen>
    );
  }

  const send = async () => {
    if (!kind) return setError("Choose what happened.");
    if (!date) return setError("Choose the day.");
    if (description.trim().length < 5) return setError("Tell us a little more about what happened.");
    setBusy(true);
    setError(null);
    try {
      setSent(await kitchenToolsService.reportFood({ mealId: mealId || null, date, kind, description: description.trim() }));
    } catch (err) {
      setError(reasonOf(err, "We couldn't send this. Try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SetupScreen title={TITLE} onBack={back} action="Send to Eki" onAction={() => void send()} busy={busy} error={error}>
      <Notice tone="bad">If someone is seriously ill, call your local emergency number first.</Notice>
      <Heading>What happened?</Heading>
      <Chips label="What happened" options={PROBLEMS} selected={kind ? [kind] : []} onToggle={(value) => setKind(value as FoodProblem)} />
      <FieldTitle>Which meal?</FieldTitle>
      <Chips label="Which meal" options={[{ value: "", label: "All of them" }, ...meals.map((meal) => ({ value: meal.id, label: meal.title }))]} selected={[mealId]} onToggle={setMealId} />
      <FieldTitle>{date ? `Buyers got it on ${shortDay(date)}` : "Which day did buyers get it?"}</FieldTitle>
      <MonthGrid month={month} onMonth={setMonth} selected={date} onSelect={setDate} today={today} allowPast />
      <TextField label="Tell us more" value={description} onChange={setDescription} multiline maxLength={2000} />
      {kind && kind !== "OTHER" && mealId ? <Notice tone="info">We take this meal off your menu until we've looked at it together.</Notice> : null}
    </SetupScreen>
  );
}
