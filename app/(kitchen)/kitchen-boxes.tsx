import React, { useCallback, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";

import { Row, type PillTone } from "../../components/home-cook/KitchenRows";
import { Heading, Hint, Notice, SetupScreen } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { money } from "../../services/kitchenService";
import { EVERY, mealBoxService, type BoxStatus, type MealBoxSummary } from "../../services/mealBoxService";
import { classifyFailure } from "../../utils/disputeHelpers";

const TITLE = "Regular meal boxes";
const BOX_LOOK: Record<BoxStatus, { text: string; tone: PillTone }> = {
  DRAFT: { text: "Not published", tone: "wait" },
  LIVE: { text: "Taking new people", tone: "good" },
  CLOSED: { text: "No new people", tone: "plain" },
  ENDED: { text: "Ended", tone: "plain" },
};

/** Every meal box this kitchen offers, and how many people get it. */
export default function KitchenBoxesScreen() {
  const router = useRouter();
  const [items, setItems] = useState<MealBoxSummary[] | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const load = useCallback(async () => {
    try {
      setItems((await mealBoxService.list()).items);
      setFailure(null);
    } catch (err) {
      setFailure(err);
    }
  }, []);
  useFocusEffect(useCallback(() => void load(), [load]));

  const back = () => (router.canGoBack() ? router.back() : router.replace("/(kitchen)/kitchen-prep" as never));
  if (failure) return <SetupScreen title={TITLE} onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!items) return <SetupScreen title={TITLE} onBack={back}><LoadingState label="Loading..." /></SetupScreen>;
  const row = (box: MealBoxSummary) => (
    <Row
      key={box.id}
      icon="cube-outline"
      title={box.title}
      lines={[`${money(box.priceInCents, box.currency)} ${EVERY[box.frequency]}`, box.status === "DRAFT" ? null : `${box.active} active${box.paused ? `, ${box.paused} paused` : ""}`]}
      pill={BOX_LOOK[box.status]}
      onPress={() => router.push(`/(kitchen)/kitchen-box?id=${encodeURIComponent(box.id)}` as never)}
    />
  );
  const current = items.filter((box) => box.status !== "ENDED");
  const ended = items.filter((box) => box.status === "ENDED");
  return (
    <SetupScreen title={TITLE} subtitle="Orders that come back every week or month" onBack={back} action="New meal box" onAction={() => router.push("/(kitchen)/kitchen-box-edit" as never)}>
      {current.length === 0 ? <Notice tone="info" title="Cook for the same people every week">Buyers choose a day once and pay before each box. They can skip or cancel any time. You always know how many boxes to cook.</Notice> : null}
      {current.map(row)}
      {ended.length > 0 ? <Heading>Ended</Heading> : null}
      {ended.map(row)}
      {current.length > 0 ? <Hint>Each paid box also shows in your orders and in What to cook.</Hint> : null}
    </SetupScreen>
  );
}
