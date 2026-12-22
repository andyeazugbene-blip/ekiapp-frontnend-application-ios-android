import React, { useCallback, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";

import { Row, type PillTone } from "../../components/home-cook/KitchenRows";
import { Notice, SetupScreen } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { seasonService, type Season } from "../../services/sellerGrowthService";
import { classifyFailure } from "../../utils/disputeHelpers";
import { goBackOrReplace } from "../../utils/navigation";

const TITLE = "Plan a seasonal menu";
const PILLS: Record<Season["state"], { text: string; tone: PillTone }> = {
  DRAFT: { text: "Draft", tone: "plain" },
  OPEN: { text: "Taking orders", tone: "good" },
  CLOSED: { text: "Closed", tone: "plain" },
};

/** Handbook M08 and M16: Christmas, Eid, Easter and other seasonal pre-orders. */
export default function SeasonsScreen() {
  const router = useRouter();
  const [data, setData] = useState<{ platformOn: boolean; items: Season[] } | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const load = useCallback(() => {
    setFailure(null);
    seasonService.list().then(setData).catch(setFailure);
  }, []);
  useFocusEffect(load);

  const back = () => goBackOrReplace(router, "/(vendor)/grow-sales" as never);
  if (failure) return <SetupScreen title={TITLE} onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={load} /></SetupScreen>;
  if (!data) return <SetupScreen title={TITLE} onBack={back}><LoadingState label="Loading your pages…" /></SetupScreen>;

  return (
    <SetupScreen title={TITLE} subtitle="Open your festive pre-orders" onBack={back} action="Plan a season" onAction={() => router.push(`/(vendor)/season?plan=${Date.now()}` as never)} actionDisabled={!data.platformOn}>
      {!data.platformOn ? <Notice tone="wait" title="Not switched on yet">Eki hasn't switched on seasonal pages yet.</Notice> : null}
      {data.items.length === 0 ? (
        <Notice tone="info" title="One link for the whole season">Put your cooking days, foodstuffs and party orders for Christmas, Eid, Easter or any occasion on one page, with one closing date.</Notice>
      ) : data.items.map((item) => (
        <Row key={item.id} icon="calendar-outline" title={item.title} pill={PILLS[item.state]} lines={[item.eventText, item.state === "CLOSED" ? null : `Orders close ${item.orderByText}`]} onPress={() => router.push(`/(vendor)/season?id=${encodeURIComponent(item.id)}` as never)} />
      ))}
    </SetupScreen>
  );
}
