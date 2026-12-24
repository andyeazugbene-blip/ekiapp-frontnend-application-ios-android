import React, { useCallback, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";

import { Row, type PillTone } from "../../components/home-cook/KitchenRows";
import { Chips, Heading, LinkButton, Notice, SetupScreen } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { shortDay } from "../../services/kitchenService";
import { useBusinessSide } from "../../hooks/useBusinessSide";
import { kitService, type Today, type TodayItem } from "../../services/kitService";
import { classifyFailure } from "../../utils/disputeHelpers";

const LOOK: Record<TodayItem["kind"], { icon: React.ComponentProps<typeof Row>["icon"]; pill: string; tone: PillTone }> = {
  PACK: { icon: "cube-outline", pill: "To pack", tone: "plain" },
  COOK: { icon: "restaurant-outline", pill: "To cook", tone: "wait" },
  VISIT: { icon: "person-outline", pill: "Chef visit", tone: "wait" },
  EVENT: { icon: "wine-outline", pill: "Event", tone: "wait" },
};
const TITLE = "Your business today";
const ROUTE: Record<TodayItem["open"]["type"], string> = { ORDER: "/(vendor)/order-detail", OUTSIDE_ORDER: "/(kitchen)/kitchen-outside-order", BOOKING: "/(kitchen)/kitchen-booking", EVENT: "/(kitchen)/kitchen-event-date" };

type Filter = NonNullable<TodayItem["side"]> | "COLLECTION" | "DELIVERY";
const FILTERS: { value: Filter; label: string }[] = [
  { value: "FOODSTUFF", label: "Foodstuffs" }, { value: "MEAL", label: "Meals" }, { value: "PARTY", label: "Party" }, { value: "CHEF", label: "Chef" },
  { value: "EXPERIENCE", label: "Experiences" }, { value: "DELIVERY", label: "Delivery" }, { value: "COLLECTION", label: "Collection" },
];
const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** Everything to pack and cook today, in one list, in time order. */
export default function KitchenTodayScreen() {
  const router = useRouter();
  const [data, setData] = useState<Today | null>(null);
  const kitchenOnly = useBusinessSide() === "HOME_COOK";
  const [filter, setFilter] = useState<Filter | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const load = useCallback(async () => {
    try { setData(await kitService.today()); setFailure(null); } catch (err) { setFailure(err); }
  }, []);
  useFocusEffect(useCallback(() => void load(), [load]));
  const back = () => (router.canGoBack() ? router.back() : router.replace("/(vendor)" as never));
  if (!data) return <SetupScreen title={TITLE} onBack={back}>{failure ? <FailureState failure={classifyFailure(failure)} onRetry={() => { setFailure(null); void load(); }} /> : <LoadingState label="Loading..." />}</SetupScreen>;

  const when = (item: TodayItem) => {
    const [date, time] = item.at.split(" ");
    if (item.kind === "PACK") return date === data.date ? `Ordered today at ${time}` : `Ordered ${shortDay(date)} at ${time}`;
    return item.until ? `${time} to ${item.until}` : `At ${time}`;
  };
  const has = (item: TodayItem, value: Filter) => item.side === value || item.handover === value;
  // In Home Cook, foodstuff parcels stay in Foodstuffs.
  const list = kitchenOnly ? data.items.filter((item) => item.side !== "FOODSTUFF") : data.items;
  // Only what is really in today's list can be filtered, and only when there is a choice.
  const filters = FILTERS.filter((entry) => list.some((item) => has(item, entry.value)));
  const chosen = filters.length > 1 && filters.some((entry) => entry.value === filter) ? filter : null;
  const items = chosen ? list.filter((item) => has(item, chosen)) : list;
  const { toQuote = 0, balances = 0 } = data.needs ?? {};
  const toAccept = (kitchenOnly ? data.needs?.mealsToAccept : undefined) ?? data.needs?.toAccept ?? 0;
  const upcoming = data.upcoming ?? [];
  const waiting = items.filter((item) => item.kind === "PACK" && item.at.slice(0, 10) < data.date);
  const today = items.filter((item) => !waiting.includes(item));
  const show = (item: TodayItem) => (
    <Row key={item.key} icon={LOOK[item.kind].icon} title={[item.title, item.who].filter(Boolean).join(" · ")} lines={[when(item), ...item.lines]} pill={item.ready ? { text: "Ready", tone: "good" } : { text: LOOK[item.kind].pill, tone: LOOK[item.kind].tone }} onPress={() => router.push(`${ROUTE[item.open.type]}?id=${encodeURIComponent(item.open.id)}` as never)} />
  );
  const counts = [data.toPack > 0 && !kitchenOnly ? `${data.toPack} to pack` : null, data.toCook > 0 ? `${data.toCook} to cook or host` : null].filter(Boolean).join(" · ");

  return (
    <SetupScreen title={TITLE} subtitle={counts || shortDay(data.date)} onBack={back}>
      {failure ? <Notice tone="wait" title="This may be out of date" action="Try again" onAction={() => void load()}>We couldn't refresh your list.</Notice> : null}
      {toAccept + toQuote + balances > 0 ? <Heading>Needs you</Heading> : null}
      {toAccept > 0 ? <Row icon="checkmark-circle-outline" title={plural(toAccept, "order to accept", "orders to accept")} onPress={() => router.push("/(vendor)/orders" as never)} /> : null}
      {toQuote > 0 ? <Row icon="chatbubbles-outline" title={plural(toQuote, "quote to send", "quotes to send")} onPress={() => router.push("/(kitchen)/kitchen-bookings" as never)} /> : null}
      {balances > 0 ? <Row icon="card-outline" title={plural(balances, "booking with a balance to come", "bookings with a balance to come")} onPress={() => router.push("/(kitchen)/kitchen-bookings" as never)} /> : null}
      {data.shortStock ? <Notice tone="wait" title="Check your ingredients" action="View shopping list" onAction={() => router.push("/(kitchen)/kitchen-shopping" as never)}>{data.shortStock}</Notice> : null}
      {filters.length > 1 ? <Chips label="Show" options={[{ value: "ALL", label: "All" }, ...filters]} selected={[chosen ?? "ALL"]} onToggle={(value) => setFilter(value === "ALL" ? null : (value as Filter))} /> : null}
      {list.length === 0 ? <Notice tone="good" title="Nothing due today" action="Create cooking day" onAction={() => router.push("/(kitchen)/kitchen-day" as never)}>Plan your next cooking day? New orders appear here in time order.</Notice> : null}
      {waiting.length > 0 ? <Heading>Waiting from earlier</Heading> : null}
      {waiting.map(show)}
      {today.length > 0 && waiting.length > 0 ? <Heading>Today</Heading> : null}
      {today.map(show)}
      {upcoming.length > 0 ? <Heading>Upcoming bookings</Heading> : null}
      {upcoming.map((item) => <Row key={item.key} icon={item.open.type === "EVENT" ? "wine-outline" : "calendar-outline"} title={item.title} lines={[`${shortDay(item.date)} at ${item.from}`, item.line]} onPress={() => router.push(`${ROUTE[item.open.type]}?id=${encodeURIComponent(item.open.id)}` as never)} />)}
      <LinkButton title="What to cook on other days" onPress={() => router.push("/(kitchen)/kitchen-prep" as never)} />
    </SetupScreen>
  );
}
