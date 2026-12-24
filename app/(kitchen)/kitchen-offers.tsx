import React, { useCallback, useEffect, useState } from "react";
import { Share, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";

import { MonthGrid } from "../../components/home-cook/KitchenInputs";
import { AskFirst, Row, type PillTone } from "../../components/home-cook/KitchenRows";
import { Chips, ChoiceCard, FieldTitle, Heading, Hint, LinkButton, Notice, SetupScreen, TextField } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { addDays } from "../../services/kitchenService";
import { mealOfferService, type MealOffer, type MealOfferKind, type MealOffersView } from "../../services/mealOfferService";
import { classifyFailure } from "../../utils/disputeHelpers";
import { minorFrom, symbolOf } from "../../utils/moneyInput";
import { goBackOrReplace } from "../../utils/navigation";

const KINDS: { value: MealOfferKind; title: string; line: string }[] = [
  { value: "PERCENT", title: "% off", line: "A percentage off your meals" },
  { value: "AMOUNT", title: "Amount off", line: "A set amount off each order" },
  { value: "DELIVERY", title: "Free delivery", line: "When you deliver the order yourself" },
  { value: "BUNDLE", title: "Bundle", line: "Money off meals bought together, like soup and swallow" },
  { value: "MORE", title: "Buy more, save more", line: "A percentage off when they buy several meals" },
];
const PERCENTS = [5, 10, 15, 20, 25, 30];
const STATE: Record<MealOffer["state"], { text: string; tone: PillTone }> = {
  RUNNING: { text: "Running", tone: "good" },
  USED_UP: { text: "Used up", tone: "wait" },
  ENDED: { text: "Ended", tone: "plain" },
};
const whole = (text: string): number | null => (/^\d{1,5}$/.test(text.trim()) && Number(text) > 0 ? Number(text) : null);

/** Handbook M11 "Create an offer". The cook pays for it; Eki takes nothing extra. */
export default function KitchenOffersScreen() {
  const router = useRouter();
  const [view, setView] = useState<MealOffersView | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [making, setMaking] = useState(false);
  const [ending, setEnding] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [kind, setKind] = useState<MealOfferKind>("PERCENT");
  const [percent, setPercent] = useState(10);
  const [amount, setAmount] = useState("");
  const [minMeals, setMinMeals] = useState("3");
  const [some, setSome] = useState(false);
  const [productIds, setProductIds] = useState<string[]>([]);
  const [minimum, setMinimum] = useState("");
  const [limit, setLimit] = useState("20");
  const [code, setCode] = useState("");
  const [endsOn, setEndsOn] = useState<string | null>(null);
  const [month, setMonth] = useState("");

  const load = useCallback(() => {
    setFailure(null);
    mealOfferService.list().then((next) => {
      setView(next);
      const end = addDays(next.today, 14);
      setEndsOn((day) => day ?? end);
      setMonth((shown) => shown || end.slice(0, 7));
    }).catch(setFailure);
  }, []);
  useFocusEffect(load);
  useEffect(() => setError(""), [kind, percent, amount, minMeals, some, productIds, minimum, limit, code, endsOn]);

  const act = async (work: () => Promise<MealOffersView>) => {
    setError("");
    setBusy(true);
    try {
      setView(await work());
      setMaking(false);
      setEnding(null);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "That didn't work. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const picksMeals = some || kind === "BUNDLE";
  const publish = () => {
    const off = minorFrom(amount);
    const least = minorFrom(minimum);
    const meals = whole(minMeals);
    const uses = whole(limit);
    if ((kind === "AMOUNT" || kind === "BUNDLE") && !off) return setError("Enter the amount off.");
    if (kind === "BUNDLE" && productIds.length < 2) return setError("Choose at least two meals for a bundle.");
    if (kind === "MORE" && (!meals || meals < 2)) return setError("Enter how many meals they need to buy, 2 or more.");
    if (picksMeals && productIds.length === 0) return setError("Choose at least one meal.");
    if (minimum.trim() && !least) return setError("Enter the minimum spend as an amount, or leave it empty.");
    if (kind === "AMOUNT" && (least ?? 0) < (off ?? 0) * 2) return setError("Set the minimum spend to at least twice the amount off.");
    if (!uses) return setError("Enter how many orders can use it.");
    if (!endsOn) return setError("Choose the last day.");
    void act(() => mealOfferService.create({
      kind,
      ...(kind === "PERCENT" || kind === "MORE" ? { value: percent } : kind === "DELIVERY" ? {} : { value: off ?? 0 }),
      productIds: picksMeals ? productIds : [],
      ...(kind === "MORE" ? { minMeals: meals ?? 2 } : {}),
      minOrderMinor: least,
      maxUses: uses,
      endsOn,
      ...(code ? { code } : {}),
    }));
  };

  const share = (offer: MealOffer) => {
    Share.share({ message: `${offer.offer} on my meals${offer.until ? ` until ${offer.until}` : ""}. Order here: ${offer.shareUrl}` }).catch(() => setError(`We couldn't open sharing. Your code is ${offer.code}.`));
  };

  const leave = () => goBackOrReplace(router, "/(vendor)/grow-sales" as never);
  if (failure) return <SetupScreen title="Offers on your meals" onBack={leave}><FailureState failure={classifyFailure(failure)} onRetry={load} /></SetupScreen>;
  if (!view) return <SetupScreen title="Offers on your meals" onBack={leave}><LoadingState label="Loading your offers…" /></SetupScreen>;

  const open = () => { setMaking(true); setCode(""); setProductIds([]); setSome(false); };
  if (!making && view.offers.length > 0) {
    return (
      <SetupScreen title="Offers on your meals" subtitle="Share a link, or give buyers the code" onBack={leave} action="Create an offer" onAction={open} error={error}>
        {view.offers.map((offer) => (
          <View key={offer.id}>
            <Row icon="pricetag-outline" title={offer.offer} pill={STATE[offer.state]} lines={[
              `Code ${offer.code}`,
              `On: ${offer.covers}`,
              offer.minimum ? `Minimum spend ${offer.minimum}` : null,
              `Used ${offer.used}${offer.limit === null ? "" : ` of ${offer.limit}`} times${offer.until ? ` · until ${offer.until}` : ""}`,
            ]} />
            {offer.state === "RUNNING" && ending !== offer.id ? (
              <>
                <LinkButton title="Share this offer" onPress={() => share(offer)} />
                <LinkButton title="End this offer" onPress={() => setEnding(offer.id)} />
              </>
            ) : null}
            {ending === offer.id ? <AskFirst question="End this offer now?" body="The code stops working straight away. Orders already placed keep their price." yes="End offer" no="Keep it" busy={busy} onYes={() => void act(() => mealOfferService.end(offer.id))} onNo={() => setEnding(null)} /> : null}
          </View>
        ))}
        <LinkButton title="First-order offer for new buyers" onPress={() => router.push("/(vendor)/first-order-offer" as never)} />
      </SetupScreen>
    );
  }

  const symbol = symbolOf(view.currency);
  const toggle = (id: string) => setProductIds((ids) => (ids.includes(id) ? ids.filter((entry) => entry !== id) : [...ids, id]));
  return (
    <SetupScreen title="Create an offer" subtitle="Give buyers a reason to order" onBack={making && view.offers.length ? () => setMaking(false) : leave} action="Publish offer" onAction={publish} busy={busy} actionDisabled={view.meals.length === 0} error={error}>
      {view.meals.length === 0 ? <Notice tone="wait" title="Put a meal on sale first">Offers work on the meals buyers can order.</Notice> : null}
      <Heading>Type</Heading>
      {KINDS.map((entry) => <ChoiceCard key={entry.value} title={entry.title} body={entry.line} selected={kind === entry.value} onPress={() => setKind(entry.value)} />)}
      {kind === "PERCENT" || kind === "MORE" ? <Chips label="Percent off" options={PERCENTS.map((value) => ({ value: String(value), label: `${value}%` }))} selected={[String(percent)]} onToggle={(value) => setPercent(Number(value))} /> : null}
      {kind === "AMOUNT" || kind === "BUNDLE" ? <TextField label={`Amount off (${symbol})`} value={amount} onChange={setAmount} keyboardType="decimal-pad" maxLength={6} /> : null}
      {kind === "MORE" ? <TextField label="How many meals they need to buy" value={minMeals} onChange={setMinMeals} keyboardType="number-pad" maxLength={2} /> : null}
      <Heading>Applies to</Heading>
      {kind === "BUNDLE" ? <Hint>Choose the meals that go together. Buyers need all of them for the same day.</Hint> : (
        <>
          <ChoiceCard title="All meals" selected={!some} onPress={() => setSome(false)} />
          <ChoiceCard title="Only some meals" selected={some} onPress={() => setSome(true)} />
        </>
      )}
      {picksMeals && view.meals.length ? <Chips label="Meals" options={view.meals.map((meal) => ({ value: meal.id, label: meal.title }))} selected={productIds} onToggle={toggle} /> : null}
      <Heading>Terms</Heading>
      <TextField label={kind === "AMOUNT" ? `Minimum spend (${symbol})` : `Minimum spend (${symbol}), optional`} value={minimum} onChange={setMinimum} keyboardType="decimal-pad" maxLength={7} hint={kind === "AMOUNT" ? "At least twice the amount off." : undefined} />
      <TextField label="How many orders can use it" value={limit} onChange={setLimit} keyboardType="number-pad" maxLength={5} hint="Each buyer can use it once. It stops by itself when these are used." />
      <TextField label="Code, optional" value={code} onChange={(text) => setCode(text.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20))} maxLength={20} hint="Leave it empty and we'll make one." />
      <FieldTitle>Ends on</FieldTitle>
      <MonthGrid month={month} onMonth={setMonth} selected={endsOn} onSelect={(day) => (day <= view.lastDay ? setEndsOn(day) : setError("Choose a day in the next 90 days."))} today={view.today} />
      <Hint>You fund this discount. It comes off your earnings for these orders.</Hint>
      {view.offers.length === 0 ? <LinkButton title="First-order offer for new buyers" onPress={() => router.push("/(vendor)/first-order-offer" as never)} /> : null}
    </SetupScreen>
  );
}
