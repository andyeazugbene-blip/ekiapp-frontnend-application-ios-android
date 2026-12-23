import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";

import { AddButton, Card, TimeStepper } from "../../components/home-cook/KitchenInputs";
import { AskFirst, KitchenButton, Row } from "../../components/home-cook/KitchenRows";
import { Chips, FieldTitle, Heading, Hint, Notice, SetupScreen, TextField } from "../../components/home-cook/SetupUI";
import { DatePickerField } from "../../components/shared/DatePickerField";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { bookingsService, KIND_NAMES, type Booking, type Quote, type Terms } from "../../services/bookingsService";
import { fromCents, money, moneySign, newId, toCents, toCount } from "../../services/kitchenService";
import { reasonOf } from "../../services/kitchenToolsService";
import { classifyFailure } from "../../utils/disputeHelpers";

type LineDraft = { key: string; name: string; amount: string };
type Ask = "DECLINE" | "CANCEL" | "LATE" | "DONE" | null;

const HANDOVER = [{ value: "COLLECTION", label: "Buyer collects" }, { value: "LOCAL_DELIVERY", label: "You deliver" }];
const PART = { DEPOSIT: "Deposit", BALANCE: "Balance", FULL: "Paid in full" } as const;

/** C08: one request or booking. The seller quotes, talks to the buyer, and closes it out. */
export default function KitchenBookingScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [booking, setBooking] = useState<Booking | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [editing, setEditing] = useState(false);
  const [lines, setLines] = useState<LineDraft[]>([]);
  const [deposit, setDeposit] = useState("");
  const [terms, setTerms] = useState<Terms>("STANDARD");
  const [date, setDate] = useState("");
  const [fromTime, setFromTime] = useState("18:00");
  const [toTime, setToTime] = useState("21:00");
  const [guests, setGuests] = useState("");
  const [portions, setPortions] = useState("");
  const [handover, setHandover] = useState<"COLLECTION" | "LOCAL_DELIVERY">("COLLECTION");
  const [dueOn, setDueOn] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");
  const [reason, setReason] = useState("");
  const [ask, setAsk] = useState<Ask>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fill = (next: Booking) => {
    setBooking(next);
    const base: Quote | null = next.revision ?? next.quote;
    setLines(base ? base.lines.map((line) => ({ key: newId(), name: line.name, amount: fromCents(line.amountInCents) })) : [{ key: newId(), name: "", amount: "" }]);
    setDeposit(base && base.depositInCents > 0 ? fromCents(base.depositInCents) : "");
    setTerms(base?.terms ?? next.quoteRules.terms.find((entry) => entry.key === "STANDARD")?.key ?? next.quoteRules.terms[0]?.key ?? "STANDARD");
    setDate(base?.date ?? next.date);
    setFromTime(base?.fromTime ?? next.fromTime);
    setToTime(base?.toTime ?? addHours(next.fromTime, 3));
    setGuests(String(base?.guests ?? next.guests));
    setPortions(base?.portions ? String(base.portions) : next.kind === "PARTY_ORDER" ? String(next.guests) : "");
    setHandover(next.handover === "LOCAL_DELIVERY" ? "LOCAL_DELIVERY" : "COLLECTION");
    setDueOn(base?.balanceDueOn ?? null);
    setNote(base?.note ?? "");
  };
  const load = useCallback(async () => {
    setFailure(null);
    try {
      fill(await bookingsService.get(String(id)));
    } catch (err) {
      setFailure(err);
    }
  }, [id]);
  useFocusEffect(useCallback(() => void load(), [load]));
  useEffect(() => setError(null), [lines, deposit, terms, date, fromTime, toTime, guests, portions, handover, dueOn, note, message, reason, ask]);

  const back = () => (router.canGoBack() ? router.back() : router.replace("/(kitchen)/kitchen-bookings" as never));
  const title = booking?.occasion ?? "Booking";
  if (failure) return <SetupScreen title={title} onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!booking) return <SetupScreen title={title} onBack={back}><LoadingState label="Loading..." /></SetupScreen>;

  const currency = booking.currency;
  const sign = moneySign(currency);
  const total = lines.reduce((sum, line) => sum + (toCents(line.amount) ?? 0), 0);
  const maxDeposit = Math.round((total * booking.quoteRules.maxDepositPercent) / 100);
  const booked = booking.status === "BOOKED";

  const run = async (work: () => Promise<void>, fallback: string) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (err) {
      setError(reasonOf(err, fallback));
    } finally {
      setBusy(false);
    }
  };
  const problem = (): string | null => {
    const filled = lines.filter((line) => line.name.trim() || line.amount.trim());
    if (filled.length === 0) return "Add at least one line with a price.";
    if (filled.some((line) => !line.name.trim())) return "Give every line a name.";
    if (filled.some((line) => toCents(line.amount) === null)) return `Check the prices. Write them like 120 or 120.50.`;
    if (total <= 0) return "The total must be more than zero.";
    if (deposit.trim() && toCents(deposit) === null) return "Check the deposit.";
    if ((toCents(deposit) ?? 0) > maxDeposit) return `The deposit can be up to ${booking.quoteRules.maxDepositPercent}% of the total (${money(maxDeposit, currency)}).`;
    if (toTime <= fromTime) return "The end time must be after the start time.";
    if (!toCount(guests)) return "Check the number of guests.";
    if (booking.kind === "PARTY_ORDER" && portions.trim() && !toCount(portions)) return "Check the number of portions.";
    if (dueOn && dueOn > date) return "The balance must be due on or before the day.";
    return null;
  };
  const sendQuote = () => {
    const stop = problem();
    if (stop) return setError(stop);
    void run(async () => {
      fill(await bookingsService.quote(booking.id, {
        lines: lines.filter((line) => line.name.trim()).map((line) => ({ name: line.name.trim(), amountInCents: toCents(line.amount)! })),
        depositInCents: toCents(deposit) ?? 0,
        terms,
        date,
        fromTime,
        toTime,
        guests: toCount(guests)!,
        ...(booking.kind === "PARTY_ORDER" ? { handover, portions: toCount(portions) ?? 0 } : {}),
        note: note.trim(),
        balanceDueOn: (toCents(deposit) ?? 0) > 0 ? dueOn : null,
      }));
      setEditing(false);
    }, "Your quote wasn't sent. Try again.");
  };
  const sendMessage = () => {
    if (!message.trim()) return setError("Write a message first.");
    void run(async () => {
      await bookingsService.message(booking.id, message.trim());
      setMessage("");
      await load();
    }, "Your message wasn't sent. Try again.");
  };
  const finish = (kind: Exclude<Ask, null>) => {
    if ((kind === "CANCEL" || kind === "LATE") && reason.trim().length < 5) return setError("Tell the buyer why, in a few words.");
    void run(async () => {
      if (kind === "DECLINE") await bookingsService.decline(booking.id, reason.trim());
      if (kind === "CANCEL") await bookingsService.cancel(booking.id, reason.trim());
      if (kind === "LATE") await bookingsService.cancel(booking.id, reason.trim(), true);
      if (kind === "DONE") await bookingsService.complete(booking.id);
      setAsk(null);
      setReason("");
      await load();
    }, "Nothing was changed. Try again.");
  };

  const shownQuote = booking.revision ?? booking.quote;
  return (
    <SetupScreen
      title={title}
      subtitle={`${KIND_NAMES[booking.kind]} · ${booking.reference}`}
      onBack={back}
      action={editing ? (booked ? "Send the new quote" : "Send quote") : undefined}
      onAction={sendQuote}
      busy={busy}
      error={editing ? error : null}
    >
      {booking.status === "REQUESTED" ? <Notice tone="wait" title={booking.kind === "PARTY_ORDER" ? "Create a quotation" : "Send your quote"}>{booking.replyBy ? `Reply by ${new Date(booking.replyBy).toLocaleString(undefined, { weekday: "long", hour: "2-digit", minute: "2-digit" })}, or the request closes.` : "The buyer is waiting for your price."}</Notice> : null}
      {booking.status === "QUOTED" ? <Notice tone="info" title="Waiting for the buyer">{booking.payingNow ? "The buyer is paying right now." : "They book by paying from the link in their email."}</Notice> : null}
      {booked && booking.balanceLate ? <Notice tone="bad" title="The balance is late">{`${money(booking.balanceInCents, currency)} was due ${booking.quote?.balanceDueWords ?? ""}. You can wait, message the buyer, or cancel and keep what your terms allow.`}</Notice> : null}
      {booked && !booking.balanceLate ? <Notice tone="good" title="Booked">{booking.balanceInCents > 0 ? `${money(booking.paidInCents, currency)} paid. ${money(booking.balanceInCents, currency)} still to come.` : "Paid in full."}</Notice> : null}
      {booking.status === "COMPLETED" ? <Notice tone="good" title="Done">You're paid a day after the event, unless the buyer reports a problem.</Notice> : null}
      {["CANCELLED", "DECLINED", "EXPIRED", "CLOSED"].includes(booking.status) ? <Notice tone="info" title="Closed">{booking.cancelReason ?? "This request is closed."}{booking.refundPercent !== null ? ` The buyer got ${booking.refundPercent}% back.` : ""}</Notice> : null}
      {booking.revision ? <Notice tone="wait" title="New quote waiting">The buyer has to accept your change. Until then the first quote stands.</Notice> : null}

      {booking.isToday ? (
        <>
          <Heading>{`Today's booking · ${booking.fromTime}`}</Heading>
          <Card>
            <Row icon="checkmark-circle" title="Menu agreed" lines={[booking.quote?.lines.map((line) => line.name).join(", ")]} />
            <Row icon={booking.dietary ? "alert-circle-outline" : "checkmark-circle"} title="Guest allergies" lines={[booking.dietary ?? "The buyer gave none. Ask before you serve."]} />
            <Row icon="basket-outline" title="Shopping list" lines={["What to buy for today"]} onPress={() => router.push(`/(kitchen)/kitchen-shopping?date=${booking.date}` as never)} />
            {booking.handover === "COLLECTION" ? null : <Row icon="location-outline" title="Address" lines={[booking.buyer.address ?? "Not given yet. Message the buyer.", booking.buyer.phone]} />}
            {booking.canArrive ? <KitchenButton title="I've arrived" busy={busy && !ask} onPress={() => void run(async () => fill(await bookingsService.arrived(booking.id)), "The buyer wasn't told. Try again.")} /> : null}
            {booking.arrivedAt ? <Hint>{`You arrived at ${new Date(booking.arrivedAt).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}. The buyer has been told.`}</Hint> : null}
          </Card>
        </>
      ) : null}

      <Heading>What they asked for</Heading>
      <Card>
        <Row title={`${booking.dateWords}, ${booking.fromTime}`} lines={[`${booking.guests} guests · ${booking.area}`, booking.kind === "PARTY_ORDER" ? (booking.handover === "LOCAL_DELIVERY" ? "Delivered" : "Collected") : "Cooked where the guests are"]} />
        {booking.dietary ? <Row title="Dietary needs and allergies" lines={[booking.dietary]} /> : null}
        {booking.details ? <Row title="More details" lines={[booking.details]} /> : null}
        {booking.budgetInCents ? <Row title="Budget" right={money(booking.budgetInCents, currency)} /> : null}
      </Card>

      <Heading>Buyer</Heading>
      <Card>
        <Row title={booking.buyer.name} lines={[booking.buyer.email, booking.buyer.phone, booking.buyer.address]} />
        {!booking.buyer.email ? <Hint>You'll see their contact details once they've paid.</Hint> : null}
      </Card>

      {shownQuote && !editing ? (
        <>
          <Heading>{booking.revision ? "Your new quote" : "Your quote"}</Heading>
          <Card>
            <Row title={`${shownQuote.dateWords}, ${shownQuote.fromTime} to ${shownQuote.toTime}`} lines={[`${shownQuote.guests} guests${shownQuote.portions ? ` · ${shownQuote.portions} portions` : ""}`]} />
            {shownQuote.lines.map((line, index) => <Row key={index} title={line.name} right={money(line.amountInCents, currency)} />)}
            <Row title="Total" right={money(shownQuote.totalInCents, currency)} />
            {shownQuote.depositInCents > 0 ? <Row title="Deposit to book" lines={[shownQuote.balanceDueWords ? `Balance due ${shownQuote.balanceDueWords}` : null]} right={money(shownQuote.depositInCents, currency)} /> : null}
            <Hint>{`Buyers see: ${shownQuote.termsInWords}`}</Hint>
          </Card>
          {booking.payments.length > 0 ? booking.payments.map((payment) => <Row key={payment.orderId} title={PART[payment.part]} lines={[payment.orderNumber]} right={money(payment.amountInCents, currency)} />) : null}
        </>
      ) : null}

      {booking.canQuote && !editing ? <KitchenButton title={shownQuote ? "Change the quote" : "Write a quote"} onPress={() => setEditing(true)} /> : null}

      {editing ? (
        <>
          <Heading>Price</Heading>
          {lines.map((line, index) => (
            <Card key={line.key}>
              <TextField label={index === 0 ? "What's included" : "Another line"} value={line.name} onChange={(value) => setLines((all) => all.map((entry) => (entry.key === line.key ? { ...entry, name: value } : entry)))} placeholder={booking.kind === "PARTY_ORDER" ? "Jollof rice for 40" : "Four-course dinner for 6"} maxLength={120} />
              <TextField label={`Price (${sign})`} value={line.amount} onChange={(value) => setLines((all) => all.map((entry) => (entry.key === line.key ? { ...entry, amount: value } : entry)))} keyboardType="decimal-pad" placeholder="0.00" maxLength={10} />
              {lines.length > 1 ? (
                <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Remove ${line.name || "this line"}`} onPress={() => setLines((all) => all.filter((entry) => entry.key !== line.key))} style={styles.remove}>
                  <Ionicons name="trash-outline" size={16} color="#9B2C2C" />
                  <Text style={styles.removeText}>Remove</Text>
                </TouchableOpacity>
              ) : null}
            </Card>
          ))}
          {lines.length < 30 ? <AddButton title="Add a line" onPress={() => setLines((all) => [...all, { key: newId(), name: "", amount: "" }])} /> : null}
          <Text style={styles.total}>{`Total ${money(total, currency)}`}</Text>

          <TextField label={`Deposit to book (${sign}, optional)`} value={deposit} onChange={setDeposit} keyboardType="decimal-pad" placeholder="No deposit: paid in full" hint={`Up to ${booking.quoteRules.maxDepositPercent}% where you sell${total > 0 ? ` (${money(maxDeposit, currency)})` : ""}.`} maxLength={10} />
          {(toCents(deposit) ?? 0) > 0 ? <DatePickerField label="Balance due by" value={dueOn} onChange={setDueOn} maximumDate={new Date(`${date}T00:00:00`)} minimumDate={new Date()} placeholder="Choose a date" hint="We remind the buyer 7, 3 and 1 day before." /> : null}

          <Heading>When</Heading>
          {booked ? <Hint>Changing the date or time sends the buyer a new quote to accept.</Hint> : null}
          <DatePickerField label="Day" value={date} onChange={setDate} minimumDate={new Date()} />
          <Card>
            <TimeStepper label="Starts" value={fromTime} onChange={setFromTime} />
            <TimeStepper label="Ends" value={toTime} onChange={setToTime} />
          </Card>
          <TextField label="Guests" value={guests} onChange={setGuests} keyboardType="number-pad" maxLength={4} />
          {booking.kind === "PARTY_ORDER" ? (
            <>
              <TextField label="Portions you'll cook" value={portions} onChange={setPortions} keyboardType="number-pad" hint="Counts towards your daily limit, so you never take on more than you can cook." maxLength={5} />
              <FieldTitle>How they get the food</FieldTitle>
              <Chips label="How they get the food" options={HANDOVER} selected={[handover]} onToggle={(value) => setHandover(value as typeof handover)} />
            </>
          ) : null}

          <Heading>Cancellation terms</Heading>
          <FieldTitle>Your terms</FieldTitle>
          <Chips label="Your terms" options={booking.quoteRules.terms.map((entry) => ({ value: entry.key, label: entry.name }))} selected={[terms]} onToggle={(value) => setTerms(value as Terms)} />
          <Hint>{booking.quoteRules.terms.find((entry) => entry.key === terms)?.words ?? ""}</Hint>
          <TextField label="Note to the buyer (optional)" value={note} onChange={setNote} multiline placeholder="What's included, what you need from them" maxLength={1000} />
          <KitchenButton title="Don't change anything" line onPress={() => { fill(booking); setEditing(false); }} />
        </>
      ) : null}

      {!editing ? (
        <>
          <Heading>Messages</Heading>
          {booking.messages.length === 0 ? <Hint>Questions about the menu or the day? Ask here. The buyer gets an email.</Hint> : null}
          {booking.messages.map((entry) => (
            <View key={entry.id} style={[styles.bubble, entry.from === "SELLER" ? styles.mine : styles.theirs]}>
              <Text style={styles.who}>{entry.from === "SELLER" ? "You" : entry.from === "EKI" ? "Eki" : booking.buyer.name.split(" ")[0]}</Text>
              <Text style={styles.body}>{entry.body}</Text>
            </View>
          ))}
          {!["CANCELLED", "DECLINED", "EXPIRED", "CLOSED"].includes(booking.status) ? (
            <>
              <TextField label="Message" value={message} onChange={setMessage} multiline placeholder="Write to the buyer" maxLength={2000} />
              <KitchenButton title="Send message" busy={busy && !ask} onPress={sendMessage} />
            </>
          ) : null}
          {error && !ask ? <Text style={styles.error}>{error}</Text> : null}

          {booking.canComplete ? <KitchenButton title="Mark complete" line onPress={() => setAsk("DONE")} /> : null}
          {booking.canDecline ? <KitchenButton title="Decline this request" line onPress={() => setAsk("DECLINE")} /> : null}
          {booking.canCancel ? <KitchenButton title={booking.balanceLate ? "Cancel: the balance wasn't paid" : "Cancel this booking"} line onPress={() => setAsk(booking.balanceLate ? "LATE" : "CANCEL")} /> : null}

          {ask === "DONE" ? <AskFirst question="Did the event take place?" body="The buyer is asked to confirm. You're paid a day later unless they report a problem." yes="Yes, it's done" busy={busy} onYes={() => finish("DONE")} onNo={() => setAsk(null)} /> : null}
          {ask === "DECLINE" || ask === "CANCEL" || ask === "LATE" ? (
            <>
              <TextField label="Why? The buyer sees this." value={reason} onChange={setReason} multiline placeholder={ask === "DECLINE" ? "I'm fully booked that day" : "Something came up"} maxLength={500} />
              <AskFirst
                question={ask === "DECLINE" ? "Decline this request?" : ask === "LATE" ? "Cancel because the balance wasn't paid?" : "Cancel this booking?"}
                body={ask === "CANCEL" ? `The buyer gets everything back (${money(booking.paidInCents, currency)}). Cancelling often can pause your bookings.` : ask === "LATE" ? "The buyer gets back what your terms give them. You keep the rest." : "The buyer is told and can ask someone else."}
                yes={ask === "DECLINE" ? "Decline" : "Cancel booking"}
                no="Keep it"
                busy={busy}
                onYes={() => finish(ask)}
                onNo={() => setAsk(null)}
              />
              {error ? <Text style={styles.error}>{error}</Text> : null}
            </>
          ) : null}
        </>
      ) : null}
    </SetupScreen>
  );
}

function addHours(time: string, hours: number): string {
  const [h, m] = time.split(":").map(Number);
  return `${String(Math.min(23, h + hours)).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

const styles = StyleSheet.create({
  remove: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", paddingVertical: 8 },
  removeText: { color: "#9B2C2C", fontFamily: "Manrope-SemiBold", fontSize: 14 },
  total: { color: "#282828", fontFamily: "Manrope-Bold", fontSize: 17, textAlign: "right", marginVertical: 8 },
  bubble: { borderRadius: 14, padding: 12, marginVertical: 4, maxWidth: "88%" },
  mine: { backgroundColor: "#EAF6F2", alignSelf: "flex-end" },
  theirs: { backgroundColor: "#F2F2F2", alignSelf: "flex-start" },
  who: { color: "#687076", fontFamily: "Outfit-Regular", fontSize: 12, marginBottom: 2 },
  body: { color: "#282828", fontFamily: "Outfit-Regular", fontSize: 15 },
  error: { color: "#9B2C2C", fontFamily: "Outfit-Regular", fontSize: 14, marginTop: 8 },
});
