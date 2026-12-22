import React, { useCallback, useRef, useState } from "react";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";

import { Card } from "../../components/home-cook/KitchenInputs";
import { AskFirst, KitchenButton, Row, Stepper } from "../../components/home-cook/KitchenRows";
import { FieldTitle, Heading, Hint, LinkButton, Notice, SetupScreen, TextField } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { fromCents, money, moneySign, toCents } from "../../services/kitchenService";
import { reasonOf } from "../../services/kitchenToolsService";
import { kitService, type KitListing, type KitView } from "../../services/kitService";
import { classifyFailure } from "../../utils/disputeHelpers";

/** Whole packs for this many people, from the dish's recipe. */
const suggest = (listings: KitListing[], serves: number): Record<string, number> =>
  Object.fromEntries(listings.filter((item) => item.onSale && item.packsPerServing).map((item) => [item.id, Math.min(100, Math.max(1, Math.ceil(Number(((item.packsPerServing as number) * serves).toFixed(6)))))]));

/** CX01: the ingredients for one dish, sold as one listing. */
export default function KitchenKitScreen() {
  const router = useRouter();
  const { id, mealId } = useLocalSearchParams<{ id?: string; mealId?: string }>();
  const [data, setData] = useState<KitView | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [serves, setServes] = useState(4);
  const [price, setPrice] = useState("");
  const [picked, setPicked] = useState<Record<string, number>>({});
  const [touched, setTouched] = useState(false);
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  // A new number starts the screen from the top, where the result is.
  const [saves, setSaves] = useState(0);
  // Coming back from another screen refreshes stock and keeps what was typed.
  const typed = useRef(false);

  const fill = useCallback((next: KitView) => {
    setData(next);
    const start = next.kit?.serves ?? next.defaultServes;
    setServes(start);
    setName(next.kit?.name ?? (next.meal ? `${next.meal.title} kit`.slice(0, 80) : ""));
    setNote(next.kit?.note ?? "");
    setPrice(next.kit ? fromCents(next.kit.priceMinor) : "");
    setPicked(next.kit ? Object.fromEntries(next.kit.parts.map((part) => [part.productId, part.quantity])) : suggest(next.listings, start));
    setTouched(Boolean(next.kit));
    setAsking(false);
  }, []);
  const load = useCallback(async () => {
    setFailure(null);
    try {
      const next = await (id ? kitService.one(id) : kitService.forMeal(mealId ?? ""));
      if (typed.current) setData(next);
      else fill(next);
    } catch (err) { setFailure(err); }
  }, [id, mealId, fill]);
  useFocusEffect(useCallback(() => void load(), [load]));

  const back = () => (router.canGoBack() ? router.back() : router.replace("/(kitchen)/kitchen-menu" as never));
  const title = "Ingredient kit";
  if (failure && !data) return <SetupScreen title="Ingredient kit" onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!data) return <SetupScreen title="Ingredient kit" onBack={back}><LoadingState label="Loading..." /></SetupScreen>;
  if (!data.sellsFoodstuffs && !data.kit) {
    return <SetupScreen title={title} onBack={back}><Notice tone="info" title="Add Foodstuffs to your store first" action="Add Foodstuffs" onAction={() => router.push("/(kitchen)/kitchen-add-foodstuffs" as never)}>A kit is made from your own foodstuff listings. Your kitchen, buyers and earnings stay the same.</Notice></SetupScreen>;
  }
  if (data.listings.length === 0) {
    return <SetupScreen title={title} onBack={back}><Notice tone="info" title="Add your foodstuffs first" action="Add a foodstuff" onAction={() => router.push("/(vendor)/foodstuff-add" as never)}>List each ingredient you sell, then come back and put them in a kit.</Notice></SetupScreen>;
  }

  const { kit, currency } = data;
  const inKit = data.listings.filter((item) => picked[item.id]);
  const words = search.trim().toLowerCase();
  const rest = data.listings.filter((item) => item.onSale && !picked[item.id] && item.title.toLowerCase().includes(words));
  const apart = inKit.reduce((sum, item) => sum + item.priceMinor * picked[item.id], 0);
  const canMake = inKit.length === 0 ? 0 : Math.min(...inKit.map((item) => (item.onSale ? Math.floor(item.stock / picked[item.id]) : 0)));
  const short = inKit.find((item) => !item.onSale || Math.floor(item.stock / picked[item.id]) === canMake);

  const change = () => { typed.current = true; setError(null); setDone(null); };
  const setPart = (productId: string, quantity: number) => { change(); setTouched(true); setPicked((all) => { const next = { ...all }; if (quantity > 0) next[productId] = quantity; else delete next[productId]; return next; }); };
  const setPeople = (next: number) => { change(); setServes(next); if (!touched) setPicked(suggest(data.listings, next)); };

  const run = async (work: () => Promise<KitView | void>, said: string | null, fallback: string) => {
    setBusy(true); change();
    try {
      const next = await work();
      if (next) { fill(next); typed.current = false; setSaves((count) => count + 1); }
      if (said) setDone(said);
    } catch (err) { setError(reasonOf(err, fallback)); } finally { setBusy(false); }
  };
  const save = () => {
    const priceMinor = toCents(price);
    if (!name.trim()) return setError("Give your kit a name.");
    if (inKit.length === 0) return setError("Pick at least one foodstuff.");
    if (!priceMinor) return setError("Add a price for the kit.");
    const input = { name: name.trim(), note: note.trim() || null, serves, priceMinor, parts: inKit.map((item) => ({ productId: item.id, quantity: picked[item.id] })) };
    void run(() => (kit ? kitService.update(kit.id, input) : kitService.create(data.meal?.id ?? "", input)), kit ? "Kit saved" : "Your kit is on sale", "We couldn't save this kit. Try again.");
  };
  const remove = () => void run(async () => { await kitService.remove(kit!.id); back(); }, null, "We couldn't delete this kit. Try again.");

  return (
    <SetupScreen key={saves} title={title} subtitle={kit ? undefined : data.meal?.hasRecipe ? "Pick from your foodstuff listings. We've suggested them from your recipe." : "Pick from your foodstuff listings."} onBack={back} action={kit ? "Save changes" : "Publish kit"} onAction={save} busy={busy} error={error}>
      {done ? <Notice tone="good" title={done}>{data.meal?.live ? `Buyers see it on your ${data.meal.title} page and with your foodstuffs.` : "Buyers see it with your foodstuffs."}</Notice> : null}
      {kit?.hiddenByEki ? <Notice tone="bad" title="Eki took this kit off sale">Contact Eki support to talk about it.</Notice> : kit && !kit.live ? <Notice tone="wait" title="This kit is off sale" action="Put it back on sale" onAction={() => void run(() => kitService.setOnSale(kit.id, true), "Your kit is on sale", "We couldn't put it back on sale. Try again.")} /> : null}

      {data.meal ? <Heading>{`Sell the ingredients for ${data.meal.title}`}</Heading> : null}
      <FieldTitle>What goes in it</FieldTitle>
      <Card>
        {inKit.length === 0 ? <Hint>Nothing yet. Pick from your foodstuffs below.</Hint> : null}
        {inKit.map((item) => <Stepper key={item.id} label={[item.title, item.size].filter(Boolean).join(", ") + (item.onSale ? "" : " (off sale)")} value={picked[item.id]} min={0} max={100} onChange={(value) => setPart(item.id, value)} />)}
        {inKit.length > 0 ? <Hint>{canMake > 0 ? `You can make ${canMake} right now. ${short?.title ?? "The scarcest one"} runs out first.` : `${short?.title ?? "One of these"} ${short && !short.onSale ? "is off sale" : "has too little stock"}, so this kit shows as sold out.`}</Hint> : null}
      </Card>
      {data.listings.length > 8 ? <TextField label="Find a foodstuff" value={search} onChange={setSearch} placeholder="Rice" maxLength={60} /> : null}
      {rest.slice(0, 20).map((item) => <Row key={item.id} icon="add-circle-outline" title={item.title} lines={[[item.size, money(item.priceMinor, currency), `${item.stock} in stock`].filter(Boolean).join(" · ")]} onPress={() => setPart(item.id, 1)} />)}
      {rest.length > 20 ? <Hint>{`${rest.length - 20} more. Search to find them.`}</Hint> : null}
      <LinkButton title="Add a new foodstuff" onPress={() => router.push("/(vendor)/foodstuff-add" as never)} />

      <Heading>How you sell it</Heading>
      <Card>
        <TextField label="Kit name" value={name} onChange={(value) => { change(); setName(value); }} maxLength={80} />
        <Stepper label="Serves" value={serves} min={1} max={100} onChange={setPeople} />
        <TextField label={`Price (${moneySign(currency)})`} value={price} onChange={(value) => { change(); setPrice(value); }} keyboardType="decimal-pad" maxLength={10} hint={apart > 0 ? `Bought one by one, these cost ${money(apart, currency)}.` : undefined} />
        <TextField label="About this kit (optional)" value={note} onChange={(value) => { change(); setNote(value); }} multiline maxLength={1000} placeholder="How to cook it, or what to add at home" />
      </Card>
      <Hint>A kit counts as one listing. It is delivered and refunded like your other foodstuffs, and stock comes off each item when it sells.</Hint>

      {kit && asking ? <AskFirst question="Delete this kit?" body="Your foodstuffs stay as they are." yes="Delete kit" no="Keep it" busy={busy} onYes={remove} onNo={() => setAsking(false)} /> : null}
      {kit && !asking ? (
        <>
          {kit.live ? <KitchenButton line title="Take off sale" disabled={busy} onPress={() => void run(() => kitService.setOnSale(kit.id, false), null, "We couldn't take it off sale. Try again.")} /> : null}
          <LinkButton title="Delete this kit" onPress={() => { change(); setAsking(true); }} />
        </>
      ) : null}
    </SetupScreen>
  );
}
