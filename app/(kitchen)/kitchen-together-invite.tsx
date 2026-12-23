import React, { useCallback, useState } from "react";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";

import { ChoiceCard, FieldTitle, LinkButton, Notice, SetupScreen, TextField } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { shortDay } from "../../services/kitchenService";
import { reasonOf } from "../../services/kitchenToolsService";
import { togetherService, type ShareableDay } from "../../services/togetherService";
import { classifyFailure } from "../../utils/disputeHelpers";

const TITLE = "Cook together";

/** GL11: ask another kitchen to cook on one of your cooking days. */
export default function KitchenTogetherInviteScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ day?: string }>();
  const [days, setDays] = useState<ShareableDay[] | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [store, setStore] = useState("");
  const [dayId, setDayId] = useState<string | null>(params.day ?? null);
  const [message, setMessage] = useState("");
  const [agree, setAgree] = useState(false);

  const load = useCallback(async () => {
    try {
      const { days: open } = await togetherService.list();
      setDays(open);
      setFailure(null);
      setDayId((current) => (open.some((day) => day.id === current) ? current : open.length === 1 ? open[0].id : null));
    } catch (err) {
      setFailure(err);
    }
  }, []);
  useFocusEffect(useCallback(() => void load(), [load]));

  const back = () => (router.canGoBack() ? router.back() : router.replace("/(kitchen)/kitchen-together" as never));
  if (failure && !days) return <SetupScreen title={TITLE} onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!days) return <SetupScreen title={TITLE} onBack={back}><LoadingState label="Loading..." /></SetupScreen>;

  const send = async () => {
    if (busy) return;
    if (!store.trim()) return setError("Add the seller's store link or name.");
    if (!dayId) return setError("Choose a cooking day.");
    if (!agree) return setError("Tick how each of you gets paid.");
    setBusy(true);
    setError(null);
    try {
      const saved = await togetherService.invite({ store: store.trim(), dayId, message: message.trim(), agree });
      router.replace(`/(kitchen)/kitchen-together-day?id=${encodeURIComponent(saved.id)}` as never);
    } catch (err) {
      setError(reasonOf(err, "We couldn't send your invite. Try again."));
    } finally {
      setBusy(false);
    }
  };
  const edit = <T,>(set: (value: T) => void) => (value: T) => { setError(null); set(value); };
  const newDay = () => router.push("/(kitchen)/kitchen-day" as never);

  return (
    <SetupScreen title={TITLE} subtitle="Host one cooking day with another Eki seller you know. Each of you sells your own dishes and gets paid for them." onBack={back} action="Send invite" onAction={() => void send()} busy={busy} error={error}>
      <TextField label="Invite a seller" value={store} onChange={edit(setStore)} placeholder="Store link or name" hint="They need a kitchen on Eki that sells cooking days." autoCapitalize="none" maxLength={300} />
      <FieldTitle>Which cooking day?</FieldTitle>
      {days.length === 0 ? <Notice tone="info" title="You need a cooking day first" action="Create a cooking day" onAction={newDay}>Choose the date and your own dishes. You can keep it as a draft until they answer.</Notice> : null}
      {days.map((day) => (
        <ChoiceCard key={day.id} title={shortDay(day.date)} body={[day.name, `${day.meals} ${day.meals === 1 ? "meal" : "meals"}`, day.status === "OPEN" ? "Taking orders" : "Draft"].filter(Boolean).join(" · ")} selected={dayId === day.id} onPress={() => edit(setDayId)(day.id)} />
      ))}
      {days.length > 0 ? <LinkButton title="Create another cooking day" onPress={newDay} /> : null}
      <TextField label="Message (optional)" value={message} onChange={edit(setMessage)} multiline maxLength={300} placeholder="Shall we cook together that day?" />
      <Notice tone="info" title="Each of you runs your own part">You each choose your own dishes, times, collection and delivery. Buyers choose from both menus and pay once.</Notice>
      <ChoiceCard multiple title="Each seller is paid for the items they make" body="Your buyers' money for your dishes goes to you. Theirs goes to them." selected={agree} onPress={() => edit(setAgree)(!agree)} />
    </SetupScreen>
  );
}
