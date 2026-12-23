import React, { useCallback, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";

import { Row } from "../../components/home-cook/KitchenRows";
import { Hint, Notice, SetupScreen } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { money, shortDay } from "../../services/kitchenService";
import { kitchenToolsService } from "../../services/kitchenToolsService";
import { classifyFailure } from "../../utils/disputeHelpers";
import { OUTSIDE_LOOK } from "./kitchen-outside-order";

const TITLE = "Orders you took yourself";

export default function KitchenOutsideOrdersScreen() {
  const router = useRouter();
  const [data, setData] = useState<Awaited<ReturnType<typeof kitchenToolsService.outsideOrders>> | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const load = useCallback(async () => {
    setFailure(null);
    try {
      setData(await kitchenToolsService.outsideOrders());
    } catch (err) {
      setFailure(err);
    }
  }, []);
  useFocusEffect(useCallback(() => void load(), [load]));

  const back = () => (router.canGoBack() ? router.back() : router.replace("/(kitchen)/kitchen-prep" as never));
  if (failure) return <SetupScreen title={TITLE} onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!data) return <SetupScreen title={TITLE} onBack={back}><LoadingState label="Loading..." /></SetupScreen>;
  const { outsideThisMonth: month } = data;

  return (
    <SetupScreen title={TITLE} onBack={back} action="Add an order" onAction={() => router.push("/(kitchen)/kitchen-order-add" as never)}>
      {month.orders > 0 ? <Notice tone="info" title={`${money(month.totalInCents, month.currency)} paid to you this month`}>{`From ${month.orders} ${month.orders === 1 ? "order" : "orders"} outside Eki. It isn't part of your Eki balance.`}</Notice> : null}
      {data.items.length === 0 ? <Hint>Got an order on WhatsApp or Instagram? Add it here so your prep list and calendar stay right, and you never cook for more people than you can.</Hint> : null}
      {data.items.map((order) => (
        <Row
          key={order.id}
          title={order.buyerName}
          lines={[`${shortDay(order.date)}, ${order.from} to ${order.to}`, order.items.map((item) => `${item.quantity} × ${item.title}`).join(", ")]}
          pill={OUTSIDE_LOOK[order.state]}
          right={money(order.totalInCents, order.currency)}
          onPress={() => router.push(`/(kitchen)/kitchen-outside-order?id=${encodeURIComponent(order.id)}` as never)}
        />
      ))}
    </SetupScreen>
  );
}
