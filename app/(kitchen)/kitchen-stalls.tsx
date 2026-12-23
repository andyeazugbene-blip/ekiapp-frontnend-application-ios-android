import React, { useCallback, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";

import { Row } from "../../components/home-cook/KitchenRows";
import { Heading, Notice, SetupScreen } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { shortDay } from "../../services/kitchenService";
import { STALL_LOOK, stallService, type StallSummary } from "../../services/stallService";
import { classifyFailure } from "../../utils/disputeHelpers";

const TITLE = "Markets and pop-ups";

/** Every stall this kitchen has planned or worked. */
export default function KitchenStallsScreen() {
  const router = useRouter();
  const [data, setData] = useState<{ upcoming: StallSummary[]; past: StallSummary[] } | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const load = useCallback(async () => {
    try {
      setData(await stallService.list());
      setFailure(null);
    } catch (err) {
      setFailure(err);
    }
  }, []);
  useFocusEffect(useCallback(() => void load(), [load]));

  const back = () => (router.canGoBack() ? router.back() : router.replace("/(kitchen)/kitchen-prep" as never));
  if (failure) return <SetupScreen title={TITLE} onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!data) return <SetupScreen title={TITLE} onBack={back}><LoadingState label="Loading..." /></SetupScreen>;
  const row = (stall: StallSummary) => (
    <Row
      key={stall.id}
      icon="storefront-outline"
      title={stall.name}
      lines={[`${shortDay(stall.date)}, ${stall.from} to ${stall.to}`, stall.area, stall.orders > 0 ? `${stall.orders} ${stall.orders === 1 ? "order" : "orders"} on Eki` : null]}
      pill={STALL_LOOK[stall.phase]}
      onPress={() => router.push(`/(kitchen)/kitchen-stall?id=${encodeURIComponent(stall.id)}` as never)}
    />
  );
  return (
    <SetupScreen title={TITLE} subtitle="Sell at your stall and take pre-orders" onBack={back} action="Create a pop-up" onAction={() => router.push("/(kitchen)/kitchen-stall-edit" as never)}>
      {data.upcoming.length === 0 ? <Notice tone="info" title="Selling at a market, festival or event?">Let buyers pre-order and collect from your stall. On the day, show one QR code: buyers scan, choose and pay on their phone.</Notice> : null}
      {data.upcoming.map(row)}
      {data.past.length > 0 ? <Heading>Past events</Heading> : null}
      {data.past.map(row)}
    </SetupScreen>
  );
}
