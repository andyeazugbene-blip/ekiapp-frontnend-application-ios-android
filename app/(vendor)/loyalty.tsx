import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "expo-router";

import { Stepper } from "../../components/home-cook/KitchenRows";
import { ChoiceCard, Heading, Hint, Notice, SetupScreen, TextField } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { loyaltyService, type SellerLoyalty } from "../../services/webOrderService";
import { classifyFailure } from "../../utils/disputeHelpers";
import { goBackOrReplace } from "../../utils/navigation";

const minorFrom = (text: string): number | null => {
  const value = Number(text.replace(",", "."));
  return text.trim() && Number.isFinite(value) && value > 0 ? Math.round(value * 100) : null;
};
const textFrom = (minor: number | null) => (minor ? (minor / 100).toFixed(minor % 100 === 0 ? 0 : 2) : "");
const symbolOf = (currency: string) => {
  try { return new Intl.NumberFormat("en-GB", { style: "currency", currency }).formatToParts(0).find((part) => part.type === "currency")?.value ?? currency; }
  catch { return currency; }
};

/** Handbook M13 "Reward your regulars": a stamp card the seller pays for. */
export default function LoyaltyScreen() {
  const router = useRouter();
  const [data, setData] = useState<SellerLoyalty | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [enabled, setEnabled] = useState(true);
  const [needed, setNeeded] = useState(5);
  const [kind, setKind] = useState<"PERCENT" | "FIXED">("PERCENT");
  const [percent, setPercent] = useState(10);
  const [fixed, setFixed] = useState("");
  const [cap, setCap] = useState("");
  const [minimum, setMinimum] = useState("");
  const [days, setDays] = useState(60);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  const show = useCallback((answer: SellerLoyalty) => {
    setData(answer);
    setEnabled(answer.created ? answer.enabled : true);
    setNeeded(answer.stampsNeeded);
    setKind(answer.kind);
    setPercent(answer.percent ?? 10);
    setFixed(textFrom(answer.fixedMinor));
    setCap(textFrom(answer.capMinor));
    setMinimum(textFrom(answer.minOrderMinor));
    setDays(answer.rewardDays);
  }, []);

  const load = useCallback(() => {
    setFailure(null);
    loyaltyService.seller().then(show).catch(setFailure);
  }, [show]);
  useEffect(load, [load]);

  const save = async () => {
    setError("");
    setSaved(false);
    const fixedMinor = minorFrom(fixed);
    if (kind === "FIXED" && !fixedMinor) return setError("Enter the amount off.");
    if (cap.trim() && !minorFrom(cap)) return setError("Enter the most off as an amount, or leave it empty.");
    if (minimum.trim() && !minorFrom(minimum)) return setError("Enter the minimum order as an amount, or leave it empty.");
    setBusy(true);
    try {
      show(await loyaltyService.updateSeller({
        enabled,
        stampsNeeded: needed,
        minOrderMinor: minorFrom(minimum),
        kind,
        ...(kind === "FIXED" ? { fixedMinor } : { percent, capMinor: minorFrom(cap) }),
        rewardDays: days,
      }));
      setSaved(true);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "We couldn't save that. Try again.");
    } finally {
      setBusy(false);
    }
  };

  if (failure) return <FailureState failure={classifyFailure(failure)} onRetry={load} />;
  if (!data) return <LoadingState label="Loading your rewards…" />;
  const symbol = symbolOf(data.currency);

  return (
    <SetupScreen title="Reward your regulars" subtitle="A stamp for every finished order" onBack={() => goBackOrReplace(router, "/(vendor)/grow-sales" as any)} action={data.created ? "Save" : "Create reward"} onAction={save} busy={busy} error={error}>
      {!data.platformOn ? <Notice tone="wait" title="Not switched on yet">Eki hasn't switched on stamp cards yet. Your choice is saved and starts when they do.</Notice> : null}
      {saved ? <Notice tone="good" title="Saved">Changes apply to new rewards. Rewards already earned keep their terms.</Notice> : null}
      <ChoiceCard title="On" body="Buyers collect stamps on finished orders" selected={enabled} onPress={() => setEnabled(true)} />
      <ChoiceCard title="Off" body="No new stamps. Earned rewards can still be used until they end." selected={!enabled} onPress={() => setEnabled(false)} />
      <Heading>Qualifying purchases</Heading>
      <Stepper label="Finished orders for one reward" value={needed} min={2} max={20} onChange={setNeeded} />
      <TextField label={`Minimum order (${symbol}), optional`} value={minimum} onChange={setMinimum} keyboardType="decimal-pad" maxLength={7} hint="Smaller orders don't get a stamp." />
      <Heading>Reward</Heading>
      <ChoiceCard title="Percentage off" selected={kind === "PERCENT"} onPress={() => { setKind("PERCENT"); setError(""); }} />
      <ChoiceCard title="Fixed amount off" selected={kind === "FIXED"} onPress={() => { setKind("FIXED"); setError(""); }} />
      {kind === "PERCENT" ? (
        <>
          <Stepper label="Percent off" value={percent} min={5} max={50} onChange={setPercent} />
          <TextField label={`Up to (${symbol}), optional`} value={cap} onChange={setCap} keyboardType="decimal-pad" maxLength={6} />
        </>
      ) : (
        <TextField label={`Amount off (${symbol})`} value={fixed} onChange={setFixed} keyboardType="decimal-pad" maxLength={6} />
      )}
      <Stepper label="Days a reward lasts" value={days} min={14} max={365} onChange={setDays} />
      <Hint>You pay for the reward. It comes off that order's payout. It's a discount on a next order with you, never cash. A refunded order loses its stamp.</Hint>
      {data.created ? (
        <Hint>{`${data.stats.collecting} ${data.stats.collecting === 1 ? "buyer is" : "buyers are"} collecting stamps. This month ${data.stats.givenThisMonth} earned a reward and ${data.stats.usedThisMonth} used one.`}</Hint>
      ) : (
        <Hint>Stamps count from orders finished after you create the reward.</Hint>
      )}
    </SetupScreen>
  );
}
