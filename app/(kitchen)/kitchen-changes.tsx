import React, { useCallback, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";

import { Row, type PillTone } from "../../components/home-cook/KitchenRows";
import { Heading, Hint, Notice, SetupScreen } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { money } from "../../services/kitchenService";
import { kitchenToolsService, type ChangeOutcome, type KitchenChange } from "../../services/kitchenToolsService";
import { classifyFailure } from "../../utils/disputeHelpers";

const TITLE = "Refunds and new dates";
const LOOK: Record<ChangeOutcome, { text: string; tone: PillTone }> = {
  WAITING: { text: "Waiting for an answer", tone: "wait" },
  MOVED: { text: "New date accepted", tone: "good" },
  REFUNDING: { text: "Refund on its way", tone: "wait" },
  REFUNDED: { text: "Refunded", tone: "good" },
  RELEASED: { text: "Nothing was paid", tone: "plain" },
  FAILED: { text: "Refund stuck. Eki is on it.", tone: "bad" },
};

/** What happened to each buyer after a cook changed plans. */
export default function KitchenChangesScreen() {
  const router = useRouter();
  const [changes, setChanges] = useState<KitchenChange[] | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const load = useCallback(async () => {
    setFailure(null);
    try {
      setChanges((await kitchenToolsService.changes()).items);
    } catch (err) {
      setFailure(err);
    }
  }, []);
  useFocusEffect(useCallback(() => void load(), [load]));

  const back = () => (router.canGoBack() ? router.back() : router.replace("/(kitchen)/kitchen-prep" as never));
  if (failure) return <SetupScreen title={TITLE} onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!changes) return <SetupScreen title={TITLE} onBack={back}><LoadingState label="Loading..." /></SetupScreen>;

  return (
    <SetupScreen title={TITLE} onBack={back}>
      {changes.length === 0 ? <Hint>If you ever have to cancel or move an order, you'll see each buyer's answer and refund here.</Hint> : null}
      {changes.map((change) => {
        const waiting = change.orders.filter((order) => order.outcome === "WAITING").length;
        return (
          <React.Fragment key={change.id}>
            <Heading>{change.kind === "MOVE" ? `${change.dayName}: new date offered` : `${change.dayName}: cancelled`}</Heading>
            {change.newWhen ? <Hint>{change.newWhen}</Hint> : null}
            {change.reason === "NOT_ENOUGH_ORDERS" ? <Hint>Not enough orders by the deadline, so Eki cancelled the day and refunded everyone in full.</Hint> : null}
            {change.reason === "STALL_OFF" ? <Hint>You cancelled a pop-up, so everyone who hadn't collected gets all their money back.</Hint> : null}
            {change.reason === "NOT_ENOUGH_AT_POINT" ? <Hint>Not enough people ordered for a collection point, so Eki refunded everyone collecting there in full.</Hint> : null}
            {waiting > 0 && change.answerBy ? <Notice tone="wait">{`${waiting} still to answer. Anyone who doesn't by ${new Date(change.answerBy).toLocaleString(undefined, { weekday: "long", hour: "2-digit", minute: "2-digit" })} is refunded.`}</Notice> : null}
            {change.orders.length === 0 ? <Hint>No Eki orders were affected.</Hint> : null}
            {change.orders.map((order) => <Row key={order.id} title={order.buyer} lines={[order.orderNumber]} pill={LOOK[order.outcome]} right={money(order.totalInCents, order.currency)} />)}
          </React.Fragment>
        );
      })}
    </SetupScreen>
  );
}
