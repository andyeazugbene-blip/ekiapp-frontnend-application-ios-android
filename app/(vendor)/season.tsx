import React, { useCallback, useEffect, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";

import { Card, MonthGrid, TimeStepper } from "../../components/home-cook/KitchenInputs";
import { AskFirst, KitchenButton } from "../../components/home-cook/KitchenRows";
import { Chips, ChoiceCard, FieldTitle, Heading, Hint, LinkButton, Notice, SetupScreen, TextField } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { addDays, shortDay } from "../../services/kitchenService";
import { seasonService, type Occasion, type Season, type SeasonOptions } from "../../services/sellerGrowthService";
import { classifyFailure } from "../../utils/disputeHelpers";
import { goBackOrReplace } from "../../utils/navigation";
import { PUBLIC_DOMAIN } from "../../utils/shareLinks";

const toggle = (ids: string[], id: string) => (ids.includes(id) ? ids.filter((entry) => entry !== id) : [...ids, id]);

/** Tabs keep a screen alive, so each page and each new plan gets a form of its own. */
export default function SeasonScreen() {
  const params = useLocalSearchParams<{ id?: string; plan?: string }>();
  return <SeasonForm key={params.id ?? params.plan ?? "new"} id={params.id} />;
}

/** Handbook M08 "Plan your next seasonal menu" and M16 "Open your festive pre-orders". */
function SeasonForm({ id }: { id?: string }) {
  const router = useRouter();
  const [options, setOptions] = useState<SeasonOptions | null>(null);
  const [saved, setSaved] = useState<Season | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [occasion, setOccasion] = useState<Occasion | null>(null);
  const [title, setTitle] = useState("");
  const [intro, setIntro] = useState("");
  const [eventOn, setEventOn] = useState<string | null>(null);
  const [eventMonth, setEventMonth] = useState("");
  const [closeOn, setCloseOn] = useState<string | null>(null);
  const [closeMonth, setCloseMonth] = useState("");
  const [closeTime, setCloseTime] = useState("20:00");
  const [cookingDayIds, setCookingDayIds] = useState<string[]>([]);
  const [productIds, setProductIds] = useState<string[]>([]);
  const [partyOrders, setPartyOrders] = useState(false);
  const [asking, setAsking] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const show = useCallback((row: Season) => {
    setSaved(row);
    setOccasion(row.occasion);
    setTitle(row.title);
    setIntro(row.intro);
    setEventOn(row.eventOn);
    setEventMonth(row.eventOn.slice(0, 7));
    setCloseOn(row.orderByDate);
    setCloseMonth(row.orderByDate.slice(0, 7));
    setCloseTime(row.orderByTime);
    setCookingDayIds(row.cookingDayIds);
    setProductIds(row.productIds);
    setPartyOrders(row.partyOrders);
  }, []);

  const load = useCallback(() => {
    setFailure(null);
    Promise.all([seasonService.options(), id ? seasonService.get(id) : null]).then(([choices, row]) => {
      setOptions(choices);
      if (row) show(row);
      else { setEventMonth(choices.today.slice(0, 7)); setCloseMonth(choices.today.slice(0, 7)); }
    }).catch(setFailure);
  }, [id, show]);
  useEffect(load, [load]);
  // A message about a missing answer goes as soon as the seller changes something.
  useEffect(() => setError(""), [occasion, title, intro, eventOn, closeOn, closeTime, cookingDayIds, productIds, partyOrders]);

  const pickEvent = (day: string) => {
    if (!options) return;
    if (day > options.lastDay) return setError("Choose a date in the next 12 months.");
    setError("");
    setEventOn(day);
    // A closing date that no longer fits moves to three days before, or today when the day is near.
    if (!closeOn || closeOn > day) {
      const before = addDays(day, -3);
      const next = before < options.today ? options.today : before;
      setCloseOn(next);
      setCloseMonth(next.slice(0, 7));
    }
  };

  const pickOccasion = (value: string) => {
    const start = options?.starts.find((entry) => entry.occasion === value);
    if (!start) return;
    const earlier = options?.starts.find((entry) => entry.occasion === occasion);
    setOccasion(start.occasion);
    // Words the seller wrote stay. Only the suggested ones change with the occasion.
    if (!title.trim() || title === earlier?.title) setTitle(start.title);
    if (!intro.trim() || intro === earlier?.intro) setIntro(start.intro);
    if (start.date) {
      setEventMonth(start.date.slice(0, 7));
      setEventOn(start.date);
      const before = addDays(start.date, -3);
      const next = options && before < options.today ? options.today : before;
      setCloseOn(next);
      setCloseMonth(next.slice(0, 7));
    }
  };

  const run = async (work: () => Promise<Season>, done?: () => void) => {
    setError("");
    setJustSaved(false);
    setBusy(true);
    try {
      show(await work());
      done?.();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "We couldn't save that. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const save = (publish: boolean) => {
    if (!occasion) return setError("Choose the occasion.");
    if (!title.trim()) return setError("Add a title.");
    if (!intro.trim()) return setError("Add a message to buyers.");
    if (!eventOn) return setError("Choose the date.");
    if (!closeOn) return setError("Choose when orders close.");
    const input = { occasion, title: title.trim(), intro: intro.trim(), eventOn, orderByDate: closeOn, orderByTime: closeTime, cookingDayIds, productIds, partyOrders };
    void run(async () => {
      const row = await seasonService.save(input, saved?.id);
      setSaved(row);
      return publish ? seasonService.publish(row.id) : row;
    }, () => setJustSaved(true));
  };

  const back = () => goBackOrReplace(router, "/(vendor)/seasons" as never);
  const open = (path: string) => void WebBrowser.openBrowserAsync(`${PUBLIC_DOMAIN}${path}`);
  if (failure) return <SetupScreen title="Seasonal page" onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={load} /></SetupScreen>;
  if (!options) return <SetupScreen title="Seasonal page" onBack={back}><LoadingState label="Loading…" /></SetupScreen>;

  if (saved?.state === "CLOSED") {
    return (
      <SetupScreen title={saved.title} subtitle={saved.eventText} onBack={back}>
        <Notice tone="info" title="Orders have closed">Buyers who open the link see that it has closed, with a way to your store. Plan a new page for the next season.</Notice>
        <KitchenButton title="See the page" line onPress={() => open(saved.path)} />
      </SetupScreen>
    );
  }

  const live = saved?.state === "OPEN";
  const start = options.starts.find((entry) => entry.occasion === occasion);
  // Days and items linked earlier but no longer on offer stay listed, so they can be taken off.
  const goneDays = cookingDayIds.filter((id) => !options.cookingDays.some((day) => day.id === id));
  const goneItems = productIds.filter((id) => !options.items.some((item) => item.id === id));
  const nothingToAdd = options.cookingDays.length === 0 && options.items.length === 0 && !options.party;

  return (
    <SetupScreen title={saved ? "Seasonal page" : "Plan a season"} subtitle={live ? "Taking orders" : "One page, one closing date"} onBack={back} action={live ? "Save changes" : "Publish"} onAction={() => save(!live)} busy={busy} error={error}>
      {justSaved ? <Notice tone="good" title={live ? "Your page is live" : "Draft saved"}>{live ? "Share it below." : "Only you can see it until you publish."}</Notice> : null}
      {live && saved ? (
        <>
          {saved.cardPath ? <KitchenButton title="Share it" onPress={() => open(saved.cardPath!)} /> : null}
          <KitchenButton title="Send it to your buyers" line onPress={() => router.push(`/(vendor)/campaign?season=${encodeURIComponent(saved.id)}&fresh=${Date.now()}` as never)} />
          <KitchenButton title="See the page" line onPress={() => open(saved.path)} />
        </>
      ) : null}
      <Heading>What's the occasion?</Heading>
      <Chips label="Occasion" options={options.starts.map((entry) => ({ value: entry.occasion, label: entry.label }))} selected={occasion ? [occasion] : []} onToggle={pickOccasion} />
      {occasion ? (
        <>
          <TextField label="Title" value={title} onChange={setTitle} maxLength={60} placeholder="Family feast" />
          <TextField label="Message to buyers" value={intro} onChange={setIntro} multiline maxLength={400} placeholder="Tell them what you're making" />
          <Heading>When is it?</Heading>
          {start?.dateNote ? <Hint>{start.dateNote}</Hint> : null}
          <MonthGrid month={eventMonth} onMonth={setEventMonth} selected={eventOn} onSelect={pickEvent} today={options.today} />
          <Heading>When do orders close?</Heading>
          <MonthGrid month={closeMonth} onMonth={setCloseMonth} selected={closeOn} onSelect={(day) => (eventOn && day > eventOn ? setError("Orders must close on or before the day itself.") : (setCloseOn(day), setError("")))} today={options.today} />
          <Card>
            <TimeStepper label="At" value={closeTime} onChange={setCloseTime} />
            {closeOn ? <Hint>{`Orders close ${shortDay(closeOn)} at ${closeTime}. A cooking day that closes earlier keeps its own time.`}</Hint> : null}
          </Card>
          <Heading>What's on the page?</Heading>
          {nothingToAdd ? <Notice tone="wait" title="Nothing to add yet">Open a cooking day or put a foodstuff on sale first. You can save this as a draft.</Notice> : null}
          {options.cookingDays.length || goneDays.length ? (
            <>
              <FieldTitle>Cooking days</FieldTitle>
              <Chips label="Cooking days" options={[...options.cookingDays.map((day) => ({ value: day.id, label: day.title })), ...goneDays.map((id) => ({ value: id, label: "Not taking orders now" }))]} selected={cookingDayIds} onToggle={(id) => setCookingDayIds((ids) => toggle(ids, id))} />
            </>
          ) : null}
          {options.items.length || goneItems.length ? (
            <>
              <FieldTitle>Foodstuffs</FieldTitle>
              <Chips label="Foodstuffs" options={[...options.items.map((item) => ({ value: item.id, label: item.title })), ...goneItems.map((id) => ({ value: id, label: "Not on sale now" }))]} selected={productIds} onToggle={(id) => setProductIds((ids) => toggle(ids, id))} />
            </>
          ) : null}
          {options.party || partyOrders ? <ChoiceCard multiple title="Party orders" body="Buyers can ask you for a quote" selected={partyOrders} onPress={() => setPartyOrders(!partyOrders)} /> : null}
          <Hint>Prices and what's left come from your store, so the page is always right.</Hint>
        </>
      ) : null}
      {occasion && !live ? <LinkButton title="Save draft" onPress={() => save(false)} /> : null}
      {saved && !live ? <LinkButton title="See the draft" onPress={() => open(saved.path)} /> : null}
      {saved ? (asking ? (
        <AskFirst question={live ? "Close this page now?" : "Close this draft?"} body="It can't be opened again. Your cooking days and items stay in your store." yes="Close it" no="Keep it" busy={busy} onYes={() => void run(() => seasonService.end(saved.id), () => setAsking(false))} onNo={() => setAsking(false)} />
      ) : <LinkButton title={live ? "Close this page" : "Close this draft"} onPress={() => setAsking(true)} />) : null}
    </SetupScreen>
  );
}
