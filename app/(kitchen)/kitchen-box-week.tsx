import React, { useCallback, useEffect, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";

import { linesOf, picksOf, useBoxContents } from "../../components/home-cook/BoxContents";
import { AskFirst, Row } from "../../components/home-cook/KitchenRows";
import { usableMeals, type MealLine } from "../../components/home-cook/MealLinePicker";
import { ErrorText, Heading, Hint, LinkButton, Notice, SetupScreen } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { addDays, kitchenService, shortDay, type Meal } from "../../services/kitchenService";
import { reasonOf } from "../../services/kitchenToolsService";
import { mealBoxService, type MealBoxDetail } from "../../services/mealBoxService";
import { classifyFailure } from "../../utils/disputeHelpers";

/** What goes in a box for one week, or a week off. */
export default function KitchenBoxWeekScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string; week?: string }>();
  const [box, setBox] = useState<MealBoxDetail | null>(null);
  const [meals, setMeals] = useState<Meal[]>([]);
  const [lines, setLines] = useState<MealLine[]>([]);
  const [failure, setFailure] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const load = useCallback(async () => {
    setFailure(null);
    try {
      const [next, menu] = await Promise.all([mealBoxService.get(params.id ?? ""), kitchenService.meals()]);
      const usable = usableMeals(menu.items);
      setMeals(usable);
      setLines(linesOf(next.weeks.find((entry) => entry.week === params.week)?.picks ?? [], usable));
      setBox(next);
    } catch (err) {
      setFailure(err);
    }
  }, [params.id, params.week]);
  useEffect(() => void load(), [load]);
  useEffect(() => setError(null), [lines]);

  const contents = useBoxContents({ meals, currency: box?.currency ?? "GBP", lines, onChange: setLines });
  const back = () => (router.canGoBack() ? router.back() : router.replace(`/(kitchen)/kitchen-box?id=${encodeURIComponent(params.id ?? "")}` as never));
  const title = "Set this week's menu";
  const week = box?.weeks.find((entry) => entry.week === params.week);
  if (failure) return <SetupScreen title={title} onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!box) return <SetupScreen title={title} onBack={back}><LoadingState label="Loading..." /></SetupScreen>;
  if (!week) return <SetupScreen title={title} onBack={back}><Notice tone="info">This week has passed.</Notice></SetupScreen>;
  if (contents.picker) return <>{contents.picker}</>;

  const save = async (change: Parameters<typeof mealBoxService.setWeek>[2]) => {
    setBusy(true);
    setError(null);
    try {
      await mealBoxService.setWeek(box.id, week.week, change);
      back();
    } catch (err) {
      setError(reasonOf(err, "We couldn't save this week. Try again."));
    } finally {
      setBusy(false);
    }
  };
  const editable = week.canChange && !week.off && box.status !== "ENDED";
  const paid = week.days.reduce((sum, day) => sum + day.paid, 0);
  return (
    <SetupScreen
      title={title}
      subtitle={`${box.title}, ${shortDay(week.week)} to ${shortDay(addDays(week.week, 6))}`}
      onBack={back}
      action={editable && !asking ? "Save this menu" : undefined}
      onAction={() => (lines.length === 0 ? setError("Add at least one meal.") : void save({ picks: picksOf(lines) }))}
      busy={busy}
      error={error}
    >
      {week.off ? <Notice tone="info" title="You're taking this week off" action={week.canChange ? "Cook this week after all" : undefined} onAction={() => void save({ usual: true })}>Nobody is charged for a box this week.</Notice> : null}
      {!week.canChange && !week.off ? <Notice tone="info" title="Buyers know what's in this box">So the menu can't change now.</Notice> : null}
      {week.problem && editable ? <Notice tone="bad" title="Check this menu">{week.problem}</Notice> : null}
      {week.days.map((day) => <Row key={day.date} icon="cube-outline" title={shortDay(day.date)} lines={[`${day.boxes} ${day.boxes === 1 ? "box" : "boxes"}, ${day.portions} portions`]} />)}

      {week.off ? null : <Heading>What's in the box</Heading>}
      {editable ? (
        <>
          {contents.list}
          <Hint>{`Buyers were told a box has ${box.portions} ${box.portions === 1 ? "portion" : "portions"}. We tell them what's in it 3 days before.`}</Hint>
        </>
      ) : week.off ? null : week.items.length === 0 ? <Hint>No menu was set.</Hint> : week.items.map((item, index) => <Row key={index} title={`${item.quantity} × ${item.title}`} lines={[item.allergens.length ? `Contains: ${item.allergens.join(", ")}` : "No listed allergens"]} />)}
      {editable && box.fixedMenu && week.changed ? <LinkButton title="Use the usual menu" onPress={() => void save({ usual: true })} /> : null}

      {!editable && error ? <ErrorText>{error}</ErrorText> : null}
      {week.off || !week.canTurnOff || box.status === "ENDED" ? null : asking ? (
        <AskFirst
          question="Take this week off?"
          body={`${week.boxes - paid > 0 ? "We tell anyone waiting for a box, and they aren't charged." : "Nobody is charged for a box this week."}${paid ? ` ${paid} ${paid === 1 ? "box is" : "boxes are"} already paid. Cook ${paid === 1 ? "it" : "them"}, or refund ${paid === 1 ? "it" : "them"} from your orders.` : ""}`}
          yes="Take the week off"
          busy={busy}
          onYes={() => void save({ off: true })}
          onNo={() => setAsking(false)}
        />
      ) : <LinkButton title="Take this week off" onPress={() => setAsking(true)} />}
    </SetupScreen>
  );
}
