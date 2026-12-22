import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "expo-router";

import { ChoiceCard, Heading, Hint, Notice, SetupScreen, TextField } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { webOrderService, type SellerWelcomeOffer } from "../../services/webOrderService";
import { classifyFailure } from "../../utils/disputeHelpers";
import { goBackOrReplace } from "../../utils/navigation";

type Choice = "OFF" | "5" | "10" | "15" | "FIXED";

const minorFrom = (text: string): number | null => {
  const value = Number(text.replace(",", "."));
  return text.trim() && Number.isFinite(value) && value > 0 ? Math.round(value * 100) : null;
};
const textFrom = (minor: number | null) => (minor ? (minor / 100).toFixed(minor % 100 === 0 ? 0 : 2) : "");
const symbolOf = (currency: string) => {
  try { return new Intl.NumberFormat("en-GB", { style: "currency", currency }).formatToParts(0).find((part) => part.type === "currency")?.value ?? currency; }
  catch { return currency; }
};

/** Handbook AD08: Grow → App welcome offer. The seller pays for it; it comes off that order's payout. */
export default function AppWelcomeOfferScreen() {
  const router = useRouter();
  const [data, setData] = useState<SellerWelcomeOffer | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [choice, setChoice] = useState<Choice>("10");
  const [fixed, setFixed] = useState("");
  const [cap, setCap] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  const show = useCallback((answer: SellerWelcomeOffer) => {
    setData(answer);
    setChoice(!answer.enabled ? "OFF" : answer.kind === "FIXED" ? "FIXED" : (String(answer.percent) as Choice));
    setFixed(textFrom(answer.fixedMinor));
    setCap(textFrom(answer.capMinor));
  }, []);

  const load = useCallback(() => {
    setFailure(null);
    webOrderService.seller().then(show).catch(setFailure);
  }, [show]);
  useEffect(load, [load]);

  const save = async () => {
    setError("");
    setSaved(false);
    const fixedMinor = minorFrom(fixed);
    const capMinor = minorFrom(cap);
    if (choice === "FIXED" && !fixedMinor) return setError("Enter the amount off.");
    if (cap.trim() && !capMinor) return setError("Enter the most off as an amount, or leave it empty.");
    setBusy(true);
    try {
      show(await webOrderService.updateSeller(
        choice === "OFF" ? { enabled: false, kind: "PERCENT", percent: data?.percent ?? 10 }
          : choice === "FIXED" ? { enabled: true, kind: "FIXED", fixedMinor }
          : { enabled: true, kind: "PERCENT", percent: Number(choice), capMinor },
      ));
      setSaved(true);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "We couldn't save that. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const back = () => goBackOrReplace(router, "/(vendor)/grow-sales" as any);
  if (failure) return <FailureState failure={classifyFailure(failure)} onRetry={load} />;
  if (!data) return <LoadingState label="Loading your offer…" />;
  const symbol = symbolOf(data.currency);
  const month = data.thisMonth;

  return (
    <SetupScreen title="App welcome offer" subtitle="Give web buyers a reason to follow you in the app" onBack={back} action="Save" onAction={save} busy={busy} error={error}>
      {!data.platformOn ? <Notice tone="wait" title="Not switched on yet">Eki hasn't switched on welcome offers yet. Your choice is saved and starts when they do.</Notice> : null}
      {saved ? <Notice tone="good" title="Saved">Invitations show the new offer within a minute. Offers already given keep their terms until they end.</Notice> : null}
      <Heading>What web buyers get on their next order in the app</Heading>
      {(["5", "10", "15"] as const).map((percent) => (
        <ChoiceCard key={percent} title={`${percent}% off`} selected={choice === percent} onPress={() => setChoice(percent)} note={percent === "10" ? "Suggested" : null} />
      ))}
      <ChoiceCard title="Fixed amount" body={`A set amount off, such as ${symbol}3`} selected={choice === "FIXED"} onPress={() => setChoice("FIXED")} />
      <ChoiceCard title="Off" body="Invitations lead with live updates instead" selected={choice === "OFF"} onPress={() => setChoice("OFF")} />
      {choice === "FIXED" ? <TextField label={`Amount off (${symbol})`} value={fixed} onChange={setFixed} keyboardType="decimal-pad" maxLength={6} /> : null}
      {choice === "5" || choice === "10" || choice === "15" ? (
        <TextField label={`Up to (${symbol}), optional`} value={cap} onChange={setCap} keyboardType="decimal-pad" maxLength={6} hint="Leave empty for no limit." />
      ) : null}
      <Hint>{`Lasts ${data.days} days from the web order. One per buyer. You pay for the discount. It comes off that order's payout.`}</Hint>
      <Hint>{`${month.savedToApp} of ${month.webBuyers} web buyers got the app this month${month.used ? `, and ${month.used} used the offer` : ""}.`}</Hint>
    </SetupScreen>
  );
}
