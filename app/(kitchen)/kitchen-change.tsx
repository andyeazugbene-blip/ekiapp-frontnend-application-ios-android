import React, { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";

import { Card, MonthGrid, TimeStepper } from "../../components/home-cook/KitchenInputs";
import { AskFirst, Row } from "../../components/home-cook/KitchenRows";
import { Chips, ChoiceCard, Heading, Hint, Notice, SetupScreen, TextField } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { ApiRequestError } from "../../services/api";
import { kitchenService, money, shortDay } from "../../services/kitchenService";
import { kitchenToolsService, reasonOf, type ChangePreview, type ChangeReason } from "../../services/kitchenToolsService";
import { classifyFailure } from "../../utils/disputeHelpers";

const REASONS: { value: ChangeReason; label: string }[] = [
  { value: "UNWELL", label: "I'm unwell" },
  { value: "EQUIPMENT", label: "Something broke" },
  { value: "INGREDIENTS", label: "Missing ingredients" },
  { value: "EMERGENCY", label: "Emergency" },
  { value: "TOO_BUSY", label: "Too many orders" },
  { value: "OTHER", label: "Something else" },
];
const count = (total: number, one: string) => `${total} ${total === 1 ? one : `${one}s`}`;

/** K05 and K06: the cook sees exactly who is affected before anything happens. */
export default function KitchenChangeScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ date?: string; orderId?: string; orderIds?: string }>();
  const [preview, setPreview] = useState<ChangePreview | null>(null);
  const [today, setToday] = useState("");
  const [failure, setFailure] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);

  const [kind, setKind] = useState<"CANCEL" | "MOVE" | null>(null);
  const [reason, setReason] = useState<ChangeReason | null>(null);
  const [message, setMessage] = useState("");
  const [newDate, setNewDate] = useState<string | null>(null);
  const [month, setMonth] = useState("");
  const [from, setFrom] = useState("12:00");
  const [to, setTo] = useState("14:00");

  const load = useCallback(async () => {
    setFailure(null);
    try {
      const [next, hours] = await Promise.all([kitchenToolsService.previewChange(params.orderIds ? { orderIds: params.orderIds } : params.orderId ? { orderId: params.orderId } : { date: params.date ?? "" }), kitchenService.schedule()]);
      setPreview(next);
      setToday(hours.today);
      setMonth((current) => current || (next.date > hours.today ? next.date : hours.today).slice(0, 7));
    } catch (err) {
      setFailure(err);
    }
  }, [params.date, params.orderId, params.orderIds]);
  useEffect(() => void load(), [load]);
  useEffect(() => setError(null), [kind, reason, newDate, from, to]);

  const back = () => (router.canGoBack() ? router.back() : router.replace("/(kitchen)/kitchen-prep" as never));
  const someOrders = Boolean(params.orderId || params.orderIds);
  const title = params.orderIds ? "Change these orders" : params.orderId ? "Can't make this order" : "Can't cook today?";
  if (failure) return <SetupScreen title={title} onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!preview) return <SetupScreen title={title} onBack={back}><LoadingState label="Loading..." /></SetupScreen>;

  const { orders, manual, paidOrders, currency } = preview;
  const nobody = orders.length + manual.length === 0;
  const refund = money(preview.refundInCents, currency);
  const waitingAnswer = orders.some((order) => order.askedAlready);
  const next = () => {
    if (!kind) return setError("Choose what to do.");
    if (!reason) return setError("Choose a reason.");
    if (kind === "MOVE" && !newDate) return setError("Choose the new day.");
    if (kind === "MOVE" && to <= from) return setError("The end time must be after the start time.");
    setError(null);
    setAsking(true);
  };
  const apply = async () => {
    if (!kind || !reason) return;
    setBusy(true);
    setError(null);
    try {
      await kitchenToolsService.applyChange({
        kind, reason, message: message.trim(), seen: [...orders, ...manual].map((entry) => entry.id),
        ...(someOrders ? { orderIds: orders.map((order) => order.id) } : { date: preview.date }),
        ...(kind === "MOVE" && newDate ? { newDate, newFrom: from, newTo: to } : {}),
      });
      router.replace("/(kitchen)/kitchen-changes" as never);
    } catch (err) {
      setAsking(false);
      setError(reasonOf(err, "Nothing was changed. Try again."));
      if (err instanceof ApiRequestError && err.code === "ORDERS_CHANGED") await load();
    } finally {
      setBusy(false);
    }
  };

  return (
    <SetupScreen title={title} subtitle={preview.dayName} onBack={back} action={asking ? undefined : "Review changes"} onAction={next} error={asking ? null : error}>
      {nobody ? <Notice tone="info">Nobody has ordered for this day. We close it, so no new orders come in.</Notice> : (
        <Notice tone="wait" title={[orders.length ? count(orders.length, "Eki order") : "", manual.length ? count(manual.length, "order") + " you took yourself" : ""].filter(Boolean).join(" and ")}>
          {paidOrders > 0 ? `If you cancel, ${refund} goes back to ${count(paidOrders, "buyer")}.` : "No card payments to send back."}
        </Notice>
      )}
      {orders.map((order) => <Row key={order.id} title={order.buyer} lines={[order.time, order.items.join(", "), order.orderNumber]} pill={order.paid ? undefined : { text: "Paying now", tone: "wait" }} right={money(order.totalInCents, currency)} />)}
      {manual.length > 0 ? <Notice tone="bad" title="Tell these buyers yourself">Orders paid outside Eki aren't refunded through Eki, and we can't message those buyers.</Notice> : null}
      {manual.map((order) => <Row key={order.id} title={order.buyer} lines={[order.contact, order.time, order.items.join(", "), order.reference]} />)}
      {preview.finished > 0 ? <Hint>{`${count(preview.finished, "order")} already handed over, so ${preview.finished === 1 ? "it isn't" : "they aren't"} changed.`}</Hint> : null}

      <Heading>What do you want to do?</Heading>
      <ChoiceCard title={nobody ? "Close this day" : "Cancel and refund"} body={nobody ? undefined : "Buyers paid through Eki are refunded in full, including delivery."} selected={kind === "CANCEL"} onPress={() => { setKind("CANCEL"); setAsking(false); }} />
      {nobody ? null : <ChoiceCard title="Offer a new date" body="Buyers can accept the new date or get a full refund. Nobody is moved without agreeing." selected={kind === "MOVE"} onPress={() => { setKind("MOVE"); setAsking(false); }} />}
      {kind === "MOVE" && waitingAnswer ? <Notice tone="bad">You already offered some of these buyers a new date. Wait for their answer, or cancel and refund.</Notice> : null}
      {kind === "MOVE" ? (
        <>
          <Heading>{newDate ? `New day: ${shortDay(newDate)}` : "Which new day?"}</Heading>
          <MonthGrid month={month} onMonth={setMonth} selected={newDate} onSelect={setNewDate} today={today} />
          <Card><View style={{ flexDirection: "row", gap: 16 }}><TimeStepper label="From" value={from} onChange={setFrom} /><TimeStepper label="To" value={to} onChange={setTo} /></View></Card>
        </>
      ) : null}

      {kind ? (
        <>
          <Heading>Why?</Heading>
          <Chips label="Reason" options={REASONS} selected={reason ? [reason] : []} onToggle={(value) => setReason(value as ChangeReason)} />
          <Hint>Only Eki sees the reason.</Hint>
          {nobody ? null : <TextField label="Message to your buyers (optional)" value={message} onChange={setMessage} placeholder="I'm so sorry. I hope to cook for you soon." multiline maxLength={500} />}
        </>
      ) : null}
      {asking ? (
        <AskFirst
          question={kind === "MOVE" ? `Offer ${newDate ? shortDay(newDate) : ""}, ${from} to ${to}?` : nobody ? "Close this day?" : `Cancel ${count(orders.length + manual.length, "order")}?`}
          body={kind === "MOVE" ? "We ask every buyer now. Anyone who says no, or doesn't answer in time, is refunded." : paidOrders > 0 ? `We send back ${refund} and tell every Eki buyer now. This can't be undone.` : "No new orders for this day."}
          yes={kind === "MOVE" ? "Confirm and notify buyers" : paidOrders > 0 ? `Refund ${refund}` : nobody ? "Close the day" : "Cancel orders"}
          no="Go back"
          busy={busy}
          onYes={() => void apply()}
          onNo={() => setAsking(false)}
        />
      ) : null}
    </SetupScreen>
  );
}
