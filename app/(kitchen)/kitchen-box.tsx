import React, { useCallback, useState } from "react";
import { Share } from "react-native";
import { withSharePlace } from "../../utils/shareLinks";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";

import { AskFirst, KitchenButton, Row, type PillTone } from "../../components/home-cook/KitchenRows";
import { ErrorText, Heading, Hint, LinkButton, Notice, SetupScreen } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { WEEKDAYS, money, shortDay } from "../../services/kitchenService";
import { reasonOf } from "../../services/kitchenToolsService";
import { EVERY, mealBoxService, type BoxSubscriber, type BoxWeek, type MealBoxDetail } from "../../services/mealBoxService";
import { classifyFailure } from "../../utils/disputeHelpers";

const boxes = (count: number) => `${count} ${count === 1 ? "box" : "boxes"}`;
const dayOf = (weekday: number) => WEEKDAYS.find((day) => day.value === String(weekday))?.label ?? "";

const weekLines = (week: BoxWeek): string[] => {
  if (week.off) return ["You're taking this week off."];
  return [
    ...week.days.map((day) => `${shortDay(day.date)}: ${boxes(day.boxes)}, ${day.portions} portions${day.paid ? `, ${day.paid} paid` : ""}`),
    ...(week.items.length ? [week.items.map((item) => `${item.quantity} × ${item.title}`).join(", ")] : []),
    ...(week.skipping ? [`${week.skipping} skipping`] : []),
    ...(week.unpaid ? [`${week.unpaid} not paid`] : []),
  ];
};
const weekPill = (week: BoxWeek): { text: string; tone: PillTone } | undefined => {
  if (week.off) return { text: "Week off", tone: "plain" };
  if (week.problem) return { text: "Check the menu", tone: "bad" };
  if (week.items.length === 0 && week.boxes > 0 && week.canChange) return { text: "Set the menu", tone: "wait" };
  return week.changed ? { text: "Different menu", tone: "plain" } : undefined;
};
const personLook = (person: BoxSubscriber): { text: string; tone: PillTone } => {
  if (person.needsCard) return { text: "Needs a new card", tone: "bad" };
  if (person.status === "PAUSED") return { text: "Paused", tone: "plain" };
  if (person.next?.status === "SKIPPED") return { text: "Skipping the next box", tone: "wait" };
  return person.next?.status === "PAID" ? { text: "Next box paid", tone: "good" } : { text: "Active", tone: "good" };
};

/** U04: who gets this box, and how many to cook each week. */
export default function KitchenBoxScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string }>();
  const [box, setBox] = useState<MealBoxDetail | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [ending, setEnding] = useState(false);
  const load = useCallback(async () => {
    try {
      setBox(await mealBoxService.get(params.id ?? ""));
      setFailure(null);
    } catch (err) {
      setFailure(err);
    }
  }, [params.id]);
  useFocusEffect(useCallback(() => void load(), [load]));

  const back = () => (router.canGoBack() ? router.back() : router.replace("/(kitchen)/kitchen-boxes" as never));
  if (failure) return <SetupScreen title="Meal box" onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!box) return <SetupScreen title="Meal box" onBack={back}><LoadingState label="Loading..." /></SetupScreen>;

  const setStatus = async (status: "LIVE" | "CLOSED" | "ENDED") => {
    setBusy(true);
    setError(null);
    try {
      setBox(await mealBoxService.setStatus(box.id, status));
      setEnding(false);
    } catch (err) {
      setError(reasonOf(err, "We couldn't save this. Try again."));
    } finally {
      setBusy(false);
    }
  };
  const go = (path: string) => router.push(`/(kitchen)/${path}` as never);
  const id = encodeURIComponent(box.id);
  const share = () => void Share.share({ message: `${box.title}, ${money(box.priceInCents, box.currency)} ${EVERY[box.frequency]}. Skip or cancel any time: ${withSharePlace(box.shareUrl, "more")}` }).catch(() => undefined);
  const people = box.active + box.paused;
  const [thisWeek] = box.weeks;

  return (
    <SetupScreen
      title={box.title}
      subtitle={`${money(box.priceInCents, box.currency)} ${EVERY[box.frequency]}`}
      onBack={back}
      action={box.status === "DRAFT" ? "Publish meal box" : box.status === "LIVE" ? "Share this box" : undefined}
      onAction={box.status === "DRAFT" ? () => void setStatus("LIVE") : share}
      busy={busy && !ending}
      error={error}
    >
      {box.status === "DRAFT" ? <Notice tone="info" title="Buyers can't see this yet">Check it, then publish it.</Notice> : null}
      {box.status === "CLOSED" ? <Notice tone="wait" title="No new people" action="Take new people again" onAction={() => void setStatus("LIVE")}>People who already have this box keep getting it.</Notice> : null}
      {box.status === "ENDED" ? <Notice tone="info" title="This box has ended">Nobody is charged for it any more. Boxes that were already paid are in your orders.</Notice> : null}
      {box.problem ? <Notice tone="bad" title="Check what's in the box" action="Change it" onAction={() => go(`kitchen-box-edit?id=${id}`)}>{box.problem}</Notice> : null}
      {box.status !== "LIVE" && box.status !== "DRAFT" && error ? <ErrorText>{error}</ErrorText> : null}

      {box.status === "DRAFT" || box.status === "ENDED" ? null : (
        <>
          <Row icon="people-outline" title={`Active ${box.active}`} lines={[`Skipping this week ${thisWeek.skipping}`, `Paused ${box.paused}`]} right={`${people} of ${box.maxSubscribers}`} />
          <Heading>Upcoming meal subscriptions</Heading>
          <Hint>{`${boxes(thisWeek.boxes)} to cook this week`}</Hint>
          {box.weeks.map((week, index) => (
            <Row key={week.week} title={index === 0 ? "This week" : index === 1 ? "Next week" : `Week of ${shortDay(week.week)}`} lines={weekLines(week).length ? weekLines(week) : ["No boxes yet"]} pill={weekPill(week)} onPress={() => go(`kitchen-box-week?id=${id}&week=${week.week}`)} />
          ))}
          <Hint>We charge each buyer the morning before their box. It becomes an order as soon as it's paid.</Hint>

          <Heading>Who gets it</Heading>
          {box.subscribers.length === 0 ? <Hint>Nobody yet. Share the box to get your first person.</Hint> : null}
          {box.subscribers.map((person) => (
            <Row
              key={person.id}
              title={person.name}
              lines={[`${dayOf(person.weekday)}, ${person.fulfilment === "LOCAL_DELIVERY" ? "you deliver" : "collects"}`, person.next ? `Next: ${shortDay(person.next.date)}` : null]}
              right={money(person.priceInCents + person.deliveryFeeInCents, box.currency)}
              pill={personLook(person)}
              onPress={person.next?.orderId ? () => router.push(`/(vendor)/order-detail?id=${encodeURIComponent(person.next!.orderId!)}` as never) : undefined}
            />
          ))}
        </>
      )}

      {box.status === "ENDED" ? null : (
        <>
          <Heading>This box</Heading>
          <Row icon="cube-outline" title={box.fixedMenu ? "Fixed menu" : "Cook's choice"} lines={[...box.items.map((item) => `${item.quantity} × ${item.title}`), box.fixedMenu ? null : `At least ${box.portions} portions`, `${WEEKDAYS.filter((day) => box.weekdays.includes(Number(day.value))).map((day) => day.label).join(", ")}, ${box.fromTime} to ${box.toTime}`]} />
          <KitchenButton title="Change this box" line onPress={() => go(`kitchen-box-edit?id=${id}`)} />
          {box.status === "LIVE" ? <LinkButton title="Stop taking new people" onPress={() => void setStatus("CLOSED")} /> : null}
          {ending
            ? <AskFirst question={`End ${box.title}?`} body={people > 0 ? `${people} ${people === 1 ? "person stops" : "people stop"} getting it and won't be charged again. We email them. Boxes already paid still need cooking. You can't undo this.` : "Nobody has this box. You can't undo this."} yes="End this box" busy={busy} onYes={() => void setStatus("ENDED")} onNo={() => setEnding(false)} />
            : <LinkButton title="End this box" onPress={() => setEnding(true)} />}
        </>
      )}
    </SetupScreen>
  );
}
