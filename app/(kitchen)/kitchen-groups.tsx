import React, { useCallback, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";

import { Row, type PillTone } from "../../components/home-cook/KitchenRows";
import { Heading, Notice, SetupScreen } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { groupService, type GroupSummary } from "../../services/groupService";
import { shortDay } from "../../services/kitchenService";
import { classifyFailure } from "../../utils/disputeHelpers";

const TITLE = "Group deliveries";
const pillOf = (item: GroupSummary): { text: string; tone: PillTone } | undefined => {
  if (item.status === "CANCELLED") return { text: "Cancelled", tone: "bad" };
  if (item.orders > 0 && item.handedOver === item.orders) return { text: "All handed over", tone: "good" };
  return item.status === "OPEN" ? undefined : { text: "No new orders", tone: "plain" };
};

/** Every place and group with orders handed over together. */
export default function KitchenGroupsScreen() {
  const router = useRouter();
  const [data, setData] = useState<{ upcoming: GroupSummary[]; past: GroupSummary[] } | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const load = useCallback(async () => {
    try {
      setData(await groupService.list());
      setFailure(null);
    } catch (err) {
      setFailure(err);
    }
  }, []);
  useFocusEffect(useCallback(() => void load(), [load]));

  const back = () => (router.canGoBack() ? router.back() : router.replace("/(kitchen)/kitchen-prep" as never));
  if (failure) return <SetupScreen title={TITLE} onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!data) return <SetupScreen title={TITLE} onBack={back}><LoadingState label="Loading..." /></SetupScreen>;
  const list = (items: GroupSummary[]) => items.map((item) => (
    <Row
      key={`${item.kind}${item.id}`}
      icon={item.kind === "POINT" ? "location-outline" : "people-outline"}
      title={item.title}
      lines={[`${shortDay(item.date)}, ${item.from} to ${item.to}`, item.where, `${item.orders} ${item.orders === 1 ? "order" : "orders"}`]}
      pill={pillOf(item)}
      onPress={() => router.push(`/(kitchen)/kitchen-group?kind=${item.kind}&id=${encodeURIComponent(item.id)}` as never)}
    />
  ));
  return (
    <SetupScreen title={TITLE} onBack={back}>
      {data.upcoming.length === 0 ? (
        <Notice tone="info" title="No group deliveries yet" action="Open your calendar" onAction={() => router.push("/(kitchen)/kitchen-calendar" as never)}>
          Hand over many orders at one place, like a church or an office. Open a cooking day and add a collection point. Buyers can also start a group order from your store. It shows here when someone pays.
        </Notice>
      ) : list(data.upcoming)}
      {data.past.length > 0 ? <Heading>Last two weeks</Heading> : null}
      {list(data.past)}
    </SetupScreen>
  );
}
