import React, { useCallback, useEffect, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";

import { MonthGrid } from "../../components/home-cook/KitchenInputs";
import { AskFirst, Row } from "../../components/home-cook/KitchenRows";
import { Chips, ChoiceCard, FieldTitle, Heading, Hint, LinkButton, Notice, SetupScreen, TextField } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { addDays } from "../../services/kitchenService";
import { firstOrderService, type FirstOrderOffer, type FirstOrderOptions, type FirstOrderView } from "../../services/sellerGrowthService";
import { classifyFailure } from "../../utils/disputeHelpers";
import { minorFrom, symbolOf } from "../../utils/moneyInput";
import { goBackOrReplace } from "../../utils/navigation";

const TITLE = "First-order offer";
const buyers = (count: number) => `${count} new ${count === 1 ? "buyer" : "buyers"}`;
const lines = (offer: FirstOrderOffer) => [
  `Covers: ${offer.covers}`,
  offer.minimum ? `On orders of ${offer.minimum} or more` : null,
  `Until ${offer.until}`,
];

/** Handbook M06 "Give new buyers a reason to try your cooking". The seller pays, up to a budget they set. */
export default function FirstOrderOfferScreen() {
  const router = useRouter();
  const [view, setView] = useState<FirstOrderView | null>(null);
  const [options, setOptions] = useState<FirstOrderOptions | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [kind, setKind] = useState<"PERCENT" | "FIXED">("PERCENT");
  const [percent, setPercent] = useState(10);
  const [cap, setCap] = useState("");
  const [fixed, setFixed] = useState("");
  const [minimum, setMinimum] = useState("");
  const [budget, setBudget] = useState("");
  const [scope, setScope] = useState<"ALL" | "ITEMS" | "DAY">("ALL");
  const [productIds, setProductIds] = useState<string[]>([]);
  const [cookingDayId, setCookingDayId] = useState<string | null>(null);
  const [endsOn, setEndsOn] = useState<string | null>(null);
  const [month, setMonth] = useState("");
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    setFailure(null);
    Promise.all([firstOrderService.view(), firstOrderService.options()]).then(([nextView, nextOptions]) => {
      setView(nextView);
      setOptions(nextOptions);
      const end = addDays(nextOptions.today, 30);
      setEndsOn((chosen) => chosen ?? end);
      setMonth((shown) => shown || end.slice(0, 7));
    }).catch(setFailure);
  }, []);
  useFocusEffect(load);
  // A message about a missing answer goes as soon as the seller changes something.
  useEffect(() => setError(""), [kind, percent, cap, fixed, minimum, budget, scope, productIds, cookingDayId, endsOn]);

  const act = async (work: () => Promise<FirstOrderView>) => {
    setError("");
    setBusy(true);
    try {
      setView(await work());
      setAsking(false);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "That didn't work. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const start = () => {
    const capMinor = minorFrom(cap);
    const fixedMinor = minorFrom(fixed);
    if (kind === "PERCENT" && !capMinor) return setError("Enter the most you'll take off one order.");
    if (kind === "FIXED" && !fixedMinor) return setError("Enter the amount off.");
    if (minimum.trim() && !minorFrom(minimum)) return setError("Enter the smallest order as an amount, or leave it empty.");
    if (!minorFrom(budget)) return setError("Enter your budget.");
    if (scope === "ITEMS" && productIds.length === 0) return setError("Choose at least one item.");
    if (scope === "DAY" && !cookingDayId) return setError("Choose the cooking day.");
    if (!endsOn) return setError("Choose the last day.");
    void act(() => firstOrderService.start({
      kind,
      ...(kind === "PERCENT" ? { percent, capMinor } : { fixedMinor }),
      minOrderMinor: minorFrom(minimum),
      budgetMinor: minorFrom(budget),
      scope,
      ...(scope === "ITEMS" ? { productIds } : {}),
      ...(scope === "DAY" ? { cookingDayId } : {}),
      endsOn,
    }));
  };

  const back = () => goBackOrReplace(router, "/(vendor)/grow-sales" as never);
  if (failure) return <SetupScreen title={TITLE} onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={load} /></SetupScreen>;
  if (!view || !options) return <SetupScreen title={TITLE} onBack={back}><LoadingState label="Loading your offer…" /></SetupScreen>;

  const current = view.current;
  const past = view.past.length ? (
    <>
      <Heading>Earlier offers</Heading>
      {view.past.map((offer) => <Row key={offer.id} icon="time-outline" title={offer.offer} lines={[`${buyers(offer.newBuyers)} · ${offer.used} of ${offer.budget} used`]} />)}
    </>
  ) : null;

  if (current?.state === "OPEN") {
    return (
      <SetupScreen title={TITLE} subtitle="Running now" onBack={back}>
        <Row icon="gift-outline" title={current.offer} pill={{ text: "Running", tone: "good" }} lines={lines(current)} />
        <Row icon="people-outline" title={buyers(current.newBuyers)} lines={[
          `${current.used} of ${current.budget} used`,
          current.held ? `${current.held} held for orders being paid now` : null,
          `${current.left} left, enough for at least ${current.coversAtLeast} more ${current.coversAtLeast === 1 ? "order" : "orders"}`,
        ]} />
        <Hint>The terms can't change while it runs, so every buyer gets what they were shown. To change it, end it and start a new one.</Hint>
        {error ? <Notice tone="bad" title="That didn't work">{error}</Notice> : null}
        {asking ? (
          <AskFirst question="End this offer now?" body="It disappears from your store straight away. Orders already placed keep their discount." yes="End offer" no="Keep it" busy={busy} onYes={() => void act(firstOrderService.end)} onNo={() => setAsking(false)} />
        ) : <LinkButton title="End offer" onPress={() => setAsking(true)} />}
        {past}
      </SetupScreen>
    );
  }

  const symbol = symbolOf(view.currency);
  return (
    <SetupScreen title={TITLE} subtitle="Give new buyers a reason to try your cooking" onBack={back} action="Start offer" onAction={start} busy={busy} actionDisabled={!view.platformOn} error={error}>
      {!view.platformOn ? <Notice tone="wait" title="Not switched on yet">Eki hasn't switched on first-order offers yet.</Notice> : null}
      {current ? <Notice tone="info" title={current.state === "USED_UP" ? "Your budget is used up" : "Your last offer has ended"}>{`${current.offer}. ${buyers(current.newBuyers)}, ${current.used} used. Start a new one below.`}</Notice> : null}
      <Hint>For people who have never ordered from you. You fund this discount. It comes off your earnings for these orders. Each buyer can use it once.</Hint>
      <Heading>Discount</Heading>
      <ChoiceCard title="Percentage off" selected={kind === "PERCENT"} onPress={() => { setKind("PERCENT"); setError(""); }} />
      <ChoiceCard title="Fixed amount off" selected={kind === "FIXED"} onPress={() => { setKind("FIXED"); setError(""); }} />
      {kind === "PERCENT" ? (
        <>
          <Chips label="Percent off" options={options.percents.map((value) => ({ value: String(value), label: `${value}%` }))} selected={[String(percent)]} onToggle={(value) => setPercent(Number(value))} />
          <TextField label={`Most off one order (${symbol})`} value={cap} onChange={setCap} keyboardType="decimal-pad" maxLength={6} />
        </>
      ) : <TextField label={`Amount off (${symbol})`} value={fixed} onChange={setFixed} keyboardType="decimal-pad" maxLength={6} />}
      <TextField label={kind === "FIXED" ? `Smallest order (${symbol})` : `Smallest order (${symbol}), optional`} value={minimum} onChange={setMinimum} keyboardType="decimal-pad" maxLength={7} hint={kind === "FIXED" ? "At least twice the amount off." : undefined} />
      <Heading>What it covers</Heading>
      <ChoiceCard title="Everything you sell" selected={scope === "ALL"} onPress={() => setScope("ALL")} />
      <ChoiceCard title="Only some items" selected={scope === "ITEMS"} onPress={() => setScope("ITEMS")} />
      {scope === "ITEMS" ? (options.items.length
        ? <Chips label="Items" options={options.items.map((item) => ({ value: item.id, label: item.title }))} selected={productIds} onToggle={(id) => setProductIds((ids) => (ids.includes(id) ? ids.filter((entry) => entry !== id) : [...ids, id]))} />
        : <Hint>You have nothing on sale yet.</Hint>) : null}
      <ChoiceCard title="One cooking day" selected={scope === "DAY"} onPress={() => setScope("DAY")} />
      {scope === "DAY" ? (options.cookingDays.length
        ? <Chips label="Cooking day" options={options.cookingDays.map((day) => ({ value: day.id, label: day.title }))} selected={cookingDayId ? [cookingDayId] : []} onToggle={setCookingDayId} />
        : <Hint>No cooking day is taking orders right now.</Hint>) : null}
      <Heading>Your limit</Heading>
      <TextField label={`Total budget (${symbol})`} value={budget} onChange={setBudget} keyboardType="decimal-pad" maxLength={7} hint="The offer closes by itself when this is used up. You never pay more." />
      <FieldTitle>Last day</FieldTitle>
      <MonthGrid month={month} onMonth={setMonth} selected={endsOn} onSelect={(day) => (day <= options.lastDay ? (setEndsOn(day), setError("")) : setError("Choose a day in the next 90 days."))} today={options.today} />
      {past}
    </SetupScreen>
  );
}
