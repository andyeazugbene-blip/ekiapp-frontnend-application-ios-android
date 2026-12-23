import React, { useCallback, useEffect, useState } from "react";
import { Share } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";

import { canScanCodes } from "../../components/home-cook/CodeScanner";
import { Card, TimeStepper, Tick } from "../../components/home-cook/KitchenInputs";
import { AskFirst, KitchenButton, Row, Stepper } from "../../components/home-cook/KitchenRows";
import { Chips, FieldTitle, Heading, Hint, Notice, SetupScreen, TextField } from "../../components/home-cook/SetupUI";
import { DatePickerField } from "../../components/shared/DatePickerField";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { bookingsService, type EventDate, type GuestList, type Terms, type Venue } from "../../services/bookingsService";
import { fromCents, money, moneySign, shortDay, toCents } from "../../services/kitchenService";
import { reasonOf } from "../../services/kitchenToolsService";
import { classifyFailure } from "../../utils/disputeHelpers";
import { DATE_LOOK } from "./kitchen-events";
import { TERMS_OPTIONS } from "./kitchen-package";

const CLOSES = [2, 6, 12, 24, 48, 72].map((hours) => ({ value: String(hours), label: hours < 24 ? `${hours} hours before` : `${hours / 24} ${hours === 24 ? "day" : "days"} before` }));
const REPEAT = [{ value: "NO", label: "No" }, { value: "WEEKLY", label: "Weekly" }, { value: "MONTHLY", label: "Monthly" }];
type Repeat = "NO" | "WEEKLY" | "MONTHLY";
type Ask = "OPEN" | "MOVE" | "CANCEL" | "WRITE" | null;

/** E03 to E05: one date of an event, its seats, and the guests on the night. */
export default function KitchenEventDateScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string; experienceId: string }>();
  const [saved, setSaved] = useState<EventDate | null>(null);
  const [venues, setVenues] = useState<Venue[] | null>(null);
  const [list, setList] = useState<GuestList | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [venueId, setVenueId] = useState("");
  const [date, setDate] = useState<string | null>(null);
  const [fromTime, setFromTime] = useState("19:00");
  const [toTime, setToTime] = useState("22:00");
  const [capacity, setCapacity] = useState(8);
  const [minGuests, setMinGuests] = useState(1);
  const [maxPerOrder, setMaxPerOrder] = useState(4);
  const [price, setPrice] = useState("");
  const [closes, setCloses] = useState("24");
  const [terms, setTerms] = useState<Terms>("STANDARD");
  const [inviteOnly, setInviteOnly] = useState(false);
  const [code, setCode] = useState("");
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const [repeat, setRepeat] = useState<Repeat>("NO");
  const [times, setTimes] = useState(3);
  const [ask, setAsk] = useState<Ask>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [addedNote, setAddedNote] = useState<string | null>(null);

  const show = (entry: EventDate) => {
    setSaved(entry);
    setVenueId(entry.venueId);
    setDate(entry.date);
    setFromTime(entry.fromTime);
    setToTime(entry.toTime);
    setCapacity(entry.capacity);
    setMinGuests(entry.minGuests);
    setMaxPerOrder(entry.maxPerOrder);
    setPrice(fromCents(entry.priceInCents));
    const hours = Math.round((Date.parse(`${entry.date}T${entry.fromTime}:00`) - Date.parse(entry.bookBy)) / 3_600_000);
    setCloses(CLOSES.reduce((best, option) => (Math.abs(Number(option.value) - hours) < Math.abs(Number(best) - hours) ? option.value : best), "24"));
    setTerms(entry.terms);
    setInviteOnly(entry.inviteOnly);
  };
  const load = useCallback(async () => {
    setFailure(null);
    try {
      const [{ items }, guests] = await Promise.all([bookingsService.venues(), params.id ? bookingsService.guests(params.id) : null]);
      setVenues(items);
      if (guests) {
        setList(guests);
        show(guests.session);
      } else if (!venueId) {
        const first = items.find((entry) => entry.status === "APPROVED") ?? items[0];
        if (first) {
          setVenueId(first.id);
          setCapacity(Math.min(8, first.capacity));
        }
      }
    } catch (err) {
      setFailure(err);
    }
  }, [params.id]);
  useFocusEffect(useCallback(() => void load(), [load]));
  useEffect(() => setError(null), [venueId, date, fromTime, toTime, capacity, minGuests, maxPerOrder, price, closes, terms, inviteOnly, code, reason, message, repeat, times, ask]);

  const heading = saved ? `${shortDay(saved.date)}, ${saved.fromTime}` : "Set the date and seats";
  const back = () => (router.canGoBack() ? router.back() : router.replace(`/(kitchen)/kitchen-experience?id=${encodeURIComponent(params.experienceId)}` as never));
  if (failure) return <SetupScreen title={heading} onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!venues || (params.id && !saved)) return <SetupScreen title={heading} onBack={back}><LoadingState label="Loading..." /></SetupScreen>;
  if (venues.length === 0) {
    return (
      <SetupScreen title={heading} onBack={back} action="Add a place" onAction={() => router.push("/(kitchen)/kitchen-venue" as never)}>
        <Notice tone="info" title="Add where you'll host first">Each date needs a place Eki has checked.</Notice>
      </SetupScreen>
    );
  }

  const venue = venues.find((entry) => entry.id === venueId);
  const sold = (saved?.seatsTaken ?? 0) > 0;
  const cancelled = saved?.status === "CANCELLED";
  const today = new Date().toISOString().slice(0, 10);
  const run = async (work: () => Promise<void>, fallback: string) => {
    setBusy(true);
    setError(null);
    setNote(null);
    setAddedNote(null);
    try {
      await work();
    } catch (err) {
      setError(reasonOf(err, fallback));
    } finally {
      setBusy(false);
    }
  };
  const problem = (): string | null => {
    if (!venue) return "Choose where you'll host.";
    if (!date) return "Choose the date.";
    if (toTime <= fromTime) return "The end time must be after the start time.";
    if (capacity > venue.capacity) return `${venue.name} takes up to ${venue.capacity} guests.`;
    if (minGuests > capacity) return "The fewest guests can't be more than the seats.";
    if (!toCents(price)) return "Check the price per seat.";
    return null;
  };
  /** Adds the later dates and says which ones didn't fit. */
  const addDates = async (id: string): Promise<string> => {
    if (repeat === "NO") return "";
    const { added, skipped } = await bookingsService.repeatDate(id, repeat, times);
    setRepeat("NO");
    const done = added.length > 0 ? `Added ${added.map((entry) => shortDay(entry)).join(", ")}.` : "No dates were added.";
    return skipped.length > 0 ? `${done} Not added: ${skipped.map((entry) => `${shortDay(entry.date)} (${entry.reason})`).join(", ")}` : done;
  };
  const addOnly = () => {
    if (saved) void run(async () => setAddedNote(await addDates(saved.id)), "The dates weren't added. Try again.");
  };
  const write = () => {
    if (!saved) return;
    if (message.trim().length < 3) return setError("Write your message first.");
    void run(async () => {
      const { sent } = await bookingsService.messageGuests(saved.id, message.trim());
      setMessage("");
      setAsk(null);
      setNote(`Sent to ${sent} ${sent === 1 ? "booking" : "bookings"}.`);
    }, "Your message wasn't sent. Try again.");
  };
  const save = (open: boolean) => {
    const stop = problem();
    if (stop) return setError(stop);
    void run(async () => {
      let next = await bookingsService.saveDate(saved?.id ?? null, {
        experienceId: params.experienceId, venueId, date: date!, fromTime, toTime, capacity, minGuests,
        priceInCents: toCents(price)!, maxPerOrder: Math.min(maxPerOrder, capacity), bookByHours: Number(closes), terms, inviteOnly,
      });
      setSaved(next);
      if (open && next.status !== "OPEN") next = await bookingsService.openDate(next.id);
      if (!saved) router.setParams({ id: next.id });
      setList(await bookingsService.guests(next.id));
      show(next);
      const more = await addDates(next.id);
      setNote(`${next.status === "OPEN" ? "Seats are on sale." : "Saved."}${more ? ` ${more}` : ""}`);
    }, "The date wasn't saved. Try again.");
  };
  const move = () => {
    if (!saved || !date) return;
    if (toTime <= fromTime) return setError("The end time must be after the start time.");
    if (reason.trim().length < 5) return setError("Tell your guests why, in a few words.");
    void run(async () => {
      show(await bookingsService.moveDate(saved.id, { date, fromTime, toTime, reason: reason.trim() }));
      setReason("");
      setAsk(null);
      setNote("Moved. Every guest was told and can cancel for a full refund.");
    }, "The date wasn't moved. Try again.");
  };
  const cancel = () => {
    if (!saved) return;
    if (reason.trim().length < 5) return setError("Tell your guests why, in a few words.");
    void run(async () => {
      await bookingsService.cancelDate(saved.id, reason.trim());
      setAsk(null);
      await load();
    }, "The date wasn't cancelled. Try again.");
  };
  const checkIn = (input: { code?: string; ticketId?: string; undo?: boolean }) => {
    if (!saved) return;
    if (input.code !== undefined && input.code.trim().length < 6) return setError("Type the 6 letters and numbers on the guest's ticket.");
    void run(async () => {
      const next = await bookingsService.checkIn(saved.id, input.code !== undefined ? { code: input.code.trim().toUpperCase() } : input);
      setList(next);
      setCode("");
      setNote(input.undo ? "Check-in undone." : next.already ? "Already checked in. Nothing changed." : "Checked in.");
    }, "That didn't work. Try again.");
  };
  const invite = () => {
    if (!saved?.inviteLink) return;
    void Share.share({ message: `You're invited: ${saved.title}, ${shortDay(saved.date)} at ${saved.fromTime}. Book your seat here: ${saved.inviteLink}` });
  };

  const footer = cancelled ? undefined : ask === "MOVE" ? "Move this date" : sold ? undefined : saved?.status === "OPEN" ? "Save" : "Save and open seats";
  const onFooter = ask === "MOVE" ? move : () => save(true);
  return (
    <SetupScreen title={heading} subtitle={saved?.title ?? "Event date"} onBack={back} action={footer} onAction={onFooter} busy={busy} error={ask ? null : error}>
      {saved ? <Notice tone={DATE_LOOK(saved).tone === "bad" ? "bad" : DATE_LOOK(saved).tone === "good" ? "good" : "info"} title={DATE_LOOK(saved).text}>{cancelled ? saved.cancelReason ?? "Every guest was refunded in full." : `${saved.seatsPaid} of ${saved.capacity} seats paid${saved.minGuests > 1 && !saved.goAhead ? `. If fewer than ${saved.minGuests} are paid when booking closes, the date is cancelled and everyone is refunded.` : "."}`}</Notice> : null}
      {saved?.movedFrom ? <Hint>{`Moved from ${shortDay(saved.movedFrom)}. Guests can cancel for a full refund.`}</Hint> : null}
      {note ? <Notice tone="good" title={note} /> : null}

      {list && list.guests.length > 0 ? (
        <>
          <Heading>{`Guests (${list.checkedIn} of ${list.guests.length} in)`}</Heading>
          {saved && saved.date === today ? (
            <Card>
              {canScanCodes() ? <KitchenButton title="Scan ticket" onPress={() => router.push(`/(kitchen)/kitchen-scan-tickets?id=${encodeURIComponent(saved.id)}` as never)} /> : null}
              <TextField label="Ticket code" value={code} onChange={(value) => setCode(value.toUpperCase())} autoCapitalize="characters" placeholder="K7P2QX" maxLength={6} />
              <KitchenButton title="Check in" line={canScanCodes()} busy={busy} onPress={() => checkIn({ code })} />
            </Card>
          ) : <Hint>Check-in opens on the day. You scan the guest's ticket, type its code, or tap their name.</Hint>}
          {list.guests.map((guest) => (
            <Row
              key={guest.id}
              title={guest.name}
              lines={[guest.dietary, guest.orderNumber, guest.code ? `Code ${guest.code}` : null]}
              pill={guest.checkedIn ? { text: "In", tone: "good" } : { text: "Not in yet", tone: "plain" }}
              onPress={saved?.date === today ? () => checkIn({ ticketId: guest.id, undo: guest.checkedIn }) : undefined}
            />
          ))}
          {saved?.date === today ? <Hint>Tap a name to check them in, or tap again to undo.</Hint> : null}
          {!cancelled && ask !== "WRITE" ? <KitchenButton title="Message all guests" line onPress={() => setAsk("WRITE")} /> : null}
          {ask === "WRITE" ? (
            <Card>
              <TextField label="Message to all guests" value={message} onChange={setMessage} multiline placeholder="Doors open at 18:45. Please ring the side bell." hint="About this date only. Everyone with a paid seat gets it by email and in the app." maxLength={1000} />
              {error ? <Notice tone="bad" title={error} /> : null}
              <KitchenButton title="Send to all guests" busy={busy} onPress={write} />
              <KitchenButton title="Don't send" line onPress={() => setAsk(null)} />
            </Card>
          ) : null}
          {list.listUrl ? <KitchenButton title="Download list" line onPress={() => void WebBrowser.openBrowserAsync(list.listUrl!).catch(() => setError("We couldn't open the list. Try again."))} /> : null}
        </>
      ) : null}

      {!cancelled ? (
        <>
          <Heading>{sold ? "Date and place" : "Where and when"}</Heading>
          {sold && ask !== "MOVE" ? <Hint>Guests have booked, so the place, price and terms stay as they are. You can still move the date.</Hint> : null}
          {!sold ? <Chips label="Place" options={venues.map((entry) => ({ value: entry.id, label: entry.status === "APPROVED" ? entry.name : `${entry.name} (not checked yet)` }))} selected={[venueId]} onToggle={setVenueId} /> : null}
          {venue && venue.status !== "APPROVED" ? <Hint>You can save this date now. Seats go on sale once Eki approves the place.</Hint> : null}
          {!sold || ask === "MOVE" ? (
            <>
              <DatePickerField label="Date" value={date} onChange={setDate} minimumDate={new Date(Date.now() + 86_400_000)} />
              <Card>
                <TimeStepper label="Starts" value={fromTime} onChange={setFromTime} />
                <TimeStepper label="Ends" value={toTime} onChange={setToTime} />
              </Card>
            </>
          ) : <Row title={`${shortDay(saved!.date)}, ${saved!.fromTime} to ${saved!.toTime}`} lines={[saved!.venueName]} />}
          {!sold ? (
            <>
              <Heading>Seats</Heading>
              <Card>
                <Stepper label="Seats" value={capacity} min={1} max={venue?.capacity ?? 200} onChange={setCapacity} />
                <Stepper label="Fewest guests to go ahead" value={minGuests} min={1} max={capacity} onChange={setMinGuests} />
                <Stepper label="Most seats in one booking" value={maxPerOrder} min={1} max={capacity} onChange={setMaxPerOrder} />
              </Card>
              <TextField label={`Price per seat (${moneySign(saved?.currency ?? "GBP")})`} value={price} onChange={setPrice} keyboardType="decimal-pad" placeholder="35.00" maxLength={10} />
              <FieldTitle>Booking closes</FieldTitle>
              <Chips label="Booking closes" options={CLOSES} selected={[closes]} onToggle={setCloses} />
              <FieldTitle>Cancelling</FieldTitle>
              <Chips label="Cancellation terms" options={TERMS_OPTIONS} selected={[terms]} onToggle={(value) => setTerms(value as Terms)} />
              <Hint>{`${TERMS_OPTIONS.find((entry) => entry.value === terms)?.words} If you cancel or too few book, everyone gets everything back.`}</Hint>
              <Tick label="Invite only: hide this date from your store page" on={inviteOnly} onChange={setInviteOnly} />
            </>
          ) : <Row title="Per seat" right={money(saved!.priceInCents, saved!.currency)} lines={[`Buyers see: ${saved!.termsInWords}`]} />}

          {ask === "MOVE" ? <TextField label="Why? Guests see this." value={reason} onChange={setReason} multiline placeholder="The room isn't free that night" maxLength={300} /> : null}

          {ask !== "MOVE" ? (
            <>
              <FieldTitle>Repeat this date</FieldTitle>
              <Chips label="Repeat this date" options={REPEAT} selected={[repeat]} onToggle={(value) => setRepeat(value as Repeat)} />
              {repeat !== "NO" ? (
                <>
                  <Card><Stepper label="How many more dates" value={times} min={1} max={12} onChange={setTimes} /></Card>
                  <Hint>{`Same place, seats and price, ${repeat === "WEEKLY" ? "every week" : "once a month on the same weekday"}. You can change or cancel each date on its own.`}</Hint>
                  {saved ? <KitchenButton title={times === 1 ? "Add this date" : "Add these dates"} busy={busy} onPress={addOnly} /> : null}
                </>
              ) : null}
              {addedNote ? <Notice tone="info" title={addedNote} /> : null}
            </>
          ) : null}

          {saved?.inviteLink ? <KitchenButton title="Share the invite link" line onPress={invite} /> : null}
          {saved && saved.status === "DRAFT" ? <KitchenButton title="Save without opening" line busy={busy} onPress={() => save(false)} /> : null}
          {saved && saved.status !== "DRAFT" && ask !== "MOVE" ? <Heading>Change or cancel this experience</Heading> : null}
          {saved && sold && ask !== "MOVE" ? <KitchenButton title="Move to another date" line onPress={() => setAsk("MOVE")} /> : null}
          {ask === "MOVE" ? <Hint>Moving needs at least two days' notice. Every guest is told and can cancel for a full refund.</Hint> : null}
          {ask === "MOVE" ? <KitchenButton title="Don't move it" line onPress={() => { if (saved) show(saved); setAsk(null); }} /> : null}
          {saved && saved.status !== "DRAFT" && ask !== "MOVE" ? <KitchenButton title="Cancel this date" line onPress={() => setAsk("CANCEL")} /> : null}
          {ask === "CANCEL" ? (
            <>
              <TextField label="Why? Guests see this." value={reason} onChange={setReason} multiline placeholder="I'm unwell" maxLength={300} />
              <AskFirst question="Cancel this date?" body={`Every guest gets everything back${saved && saved.seatsPaid > 0 ? ` (${saved.seatsPaid} ${saved.seatsPaid === 1 ? "seat" : "seats"})` : ""}. Cancelling often can pause your events.`} yes="Cancel date" no="Keep it" busy={busy} onYes={cancel} onNo={() => setAsk(null)} />
            </>
          ) : null}
          {ask && ask !== "WRITE" && error ? <Notice tone="bad" title={error} /> : null}
        </>
      ) : null}
    </SetupScreen>
  );
}
