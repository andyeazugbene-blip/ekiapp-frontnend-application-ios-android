import React, { useCallback, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";

import { Row, type PillTone } from "../../components/home-cook/KitchenRows";
import { Heading, LinkButton, Notice, SetupScreen } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { shortDay } from "../../services/kitchenService";
import { kitService, type Today, type TodayItem } from "../../services/kitService";
import { classifyFailure } from "../../utils/disputeHelpers";

const LOOK: Record<TodayItem["kind"], { icon: React.ComponentProps<typeof Row>["icon"]; pill: string; tone: PillTone }> = {
  PACK: { icon: "cube-outline", pill: "To pack", tone: "plain" },
  COOK: { icon: "restaurant-outline", pill: "To cook", tone: "wait" },
  VISIT: { icon: "person-outline", pill: "Chef visit", tone: "wait" },
  EVENT: { icon: "wine-outline", pill: "Event", tone: "wait" },
};
const ROUTE: Record<TodayItem["open"]["type"], string> = { ORDER: "/(vendor)/order-detail", OUTSIDE_ORDER: "/(kitchen)/kitchen-outside-order", BOOKING: "/(kitchen)/kitchen-booking", EVENT: "/(kitchen)/kitchen-event-date" };

/** Everything to pack and cook today, in one list, in time order. */
export default function KitchenTodayScreen() {
  const router = useRouter();
  const [data, setData] = useState<Today | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const load = useCallback(async () => {
    try { setData(await kitService.today()); setFailure(null); } catch (err) { setFailure(err); }
  }, []);
  useFocusEffect(useCallback(() => void load(), [load]));
  const back = () => (router.canGoBack() ? router.back() : router.replace("/(vendor)" as never));
  if (!data) return <SetupScreen title="Today" onBack={back}>{failure ? <FailureState failure={classifyFailure(failure)} onRetry={() => { setFailure(null); void load(); }} /> : <LoadingState label="Loading..." />}</SetupScreen>;

  const when = (item: TodayItem) => {
    const [date, time] = item.at.split(" ");
    if (item.kind === "PACK") return date === data.date ? `Ordered today at ${time}` : `Ordered ${shortDay(date)} at ${time}`;
    return item.until ? `${time} to ${item.until}` : `At ${time}`;
  };
  const waiting = data.items.filter((item) => item.kind === "PACK" && item.at.slice(0, 10) < data.date);
  const today = data.items.filter((item) => !waiting.includes(item));
  const show = (item: TodayItem) => (
    <Row key={item.key} icon={LOOK[item.kind].icon} title={[item.title, item.who].filter(Boolean).join(" · ")} lines={[when(item), ...item.lines]} pill={item.ready ? { text: "Ready", tone: "good" } : { text: LOOK[item.kind].pill, tone: LOOK[item.kind].tone }} onPress={() => router.push(`${ROUTE[item.open.type]}?id=${encodeURIComponent(item.open.id)}` as never)} />
  );
  const counts = [data.toPack > 0 ? `${data.toPack} to pack` : null, data.toCook > 0 ? `${data.toCook} to cook or host` : null].filter(Boolean).join(" · ");

  return (
    <SetupScreen title="Today" subtitle={counts || shortDay(data.date)} onBack={back}>
      {failure ? <Notice tone="wait" title="This may be out of date" action="Try again" onAction={() => void load()}>We couldn't refresh your list.</Notice> : null}
      {data.items.length === 0 ? <Notice tone="good" title="Nothing to pack or cook today">New orders appear here in time order.</Notice> : null}
      {waiting.length > 0 ? <Heading>Waiting from earlier</Heading> : null}
      {waiting.map(show)}
      {today.length > 0 && waiting.length > 0 ? <Heading>Today</Heading> : null}
      {today.map(show)}
      <LinkButton title="What to cook on other days" onPress={() => router.push("/(kitchen)/kitchen-prep" as never)} />
    </SetupScreen>
  );
}
