import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";

import { AddButton, Card, MonthGrid, TimeStepper } from "../../components/home-cook/KitchenInputs";
import { AskFirst, Row, Stepper } from "../../components/home-cook/KitchenRows";
import { Chips, ChoiceCard, FieldTitle, Heading, Hint, LinkButton, Notice, SetupScreen, TextField } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { ApiRequestError } from "../../services/api";
import { kitchenService, money, moneySign, shortDay, toCents, type Meal, type Schedule } from "../../services/kitchenService";
import { kitchenToolsService, reasonOf, type Fulfilment, type OutsideOrderInput } from "../../services/kitchenToolsService";
import { classifyFailure } from "../../utils/disputeHelpers";

const TITLE = "Add an order";
interface Line { meal: Meal; sizeId: string; optionIds: string[]; quantity: number; note: string }
type Payment = OutsideOrderInput["payment"];
const PAYMENTS: { value: Payment; title: string; body: string }[] = [
  { value: "LINK", title: "Send a payment link", body: "The buyer pays by card on Eki. It then becomes a normal Eki order." },
  { value: "PAID_OUTSIDE", title: "They've paid me", body: "Cash or bank transfer. It never goes into your Eki balance." },
  { value: "UNPAID", title: "They'll pay later", body: "We keep it apart from your paid orders." },
];

const optionPrice = (line: Line, optionId: string): number => {
  const option = line.meal.groups.flatMap((group) => group.options).find((entry) => entry.id === optionId);
  return option ? option.priceBySize[line.sizeId] ?? option.priceInCents : 0;
};
const lineTotal = (line: Line): number => ((line.meal.sizes.find((size) => size.id === line.sizeId)?.priceInCents ?? 0) + line.optionIds.reduce((sum, id) => sum + optionPrice(line, id), 0)) * line.quantity;
const lineTitle = (line: Line): string => {
  const parts = [line.meal.sizes.length > 1 ? line.meal.sizes.find((size) => size.id === line.sizeId)?.label : null, ...line.meal.groups.flatMap((group) => group.options).filter((option) => line.optionIds.includes(option.id)).map((option) => option.label)];
  return `${line.quantity} × ${line.meal.title}${parts.filter(Boolean).length ? ` (${parts.filter(Boolean).join(", ")})` : ""}`;
};

/** P06: an order from WhatsApp, a call or in person, so one calendar holds every order. */
export default function KitchenOrderAddScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ date?: string }>();
  const [meals, setMeals] = useState<Meal[] | null>(null);
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState<string | null>(null);

  const [lines, setLines] = useState<Line[]>([]);
  const [draft, setDraft] = useState<Line | null>(null);
  const [picking, setPicking] = useState(false);
  const [buyerName, setBuyerName] = useState("");
  const [buyerContact, setBuyerContact] = useState("");
  const [date, setDate] = useState<string | null>(null);
  const [month, setMonth] = useState("");
  const [from, setFrom] = useState("12:00");
  const [to, setTo] = useState("14:00");
  const [fulfilment, setFulfilment] = useState<Fulfilment>("COLLECTION");
  const [address, setAddress] = useState("");
  const [fee, setFee] = useState("");
  const [ownPrice, setOwnPrice] = useState("");
  const [payment, setPayment] = useState<Payment | null>(null);
  const [paidHow, setPaidHow] = useState("");
  const [notes, setNotes] = useState("");

  const load = useCallback(async () => {
    setFailure(null);
    try {
      const [menu, hours] = await Promise.all([kitchenService.meals(), kitchenService.schedule()]);
      const start = params.date && params.date >= hours.today ? params.date : null;
      setDate(start);
      setMonth((start ?? hours.today).slice(0, 7));
      if (hours.windows[0]) {
        setFrom(hours.windows[0].from);
        setTo(hours.windows[0].to);
      }
      setMeals(menu.items.filter((meal) => meal.allergensChecked && meal.sizes.length > 0));
      setSchedule(hours);
    } catch (err) {
      setFailure(err);
    }
  }, [params.date]);
  useEffect(() => void load(), [load]);

  useEffect(() => setError(null), [draft, lines, buyerName, date, from, to, fulfilment, address, fee, ownPrice, payment]);

  const back = () => (router.canGoBack() ? router.back() : router.replace("/(kitchen)/kitchen-prep" as never));
  if (failure) return <SetupScreen title={TITLE} onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!meals || !schedule) return <SetupScreen title={TITLE} onBack={back}><LoadingState label="Loading..." /></SetupScreen>;
  const { currency } = schedule;

  if (meals.length === 0) {
    return (
      <SetupScreen title={TITLE} onBack={back}>
        <Notice tone="wait" title="Add a meal first" action="Open your menu" onAction={() => router.push("/(kitchen)/kitchen-menu" as never)}>Outside orders use your menu, so allergens and labels stay right.</Notice>
      </SetupScreen>
    );
  }

  if (draft) {
    const toggle = (groupId: string, optionId: string) => {
      const group = draft.meal.groups.find((entry) => entry.id === groupId)!;
      const inGroup = group.options.map((option) => option.id);
      const had = draft.optionIds.includes(optionId);
      const others = draft.optionIds.filter((id) => (group.max === 1 ? !inGroup.includes(id) : id !== optionId));
      setDraft({ ...draft, optionIds: had ? draft.optionIds.filter((id) => id !== optionId) : [...others, optionId] });
    };
    const done = () => {
      const short = draft.meal.groups.find((group) => group.options.filter((option) => draft.optionIds.includes(option.id)).length < group.min);
      if (short) return setError(`Choose ${short.name.toLowerCase()}.`);
      setLines((all) => [...all, draft]);
      setDraft(null);
      setPicking(false);
      setError(null);
    };
    return (
      <SetupScreen key="line" title={draft.meal.title} onBack={() => { setDraft(null); setError(null); }} action={`Add, ${money(lineTotal(draft), currency)}`} onAction={done} error={error}>
        {draft.meal.sizes.length > 1 ? (
          <>
            <FieldTitle>Size</FieldTitle>
            <Chips label="Size" options={draft.meal.sizes.map((size) => ({ value: size.id, label: `${size.label}, ${money(size.priceInCents, currency)}` }))} selected={[draft.sizeId]} onToggle={(sizeId) => setDraft({ ...draft, sizeId })} />
          </>
        ) : null}
        {draft.meal.groups.map((group) => (
          <View key={group.id} style={styles.stack}>
            <FieldTitle>{`${group.name}${group.min === 0 ? " (optional)" : ""}`}</FieldTitle>
            <Chips
              label={group.name}
              options={group.options.map((option) => { const price = optionPrice(draft, option.id); return { value: option.id, label: `${option.label}${price ? `, +${money(price, currency)}` : ""}` }; })}
              selected={draft.optionIds}
              onToggle={(id) => toggle(group.id, id)}
            />
          </View>
        ))}
        <Card><Stepper label="How many?" value={draft.quantity} min={1} onChange={(quantity) => setDraft({ ...draft, quantity })} /></Card>
        <TextField label="Note (optional)" value={draft.note} onChange={(note) => setDraft({ ...draft, note })} placeholder="Less pepper" maxLength={300} />
      </SetupScreen>
    );
  }

  if (picking || lines.length === 0) {
    return (
      <SetupScreen key="pick" title={lines.length ? "Add another meal" : TITLE} subtitle={lines.length ? undefined : "What did they order?"} onBack={lines.length ? () => setPicking(false) : back}>
        {meals.map((meal) => (
          <Row
            key={meal.id}
            title={meal.title}
            lines={[`${meal.sizes.length > 1 ? "From " : ""}${money(meal.fromPriceInCents, currency)}${meal.stock !== null ? ` · ${meal.stock} ready` : ""}`]}
            onPress={() => setDraft({ meal, sizeId: meal.sizes[0].id, optionIds: [], quantity: 1, note: "" })}
          />
        ))}
      </SetupScreen>
    );
  }

  const listed = lines.reduce((sum, line) => sum + lineTotal(line), 0);
  const food = ownPrice.trim() ? toCents(ownPrice) : listed;
  const delivery = fulfilment === "LOCAL_DELIVERY" ? (fee.trim() ? toCents(fee) : 0) : 0;
  const total = food !== null && delivery !== null ? food + delivery : null;
  const problem = (): string | null => {
    if (!buyerName.trim()) return "Add the buyer's name.";
    if (!date) return "Choose the day.";
    if (to <= from) return "The end time must be after the start time.";
    if (total === null) return "Check the price.";
    if (fulfilment === "LOCAL_DELIVERY" && payment !== "LINK" && !address.trim()) return "Add the delivery address.";
    if (!payment) return "Choose how they pay.";
    return null;
  };
  const save = async (goOver: boolean) => {
    const stop = problem();
    if (stop || !date || !payment) return setError(stop);
    setBusy(true);
    setError(null);
    try {
      const saved = await kitchenToolsService.addOutsideOrder({
        buyerName: buyerName.trim(), buyerContact: buyerContact.trim(),
        items: lines.map((line) => ({ mealId: line.meal.id, sizeId: line.sizeId, optionIds: line.optionIds, quantity: line.quantity, note: line.note.trim() })),
        date, from, to, fulfilment, deliveryAddress: address.trim(), deliveryFeeInCents: delivery ?? 0, agreedPriceInCents: ownPrice.trim() ? food : null,
        payment, paidHow: paidHow.trim(), notes: notes.trim(), goOver,
      });
      router.replace(`/(kitchen)/kitchen-outside-order?id=${encodeURIComponent(saved.id)}` as never);
    } catch (err) {
      setOver(err instanceof ApiRequestError && err.code === "OVER_LIMIT" ? err.message : null);
      if (!(err instanceof ApiRequestError && err.code === "OVER_LIMIT")) setError(reasonOf(err, "We couldn't save this order. Try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SetupScreen key="form" title={TITLE} subtitle={total === null ? undefined : `Total ${money(total, currency)}`} onBack={back} action={over ? undefined : payment === "LINK" ? "Make payment link" : "Save order"} onAction={() => void save(false)} busy={busy} error={error}>
      <Heading>Meals</Heading>
      {lines.map((line, index) => (
        <Row key={index} title={lineTitle(line)} lines={[line.note ? `Note: ${line.note}` : null]} right={money(lineTotal(line), currency)}>
          <LinkButton title="Remove" onPress={() => setLines((all) => all.filter((_, at) => at !== index))} />
        </Row>
      ))}
      <AddButton title="Add another meal" onPress={() => setPicking(true)} />

      <Heading>Who is it for?</Heading>
      <TextField label="Buyer's name" value={buyerName} onChange={setBuyerName} maxLength={80} />
      <TextField label="Phone or email (optional)" value={buyerContact} onChange={setBuyerContact} maxLength={120} hint="For you to reach them about this order. We don't send them offers." />

      <Heading>{date ? `For ${shortDay(date)}` : "Which day?"}</Heading>
      <MonthGrid month={month} onMonth={setMonth} selected={date} onSelect={(day) => { setDate(day); setOver(null); }} today={schedule.today} />
      <Card><View style={styles.times}><TimeStepper label="From" value={from} onChange={setFrom} /><TimeStepper label="To" value={to} onChange={setTo} /></View></Card>
      <Chips label="How they get it" options={[{ value: "COLLECTION", label: "They collect" }, { value: "LOCAL_DELIVERY", label: "I deliver" }]} selected={[fulfilment]} onToggle={(value) => setFulfilment(value as Fulfilment)} />
      {fulfilment === "LOCAL_DELIVERY" ? (
        <>
          <TextField label={payment === "LINK" ? "Delivery address (or the buyer adds it)" : "Delivery address"} value={address} onChange={setAddress} maxLength={300} />
          <TextField label={`Delivery fee (${moneySign(currency)})`} value={fee} onChange={setFee} keyboardType="decimal-pad" placeholder="0" maxLength={10} />
        </>
      ) : null}

      <Heading>Price</Heading>
      <TextField label={`Your own price for the food (${moneySign(currency)}, optional)`} value={ownPrice} onChange={setOwnPrice} keyboardType="decimal-pad" placeholder={(listed / 100).toFixed(2)} maxLength={10} hint={`Your menu makes it ${money(listed, currency)}.`} />

      <Heading>How do they pay?</Heading>
      {PAYMENTS.map((entry) => <ChoiceCard key={entry.value} title={entry.title} body={entry.body} selected={payment === entry.value} onPress={() => setPayment(entry.value)} />)}
      {payment === "PAID_OUTSIDE" ? <Chips label="How they paid" options={["Cash", "Bank transfer", "Other"].map((text) => ({ value: text, label: text }))} selected={[paidHow]} onToggle={setPaidHow} /> : null}
      <TextField label="Notes for you (optional)" value={notes} onChange={setNotes} multiline maxLength={500} />
      {over ? <AskFirst question="Go over your limit?" body={over} yes="Yes, add it anyway" no="No, change the order" busy={busy} onYes={() => void save(true)} onNo={() => setOver(null)} /> : null}
      {payment === "LINK" ? <Hint>The link lasts 48 hours, or until the start time. We hold the places until then.</Hint> : null}
      {total === null ? <Text style={styles.bad}>Check the price.</Text> : null}
    </SetupScreen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 10 },
  times: { flexDirection: "row", gap: 16 },
  bad: { color: "#9B2C2C", fontFamily: "Outfit-Medium", fontSize: 14 },
});
