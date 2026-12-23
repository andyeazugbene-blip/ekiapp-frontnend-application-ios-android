import React, { useCallback, useEffect, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";

import { AskFirst, KitchenButton } from "../components/home-cook/KitchenRows";
import { MessageCard } from "../components/home-cook/MessageCard";
import { LinkButton, Notice, SetupScreen } from "../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../components/shared/ScreenStates";
import { campaignService, type StoreMessage } from "../services/sellerCampaignService";
import { classifyFailure } from "../utils/disputeHelpers";
import { goBackOrReplace } from "../utils/navigation";

/** A store's message, opened from a phone alert or the notifications list. */
export default function StoreMessageScreen() {
  const router = useRouter();
  const { token } = useLocalSearchParams<{ token?: string }>();
  const [message, setMessage] = useState<StoreMessage | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    setFailure(null);
    campaignService.openMessage(token ?? "").then(setMessage).catch(setFailure);
  }, [token]);
  useEffect(load, [load]);

  const back = () => goBackOrReplace(router, "/(buyer)" as never);
  const title = message?.storeName ?? "Message";
  if (failure) return <SetupScreen title={title} onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={load} /></SetupScreen>;
  if (!message) return <SetupScreen title={title} onBack={back}><LoadingState label="Opening…" /></SetupScreen>;

  const store = `/store/${encodeURIComponent(message.storeSlug)}${message.code ? `?promo=${encodeURIComponent(message.code)}` : ""}`;
  const stop = async () => {
    setBusy(true);
    setError("");
    try {
      await campaignService.stopMessages(token ?? "");
      setMessage({ ...message, stopped: true });
      setAsking(false);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "We couldn't save that. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <SetupScreen title={title} onBack={back} error={error}>
      <MessageCard from={message.storeName} title={message.title} message={message.message} fact={message.fact} codeLine={message.codeLine} />
      {message.gone ? <Notice tone="wait">{message.gone}</Notice> : null}
      <KitchenButton title={message.gone ? "See what's on now" : message.button} onPress={() => router.push((message.itemId && !message.code ? `/(buyer)/product-detail?id=${encodeURIComponent(message.itemId)}` : store) as never)} />
      {message.stopped ? (
        <Notice tone="good">{`${message.storeName} won't send you offers or reminders. You'll still hear about your orders.`}</Notice>
      ) : asking ? (
        <AskFirst question={`Stop messages from ${message.storeName}?`} body="You'll still hear about orders you place." yes="Stop messages" no="Keep them" busy={busy} onYes={() => void stop()} onNo={() => setAsking(false)} />
      ) : (
        <LinkButton title="Stop messages from this store" onPress={() => setAsking(true)} />
      )}
    </SetupScreen>
  );
}
