import React, { useCallback, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";

import { Row } from "../../components/home-cook/KitchenRows";
import { Heading, Notice, SetupScreen } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { shortDay } from "../../services/kitchenService";
import { togetherLook, togetherService, type TogetherSummary } from "../../services/togetherService";
import { classifyFailure } from "../../utils/disputeHelpers";

const TITLE = "Cook together";

/** Every day this kitchen shares, or was asked to share, with another one. */
export default function KitchenTogetherScreen() {
  const router = useRouter();
  const [data, setData] = useState<{ on: boolean; items: TogetherSummary[] } | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const load = useCallback(async () => {
    try {
      setData(await togetherService.list());
      setFailure(null);
    } catch (err) {
      setFailure(err);
    }
  }, []);
  useFocusEffect(useCallback(() => void load(), [load]));

  const back = () => (router.canGoBack() ? router.back() : router.replace("/(kitchen)/kitchen-prep" as never));
  if (failure) return <SetupScreen title={TITLE} onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!data) return <SetupScreen title={TITLE} onBack={back}><LoadingState label="Loading..." /></SetupScreen>;

  const past = (item: TogetherSummary) => item.over || item.status === "DECLINED" || item.status === "ENDED";
  const upcoming = data.items.filter((item) => !past(item)).reverse();
  const done = data.items.filter(past);
  const row = (item: TogetherSummary) => (
    <Row key={item.id} icon="people-outline" title={item.with} lines={[shortDay(item.date)]} pill={togetherLook(item)} onPress={() => router.push(`/(kitchen)/kitchen-together-day?id=${encodeURIComponent(item.id)}` as never)} />
  );
  return (
    <SetupScreen title={TITLE} subtitle="One cooking day, two kitchens" onBack={back} action={data.on ? "Invite a seller" : undefined} onAction={() => router.push("/(kitchen)/kitchen-together-invite" as never)}>
      {!data.on ? <Notice tone="info">You can't send new invites right now.</Notice> : null}
      {data.on && upcoming.length === 0 ? <Notice tone="info" title="Cook with a seller you know">You each sell your own dishes on the same day. Buyers see both menus on one page and pay once. Each of you gets paid for what you make.</Notice> : null}
      {upcoming.map(row)}
      {done.length > 0 ? <Heading>Before</Heading> : null}
      {done.map(row)}
    </SetupScreen>
  );
}
