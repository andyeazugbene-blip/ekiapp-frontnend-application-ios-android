import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "expo-router";

import { ChoiceCard, Hint, Notice, SetupScreen } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { earlyAccessService, type SellerEarlyAccess } from "../../services/webOrderService";
import { classifyFailure } from "../../utils/disputeHelpers";
import { goBackOrReplace } from "../../utils/navigation";

const LABELS: Record<number, string> = { 0: "Off", 1: "1 hour", 3: "3 hours", 24: "24 hours" };

/** Handbook AD09: "Early access for app followers". */
export default function EarlyAccessScreen() {
  const router = useRouter();
  const [data, setData] = useState<SellerEarlyAccess | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [hours, setHours] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  const load = useCallback(() => {
    setFailure(null);
    earlyAccessService.seller().then((answer) => { setData(answer); setHours(answer.hours); }).catch(setFailure);
  }, []);
  useEffect(load, [load]);

  const save = async () => {
    setError("");
    setSaved(false);
    setBusy(true);
    try {
      const answer = await earlyAccessService.update(hours);
      setData(answer);
      setSaved(true);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "We couldn't save that. Try again.");
    } finally {
      setBusy(false);
    }
  };

  if (failure) return <FailureState failure={classifyFailure(failure)} onRetry={load} />;
  if (!data) return <LoadingState label="Loading early access…" />;

  return (
    <SetupScreen title="Early access" subtitle="App followers can order before your link goes public" onBack={() => goBackOrReplace(router, "/(vendor)/grow-sales" as any)} action="Save" onAction={save} busy={busy} error={error}>
      {!data.platformOn ? <Notice tone="wait" title="Not switched on yet">Eki hasn't switched on early access yet. Your choice is saved and starts when they do.</Notice> : null}
      {saved ? <Notice tone="good" title="Saved">Applies to cooking days you publish from now on.</Notice> : null}
      {data.choices.map((choice) => (
        <ChoiceCard
          key={choice}
          title={LABELS[choice] ?? `${choice} hours`}
          body={choice === 0 ? "Everyone can order as soon as you publish" : `Your link opens to everyone ${LABELS[choice]} after you publish`}
          selected={hours === choice}
          onPress={() => setHours(choice)}
        />
      ))}
      <Hint>{data.followers === 0
        ? "You have no followers yet. Share your store link so buyers can follow you. When you publish a cooking day, followers hear first in the Eki app."
        : `When you publish a cooking day, your ${data.followers === 1 ? "follower hears" : `${data.followers} followers hear`} first in the Eki app. Waitlist emails go out once the link is public.`}</Hint>
    </SetupScreen>
  );
}
