import React, { useCallback, useEffect, useState } from "react";
import { Share, View } from "react-native";
import { withSharePlace } from "../../utils/shareLinks";
import { useLocalSearchParams, useRouter } from "expo-router";

import { Card, Tick, TimeStepper } from "../../components/home-cook/KitchenInputs";
import { AskFirst, KitchenButton, Row } from "../../components/home-cook/KitchenRows";
import { Chips, Heading, Hint, LinkButton, Notice, SetupScreen, TextField } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { groupService, type CollectionPoint, type DayPoints, type Place } from "../../services/groupService";
import { addDays, fromCents, money, moneySign, shortDay, toCents, toCount } from "../../services/kitchenService";
import { reasonOf } from "../../services/kitchenToolsService";
import { classifyFailure } from "../../utils/disputeHelpers";

const DAYS_BEFORE = ["Same day", "Day before", "2 days before", "3 days before"];
const daysBetween = (later: string, earlier: string) => Math.max(0, Math.round((Date.parse(later) - Date.parse(earlier)) / 86_400_000));

/** F03: one place away from the kitchen where a cooking day's orders are handed over. */
export default function KitchenPointScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ day?: string; id?: string }>();
  const [data, setData] = useState<DayPoints | null>(null);
  const [saved, setSaved] = useState<CollectionPoint | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);

  const [name, setName] = useState("");
  const [area, setArea] = useState("");
  const [address, setAddress] = useState("");
  const [note, setNote] = useState("");
  const [hostName, setHostName] = useState("");
  const [hostContact, setHostContact] = useState("");
  const [permission, setPermission] = useState(false);
  const [from, setFrom] = useState("14:00");
  const [to, setTo] = useState("15:00");
  const [daysBefore, setDaysBefore] = useState("1");
  const [deadline, setDeadline] = useState("18:00");
  const [most, setMost] = useState("");
  const [fewest, setFewest] = useState("");
  const [fee, setFee] = useState("");

  const fill = useCallback((place: Place) => {
    setName(place.name);
    setArea(place.area ?? "");
    setAddress(place.address);
    setNote(place.note ?? "");
    setHostName(place.hostName);
    setHostContact(place.hostContact ?? "");
    setFrom(place.from);
    setTo(place.to);
    setFee(place.feeInCents ? fromCents(place.feeInCents) : "");
  }, []);
  const load = useCallback(async () => {
    setFailure(null);
    try {
      const next = await groupService.dayPoints(params.day ?? "");
      const point = params.id ? next.points.find((entry) => entry.id === params.id) ?? null : null;
      if (point) {
        fill(point);
        setPermission(true);
        setDaysBefore(String(daysBetween(point.date, point.orderByDate)));
        setDeadline(point.orderByTime);
        setMost(point.maxOrders ? String(point.maxOrders) : "");
        setFewest(point.minOrders ? String(point.minOrders) : "");
      } else {
        setDaysBefore(String(daysBetween(next.day.date, next.day.orderByDate)));
        setDeadline(next.day.orderByTime);
      }
      setSaved(point);
      setData(next);
    } catch (err) {
      setFailure(err);
    }
  }, [params.day, params.id, fill]);
  useEffect(() => void load(), [load]);
  useEffect(() => setError(null), [name, address, hostName, permission, from, to, daysBefore, deadline, most, fewest, fee]);

  const back = () => (router.canGoBack() ? router.back() : router.replace("/(kitchen)/kitchen-calendar" as never));
  const title = params.id ? "Collection point" : "Create a group collection point";
  if (failure) return <SetupScreen title={title} onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!data) return <SetupScreen title={title} onBack={back}><LoadingState label="Loading..." /></SetupScreen>;

  const { day, currency } = data;
  const locked = (saved?.orders ?? 0) > 0;
  const finished = saved?.status === "CANCELLED" || saved?.goAhead != null;
  const feeCents = fee.trim() ? toCents(fee) : 0;
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (err) {
      setError(reasonOf(err, "We couldn't save this. Try again."));
    } finally {
      setBusy(false);
    }
  };
  const problem = (): string | null => {
    if (!name.trim()) return "Add the name of the place.";
    if (!address.trim()) return "Add the full address.";
    if (!hostName.trim()) return "Say who gave you permission.";
    if (to <= from) return "The end time must be after the start time.";
    if (most.trim() && !toCount(most)) return "Check the most orders.";
    if (fewest.trim() && (toCount(fewest) ?? 0) < 2) return "The fewest orders has to be 2 or more.";
    if (feeCents === null) return "Check the fee.";
    if (!permission) return "Confirm that you have permission to hand out food there.";
    return null;
  };
  const save = () => {
    const stop = problem();
    if (stop) return setError(stop);
    void run(async () => {
      await groupService.savePoint(saved?.id ?? null, {
        cookingDayId: day.id, name: name.trim(), area: area.trim(), address: address.trim(), note: note.trim(), hostName: hostName.trim(), hostContact: hostContact.trim(),
        from, to, orderByDate: addDays(day.date, -Number(daysBefore)), orderByTime: deadline, maxOrders: toCount(most), minOrders: toCount(fewest), feeInCents: feeCents ?? 0, permission,
      });
      back();
    });
  };
  const share = () => {
    if (saved) void Share.share({ message: `Order food and collect it at ${saved.name} on ${shortDay(saved.date)}, ${saved.from} to ${saved.to}: ${withSharePlace(saved.shareUrl, "more")}` }).catch(() => undefined);
  };
  const setStatus = (status: "OPEN" | "CLOSED") => void run(async () => {
    if (saved) setSaved(await groupService.setPointStatus(saved.id, status));
  });
  const live = saved?.status === "OPEN" && !saved.dayIsDraft;

  return (
    <SetupScreen title={title} subtitle={`${day.name ?? "Cooking day"}, ${shortDay(day.date)}`} onBack={back} action={finished ? undefined : saved ? "Save changes" : "Save collection point"} onAction={save} busy={busy} error={error}>
      {saved?.dayIsDraft || (!saved && day.status === "DRAFT") ? <Notice tone="info">Buyers see this place once you publish the cooking day.</Notice> : null}
      {saved?.status === "CANCELLED" ? <Notice tone="bad" title="Not enough orders">{`${saved.name} didn't reach its minimum, so everyone collecting there was refunded in full.`}</Notice> : null}
      {saved?.goAhead ? <Notice tone="good" title="Going ahead">Enough people ordered.</Notice> : null}
      {saved?.status === "CLOSED" && !finished ? <Notice tone="wait" title="Not taking orders here" action="Take orders again" onAction={() => setStatus("OPEN")}>The deadline has passed, or you stopped new orders.</Notice> : null}
      {live ? <KitchenButton title="Share this place" onPress={share} /> : null}
      {saved ? <Row icon="people-outline" title={`${saved.paidOrders} ${saved.paidOrders === 1 ? "order" : "orders"} paid`} lines={["See who to pack for"]} onPress={() => router.push(`/(kitchen)/kitchen-group?kind=POINT&id=${encodeURIComponent(saved.id)}` as never)} /> : null}
      {finished ? null : (
        <>
          {!saved && data.places.length > 0 ? (
            <>
              <Heading>Use a place again</Heading>
              {data.places.slice(0, 4).map((place) => <Row key={place.address} icon="location-outline" title={place.name} lines={[place.address]} onPress={() => { fill(place); setPermission(false); }} />)}
            </>
          ) : null}
          <Heading>Where is it?</Heading>
          {locked ? <Notice tone="info">People have paid for this place, so its name, address, time, deadline and fewest orders stay the same.</Notice> : null}
          <TextField label="Name of the place" value={name} onChange={setName} placeholder="St Mary's Church" maxLength={80} />
          <TextField label="Area" value={area} onChange={setArea} placeholder="Headingley" hint="Everyone sees the name and area." maxLength={80} />
          <TextField label="Full address" value={address} onChange={setAddress} hint="Only people who paid see it." multiline maxLength={300} />
          <TextField label="How to find you there (optional)" value={note} onChange={setNote} placeholder="Side door, by the car park" multiline maxLength={500} />

          <Heading>Who said you can use it?</Heading>
          <TextField label="Their name" value={hostName} onChange={setHostName} maxLength={100} />
          <TextField label="Their phone or email (optional)" value={hostContact} onChange={setHostContact} hint="Only you see this." autoCapitalize="none" maxLength={120} />
          <Tick label="I have permission to hand out food here" on={permission} onChange={setPermission} />

          <Heading>When do people collect?</Heading>
          <Card><View style={{ flexDirection: "row", gap: 16 }}><TimeStepper label="From" value={from} onChange={setFrom} /><TimeStepper label="To" value={to} onChange={setTo} /></View></Card>

          <Heading>When do orders close?</Heading>
          <Card>
            <Chips label="Orders close" options={[...DAYS_BEFORE.map((label, index) => ({ value: String(index), label })), ...(Number(daysBefore) >= DAYS_BEFORE.length ? [{ value: daysBefore, label: `${daysBefore} days before` }] : [])]} selected={[daysBefore]} onToggle={setDaysBefore} />
            <TimeStepper label="At" value={deadline} onChange={setDeadline} />
            <Hint>{`${shortDay(addDays(day.date, -Number(daysBefore)))} at ${deadline}. The whole cooking day closes ${shortDay(day.orderByDate)} at ${day.orderByTime}, so choose that or earlier.`}</Hint>
          </Card>

          <Heading>Orders and fee</Heading>
          <TextField label="Most orders (optional)" value={most} onChange={setMost} keyboardType="number-pad" placeholder="No limit" maxLength={4} />
          <TextField label="Fewest orders (optional)" value={fewest} onChange={setFewest} keyboardType="number-pad" placeholder="No minimum" maxLength={4} />
          {fewest.trim() ? <Hint>{`If fewer than ${fewest.trim()} people have paid when orders close, there is no collection here and everyone gets all their money back. Buyers see this before they pay.`}</Hint> : null}
          <TextField label={`Fee for each order (${moneySign(currency)}, optional)`} value={fee} onChange={setFee} keyboardType="decimal-pad" placeholder="Free" maxLength={8} />
          <Hint>{feeCents ? `Each buyer pays ${money(feeCents, currency)} on top of their food. ${locked ? "A new fee is only for new orders." : ""}` : "Buyers only pay for their food."}</Hint>
        </>
      )}

      {live && !finished ? <LinkButton title="Stop new orders here" onPress={() => setStatus("CLOSED")} /> : null}
      {saved && !locked && !finished ? (
        removing ? (
          <AskFirst question={`Delete ${saved.name}?`} body="Nobody has ordered here." yes="Delete" busy={busy} onYes={() => void run(async () => { await groupService.deletePoint(saved.id); back(); })} onNo={() => setRemoving(false)} />
        ) : <LinkButton title="Delete this place" onPress={() => setRemoving(true)} />
      ) : null}
    </SetupScreen>
  );
}
