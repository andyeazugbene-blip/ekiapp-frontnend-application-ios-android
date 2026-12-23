import React, { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";

import { Card, MonthGrid, Tick, TimeStepper, WindowsEditor, draftWindows, type WindowDraft } from "../../components/home-cook/KitchenInputs";
import { AskFirst, KitchenButton } from "../../components/home-cook/KitchenRows";
import { Chips, Heading, Hint, LinkButton, Notice, SetupScreen, TextField } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { addDays, fromCents, kitchenService, money, moneySign, shortDay, toCents, toCount, type Meal } from "../../services/kitchenService";
import { reasonOf } from "../../services/kitchenToolsService";
import { stallService, type Stall } from "../../services/stallService";
import { classifyFailure } from "../../utils/disputeHelpers";

interface MealDraft { stock: string; ownPrices: boolean; prices: Record<string, string> }

/** U05 and U06: where, when, what you bring, and whether people can order ahead. */
export default function KitchenStallEditScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string }>();
  const [saved, setSaved] = useState<Stall | null>(null);
  const [meals, setMeals] = useState<Meal[] | null>(null);
  const [currency, setCurrency] = useState("GBP");
  const [today, setToday] = useState("");
  const [failure, setFailure] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [name, setName] = useState("");
  const [area, setArea] = useState("");
  const [address, setAddress] = useState("");
  const [note, setNote] = useState("");
  const [date, setDate] = useState<string | null>(null);
  const [month, setMonth] = useState("");
  const [from, setFrom] = useState("10:00");
  const [to, setTo] = useState("16:00");
  const [chosen, setChosen] = useState<Record<string, MealDraft>>({});
  const [preorders, setPreorders] = useState(true);
  const [closesOn, setClosesOn] = useState<"DAY_BEFORE" | "SAME_DAY">("DAY_BEFORE");
  const [closesAt, setClosesAt] = useState("18:00");
  const [slots, setSlots] = useState<WindowDraft[]>([]);
  const [permission, setPermission] = useState(false);

  const load = useCallback(async () => {
    setFailure(null);
    try {
      const [menu, schedule, stall] = await Promise.all([kitchenService.meals(), kitchenService.schedule(), params.id ? stallService.get(params.id) : null]);
      setCurrency(schedule.currency);
      setToday(schedule.today);
      setMonth((stall?.date ?? schedule.today).slice(0, 7));
      if (stall) {
        setName(stall.name);
        setArea(stall.area ?? "");
        setAddress(stall.address);
        setNote(stall.note ?? "");
        setDate(stall.date);
        setFrom(stall.from);
        setTo(stall.to);
        setChosen(Object.fromEntries(stall.meals.map((meal) => [meal.mealId, { stock: String(meal.stock), ownPrices: Object.keys(meal.prices).length > 0, prices: Object.fromEntries(meal.sizes.map((size) => [size.id, fromCents(size.priceInCents)])) }])));
        setPreorders(stall.preorders);
        if (stall.preorderByDate) setClosesOn(stall.preorderByDate === stall.date ? "SAME_DAY" : "DAY_BEFORE");
        if (stall.preorderByTime) setClosesAt(stall.preorderByTime);
        setSlots(draftWindows(stall.slots));
        setPermission(true);
      }
      setSaved(stall);
      // A meal already on the stall stays in the list even when it was paused since.
      setMeals(menu.items.filter((meal) => meal.status === "LIVE" || stall?.meals.some((entry) => entry.mealId === meal.id)));
    } catch (err) {
      setFailure(err);
    }
  }, [params.id]);
  useEffect(() => void load(), [load]);
  useEffect(() => setError(null), [name, address, date, from, to, chosen, preorders, closesOn, closesAt, slots, permission]);

  const back = () => (router.canGoBack() ? router.back() : router.replace("/(kitchen)/kitchen-stalls" as never));
  const heading = params.id ? "Change this pop-up" : "Sell at an event or market";
  if (failure) return <SetupScreen title={heading} onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!meals) return <SetupScreen title={heading} onBack={back}><LoadingState label="Loading..." /></SetupScreen>;
  if (deleting) {
    return (
      <SetupScreen key="delete" title={heading} onBack={() => setDeleting(false)} error={error}>
        <AskFirst question={`Delete ${saved?.name}?`} body="Nobody has seen this pop-up yet. You can't undo this." yes="Delete it" no="Keep it" busy={busy} onNo={() => setDeleting(false)} onYes={() => {
          setBusy(true);
          void stallService.remove(saved!.id).then(() => router.replace("/(kitchen)/kitchen-stalls" as never)).catch((err) => { setDeleting(false); setError(reasonOf(err, "We couldn't delete it. Try again.")); }).finally(() => setBusy(false));
        }} />
      </SetupScreen>
    );
  }

  const live = saved !== null && saved.phase !== "DRAFT";
  const ordered = (saved?.orders ?? []).some((order) => order.step !== "REFUNDED");
  const picked = meals.filter((meal) => chosen[meal.id]);
  const problem = (): string | null => {
    if (!name.trim()) return "Give the event name.";
    if (!address.trim()) return "Add the address.";
    if (!date) return "Choose the day.";
    if (to <= from) return "The closing time must be after the opening time.";
    if (picked.length === 0) return "Choose at least one meal to sell.";
    const short = picked.find((meal) => !toCount(chosen[meal.id].stock));
    if (short) return `Say how many ${short.title} you're bringing.`;
    const unpriced = picked.find((meal) => chosen[meal.id].ownPrices && meal.sizes.some((size) => !toCents(chosen[meal.id].prices[size.id] ?? "")));
    if (unpriced) return `Check the prices of ${unpriced.title}.`;
    if (preorders && slots.some((slot) => slot.to <= slot.from || slot.from < from || slot.to > to)) return "Each collection time must be while your stall is open.";
    if (!permission) return "Confirm that you're allowed to sell food here.";
    return null;
  };
  const save = async (publish: boolean) => {
    const stop = problem();
    if (stop) return setError(stop);
    setBusy(true);
    setError(null);
    try {
      const stall = await stallService.save(saved?.id ?? null, {
        name: name.trim(), area: area.trim(), address: address.trim(), note: note.trim(), date: date!, from, to,
        preorders, preorderByDate: preorders ? (closesOn === "SAME_DAY" ? date! : addDays(date!, -1)) : null, preorderByTime: preorders ? closesAt : null,
        slots: preorders ? slots.map((slot) => ({ from: slot.from, to: slot.to, maxOrders: toCount(slot.maxOrders) })) : [],
        meals: picked.map((meal) => { const draft = chosen[meal.id]; return { mealId: meal.id, stock: toCount(draft.stock)!, prices: draft.ownPrices ? Object.fromEntries(meal.sizes.map((size) => [size.id, toCents(draft.prices[size.id])!])) : {} }; }),
        permission, publish,
      });
      if (saved && router.canGoBack()) return router.back();
      router.replace(`/(kitchen)/kitchen-stall?id=${encodeURIComponent(stall.id)}` as never);
    } catch (err) {
      setError(reasonOf(err, "We couldn't save this. Try again."));
    } finally {
      setBusy(false);
    }
  };
  const setMeal = (id: string, next: Partial<MealDraft>) => setChosen((all) => ({ ...all, [id]: { ...all[id], ...next } }));
  const flip = (meal: Meal) => setChosen((all) => {
    const next = { ...all };
    if (next[meal.id]) delete next[meal.id];
    else next[meal.id] = { stock: "", ownPrices: false, prices: Object.fromEntries(meal.sizes.map((size) => [size.id, fromCents(size.priceInCents)])) };
    return next;
  });

  return (
    <SetupScreen title={heading} subtitle="Let buyers pre-order and collect from your stall." onBack={back} action={live ? "Save changes" : "Publish pop-up"} onAction={() => void save(!live)} busy={busy} error={error}>
      {ordered ? <Notice tone="info" title="People have ordered">The name, address, day and opening times stay the same. If you can't go, cancel the pop-up and everyone gets their money back.</Notice> : (
        <>
          <TextField label="Event name" value={name} onChange={setName} placeholder="Peckham Night Market" maxLength={80} />
          <TextField label="Address" value={address} onChange={setAddress} placeholder="Copeland Park, 133 Copeland Rd, London" maxLength={300} />
        </>
      )}
      <TextField label="Area (optional)" value={area} onChange={setArea} placeholder="Peckham" maxLength={80} />
      <TextField label="How to find your stall (optional)" value={note} onChange={setNote} placeholder="Green tent, next to the main gate" multiline maxLength={300} />

      {ordered ? null : (
        <>
          <Heading>Date and times</Heading>
          <MonthGrid month={month} onMonth={setMonth} selected={date} onSelect={setDate} today={today} />
          <Card><View style={{ flexDirection: "row", gap: 16 }}><TimeStepper label="Opens" value={from} onChange={setFrom} /><TimeStepper label="Closes" value={to} onChange={setTo} /></View></Card>
        </>
      )}

      <Heading>Items available</Heading>
      <Hint>Choose from your menu, and say how many you're bringing. We count every order and sale, so you never sell the same food twice.</Hint>
      {meals.length === 0 ? <Notice tone="wait" title="No live meals yet" action="Open your menu" onAction={() => router.push("/(kitchen)/kitchen-menu" as never)}>Put a meal live on your menu first.</Notice> : null}
      {meals.map((meal) => {
        const draft = chosen[meal.id];
        return (
          <Card key={meal.id}>
            <Tick label={`${meal.title}, ${meal.sizes.length > 1 ? "from " : ""}${money(meal.fromPriceInCents, currency)}${meal.status === "LIVE" ? "" : " (not live)"}`} on={Boolean(draft)} onChange={() => flip(meal)} />
            {draft ? (
              <>
                <TextField label="How many are you bringing?" value={draft.stock} onChange={(stock) => setMeal(meal.id, { stock })} keyboardType="number-pad" placeholder="40" maxLength={5} />
                <Tick label="Different price at this event" on={draft.ownPrices} onChange={(ownPrices) => setMeal(meal.id, { ownPrices })} />
                {draft.ownPrices ? meal.sizes.map((size) => (
                  <TextField key={size.id} label={`${meal.sizes.length > 1 ? size.label : "Price"} (${moneySign(currency)})`} value={draft.prices[size.id] ?? ""} onChange={(price) => setMeal(meal.id, { prices: { ...draft.prices, [size.id]: price } })} keyboardType="decimal-pad" maxLength={10} />
                )) : null}
              </>
            ) : null}
          </Card>
        );
      })}

      <Heading>Pre-orders</Heading>
      <Card><Tick label="People can order and pay before the day" on={preorders} onChange={setPreorders} /></Card>
      {preorders ? (
        <>
          <Card>
            <Chips label="Pre-order closes" options={[{ value: "DAY_BEFORE", label: "The day before" }, { value: "SAME_DAY", label: "On the day" }]} selected={[closesOn]} onToggle={(value) => setClosesOn(value as "DAY_BEFORE" | "SAME_DAY")} />
            <TimeStepper label="Pre-order closes at" value={closesAt} onChange={setClosesAt} />
            {date ? <Hint>{`Closes ${shortDay(closesOn === "SAME_DAY" ? date : addDays(date, -1))} at ${closesAt}.`}</Hint> : null}
          </Card>
          <Hint>Collection times (optional). Without them, people collect any time your stall is open.</Hint>
          <WindowsEditor start={from} windows={slots} onChange={setSlots} />
        </>
      ) : null}

      <Card><Tick label="I have permission to sell food at this event, and any licence it needs." on={permission} onChange={setPermission} /></Card>
      {live ? null : <KitchenButton line title="Save and finish later" disabled={busy} onPress={() => void save(false)} />}
      {saved?.phase === "DRAFT" ? <LinkButton title="Delete this pop-up" onPress={() => setDeleting(true)} /> : null}
    </SetupScreen>
  );
}
