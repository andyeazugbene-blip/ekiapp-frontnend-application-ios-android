import React, { useCallback, useEffect, useRef, useState } from "react";
import { Share, StyleSheet, Text, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";

import { Card } from "../../components/home-cook/KitchenInputs";
import { AskFirst, KitchenButton, Row } from "../../components/home-cook/KitchenRows";
import { Chips, FieldTitle, Heading, Hint, LinkButton, Notice, SetupScreen, TextField } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { ApiRequestError } from "../../services/api";
import { fromCents, money, moneySign, shortDay, toCents } from "../../services/kitchenService";
import { kitchenSupplyService, readAmount, type ShoppingLine, type ShoppingList, type SupplierGroup } from "../../services/kitchenSupplyService";
import { reasonOf } from "../../services/kitchenToolsService";
import { useCartStore } from "../../stores/cartStore";
import { classifyFailure } from "../../utils/disputeHelpers";

type Tab = "CHECK" | "BUY" | "GOT" | "COST";
const TABS: { value: Tab; label: string }[] = [{ value: "CHECK", label: "1. Check" }, { value: "BUY", label: "2. Buy" }, { value: "GOT", label: "3. Got" }, { value: "COST", label: "4. Costs" }];
const COSTS = [{ key: "labourMinor", label: "Your time" }, { key: "transportMinor", label: "Transport" }, { key: "feesMinor", label: "Fees" }, { key: "otherMinor", label: "Gas, electricity and anything else" }] as const;
type CostKey = (typeof COSTS)[number]["key"];
type Texts = Record<string, string>;
const texts = (lines: ShoppingLine[], pick: (line: ShoppingLine) => number | null): Texts => Object.fromEntries(lines.flatMap((line) => { const value = pick(line); return value === null ? [] : [[line.key, String(value)]]; }));

/** I03, I06 and I07 in one place: check the shelf, shop, note what came, see what the day cost. */
export default function KitchenShoppingListScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [list, setList] = useState<ShoppingList | null>(null);
  const [tab, setTab] = useState<Tab>("CHECK");
  const [have, setHave] = useState<Texts>({});
  const [got, setGot] = useState<Texts>({});
  const [paid, setPaid] = useState<Texts>({});
  const [left, setLeft] = useState<Texts>({});
  const [costs, setCosts] = useState<Record<CostKey, string>>({ labourMinor: "", transportMinor: "", feesMinor: "", otherMinor: "" });
  const [extra, setExtra] = useState<Texts | null>(null);
  const [leftOpen, setLeftOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // A new number starts the screen from the top, where the result of a save is shown.
  const [saves, setSaves] = useState(0);
  const [basket, setBasket] = useState<{ name: string; added: number; problems: string[] } | null>(null);
  const typed = useRef(false);

  const fill = useCallback((next: ShoppingList) => {
    typed.current = false;
    setList(next);
    setHave(texts(next.lines, (line) => line.have));
    setGot(texts(next.lines, (line) => line.got));
    setPaid(Object.fromEntries(next.lines.flatMap((line) => (line.paidMinor === null ? [] : [[line.key, fromCents(line.paidMinor)]]))));
    setCosts(Object.fromEntries(COSTS.map(({ key }) => [key, next.costs[key] === null ? "" : fromCents(next.costs[key]!)])) as Record<CostKey, string>);
    setExtra(null);
    setSaves((count) => count + 1);
  }, []);
  const load = useCallback(async (first: boolean) => {
    try {
      const next = await kitchenSupplyService.list(id);
      // Coming back from another screen must not wipe amounts still being typed.
      if (!first && typed.current) return;
      fill(next);
      if (first) setTab({ CHECK: "CHECK", BUY: "BUY", COSTS: "COST", DONE: "COST" }[next.step] as Tab);
    } catch (err) {
      if (first) setFailure(err);
    }
  }, [id, fill]);
  const opened = useRef(false);
  useFocusEffect(useCallback(() => { void load(!opened.current); opened.current = true; }, [load]));
  useEffect(() => setError(null), [tab, have, got, paid, costs, left, extra]);

  const back = () => (router.canGoBack() ? router.back() : router.replace("/(kitchen)/kitchen-shopping" as never));
  if (failure) return <SetupScreen title="Shopping list" onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={() => { setFailure(null); void load(true); }} /></SetupScreen>;
  if (!list) return <SetupScreen title="Shopping list" onBack={back}><LoadingState label="Loading..." /></SetupScreen>;

  const symbol = moneySign(list.currency);
  const cash = (minor: number) => money(minor, list.currency);
  const type = (set: React.Dispatch<React.SetStateAction<Texts>>, key: string) => (value: string) => { typed.current = true; setNote(null); set((all) => ({ ...all, [key]: value })); };
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try { await work(); } catch (err) {
      setError(reasonOf(err, "We couldn't save that. Try again."));
      if (err instanceof ApiRequestError && err.code === "LIST_CHANGED") { typed.current = false; await load(false); }
    } finally { setBusy(false); }
  };
  /** Reads every amount on the screen, or says which one is wrong. */
  const amounts = (from: Texts, lines: ShoppingLine[]): Map<string, number> | null => {
    const out = new Map<string, number>();
    for (const line of lines) {
      const value = readAmount(from[line.key] ?? "");
      if (value === null) { setError(`Check the amount of ${line.name}. Use a number such as 1.5.`); return null; }
      if (value !== undefined) out.set(line.key, value);
    }
    return out;
  };

  const needed = list.lines.filter((line) => line.need > 0);
  const buying = list.lines.filter((line) => line.buy > 0);
  const enough = needed.filter((line) => line.buy === 0);
  const received = list.lines.filter((line) => line.buy > 0 || line.got || line.paidMinor);

  const saveHave = () => {
    const values = amounts(have, needed);
    if (values) void run(async () => { fill(await kitchenSupplyService.saveHave(id, list.version, needed.map((line) => ({ key: line.key, have: values.get(line.key) })))); setTab("BUY"); });
  };
  const saveGot = () => {
    const values = amounts(got, received);
    if (!values) return;
    const rows = received.map((line) => ({ key: line.key, got: values.get(line.key), paidMinor: (paid[line.key] ?? "").trim() ? toCents(paid[line.key]) : null }));
    const wrong = received.find((line, index) => (paid[line.key] ?? "").trim() && rows[index].paidMinor === null);
    if (wrong) return setError(`Check what you paid for ${wrong.name}, such as 12.50.`);
    if (rows.every((row) => !row.got && row.paidMinor === null) && received.length > 0) return setError("Say what you bought, or tap “I got everything”.");
    void run(async () => { const next = await kitchenSupplyService.saveReceived(id, list.version, rows); fill(next); setNote(next.lines.some((line) => line.stillMissing) ? null : "Saved. You have everything you need."); if (!next.lines.some((line) => line.stillMissing)) setTab("COST"); });
  };
  const saveCosts = () => {
    const wrong = COSTS.find(({ key }) => costs[key].trim() && toCents(costs[key]) === null);
    if (wrong) return setError(`Check ${wrong.label.toLowerCase()}, such as 12.50.`);
    const rest = amounts(left, needed);
    if (!rest) return;
    const value = (key: CostKey) => (costs[key].trim() ? toCents(costs[key]) : null);
    void run(async () => {
      fill(await kitchenSupplyService.saveCosts(id, list.version, { labourMinor: value("labourMinor"), transportMinor: value("transportMinor"), feesMinor: value("feesMinor"), otherMinor: value("otherMinor"), left: [...rest].map(([key, amount]) => ({ key, left: amount })) }));
      setLeft({}); setLeftOpen(false); setNote("Costs saved.");
    });
  };
  const addToBasket = (group: SupplierGroup) => void run(async () => {
    const answer = await kitchenSupplyService.addToBasket(id, group.supplierId);
    void useCartStore.getState().syncWithServer();
    setBasket({ name: group.name, added: answer.added.length, problems: answer.problems });
    setSaves((count) => count + 1);
  });
  const update = (portions?: Record<string, number>) => void run(async () => { fill(await kitchenSupplyService.refreshList(id, list.version, portions)); setNote("Amounts updated."); });
  const saveExtra = () => {
    const rows = Object.entries(extra ?? {});
    if (rows.some(([, text]) => text.trim() && !/^\d{1,5}$/.test(text.trim()))) return setError("Use whole portions, such as 10.");
    update(Object.fromEntries(rows.map(([key, text]) => [key, Number(text) || 0])));
  };
  const share = () => {
    const message = [`Shopping for ${list.dates.map((date) => shortDay(date)).join(", ")}`, ...buying.map((line) => `• ${line.name}: ${line.buyText}${line.packs ? ` (${line.packs} × ${line.packText})` : ""}`)].join("\n");
    const copy = () => Clipboard.setStringAsync(message).then(() => setNote("List copied."), () => setError("We couldn't share your list. Try again."));
    Share.share({ message }).catch(() => void copy());
  };
  const everything = () => {
    typed.current = true;
    setGot((all) => ({ ...all, ...Object.fromEntries(buying.map((line) => [line.key, String(line.bring)])) }));
    // What was paid on Eki is known; everything else is the cook's to type.
    setPaid((all) => ({ ...Object.fromEntries(buying.flatMap((line) => (line.orderedMinor !== null ? [[line.key, fromCents(line.orderedMinor)]] : []))), ...Object.fromEntries(Object.entries(all).filter(([, text]) => text.trim())) }));
  };

  const ready = { CHECK: true, BUY: list.step !== "CHECK", GOT: list.step !== "CHECK", COST: list.step === "COSTS" || list.step === "DONE" };
  const show = (next: Tab) => { if (ready[next]) { setNote(null); setTab(next); } else setError(next === "COST" && list.step !== "CHECK" ? "Say what you got first." : "Check what you have first."); };
  const action = { CHECK: { text: "Save and see what to buy", run: saveHave }, BUY: { text: "I've done my shopping", run: () => setTab("GOT") }, GOT: { text: "Save what you got", run: saveGot }, COST: { text: "Save costs", run: saveCosts } }[tab];
  const withoutRecipe = list.meals.filter((meal) => !meal.hasRecipe);
  const changed = list.meals.filter((meal) => meal.recipeChanged);

  return (
    <SetupScreen key={`${tab}-${saves}`} title="Shopping list" subtitle={`For ${list.dates.map((date) => shortDay(date)).join(", ")}`} onBack={back} action={action.text} onAction={action.run} busy={busy} error={error}>
      <Chips label="Steps" options={TABS} selected={[tab]} onToggle={(value) => show(value as Tab)} />
      {note ? <Notice tone="good" title={note} /> : null}
      {list.outOfDate && list.step !== "DONE" ? <Notice tone="wait" title="Your orders changed since you made this list" action="Update the amounts" onAction={() => update()}>What you already typed stays.</Notice> : null}
      {withoutRecipe.map((meal) => <Notice key={meal.mealId} tone="bad" title={`${meal.title} isn't on this list`} action="Add its recipe" onAction={() => router.push(`/(kitchen)/kitchen-recipe?id=${encodeURIComponent(meal.mealId)}` as never)}>{`${meal.ordered + meal.extra} portions ordered. Save the recipe, then update the amounts.`}</Notice>)}
      {list.other.map((row, index) => <Notice key={index} tone="wait" title={`Not on this list: ${row.title}`}>{`${row.portions} portions. Party orders have their own menu, so add extra portions of your meals or buy for them yourself.`}</Notice>)}

      {tab === "CHECK" ? (
        <>
          <Heading>Check what you already have</Heading>
          <Hint>{`For ${list.portions} portions. Leave a box empty if you have none.`}</Hint>
          {needed.map((line) => (
            <Card key={line.key}>
              <View style={styles.top}><Text style={styles.name}>{line.name}</Text><Text style={styles.amount}>{line.needText}</Text></View>
              <Text style={styles.text}>{line.meals.join(", ")}</Text>
              <TextField label={`You have (${line.unit})`} value={have[line.key] ?? ""} onChange={type(setHave, line.key)} keyboardType="decimal-pad" placeholder="0" maxLength={10} />
              {line.recorded && readAmount(have[line.key] ?? "") !== line.recorded.amount ? <LinkButton title={`Use ${line.recorded.text}, noted ${shortDay(line.recorded.on)}`} onPress={() => type(setHave, line.key)(String(line.recorded!.amount))} /> : null}
            </Card>
          ))}
          {list.unpaid > 0 ? <Hint>{`${list.unpaid} ${list.unpaid === 1 ? "order isn't" : "orders aren't"} paid yet, so ${list.unpaid === 1 ? "it isn't" : "they aren't"} counted.`}</Hint> : null}
          {changed.length > 0 ? <Hint>{`You changed the recipe for ${changed.map((meal) => meal.title).join(", ")}. This list keeps the one it started with.`}</Hint> : null}
          {extra ? (
            <Card>
              <FieldTitle>Portions to make on top of your orders</FieldTitle>
              {list.meals.filter((meal) => meal.hasRecipe).map((meal) => <TextField key={meal.mealId} label={`${meal.title} (${meal.ordered} ordered)`} value={extra[meal.mealId] ?? ""} onChange={type(setExtra as React.Dispatch<React.SetStateAction<Texts>>, meal.mealId)} keyboardType="number-pad" placeholder="0" maxLength={5} />)}
              {list.meals.some((meal) => meal.hasChoices) ? <Hint>Extra portions don't include ingredients for one choice only, such as goat or fish.</Hint> : null}
              <KitchenButton line title="Update the amounts" busy={busy} onPress={saveExtra} />
            </Card>
          ) : <LinkButton title="Change extra portions" onPress={() => setExtra(Object.fromEntries(list.meals.map((meal) => [meal.mealId, meal.extra ? String(meal.extra) : ""])))} />}
          {asking ? <AskFirst question="Delete this list?" body="What you noted about your shelf stays." yes="Delete list" busy={busy} onYes={() => void run(async () => { await kitchenSupplyService.removeList(id); back(); })} onNo={() => setAsking(false)} /> : <LinkButton title="Delete this list" onPress={() => setAsking(true)} />}
        </>
      ) : null}

      {tab === "BUY" ? (
        <>
          {buying.length === 0 ? <Notice tone="good" title="You have everything">Nothing to buy for this day.</Notice> : <><Heading>Buy your ingredients</Heading><Hint>{`Buy by ${shortDay(list.neededBy)}`}</Hint></>}
          {basket && basket.added > 0 ? <Notice tone="good" title={`${basket.added} ${basket.added === 1 ? "item" : "items"} from ${basket.name} in your basket`} action="Open basket" onAction={() => router.push("/(buyer)/cart" as never)}>Nothing is ordered until you pay.</Notice> : null}
          {basket?.problems.map((problem) => <Notice key={problem} tone="wait" title={problem} />)}
          {list.step !== "DONE" ? list.suppliers.map((group) => <SupplierCard key={group.supplierId} group={group} day={list.dates.map((date) => shortDay(date)).join(", ")} currency={list.currency} busy={busy} onAdd={() => addToBasket(group)} onOpen={() => router.push(`/(kitchen)/kitchen-supplier?id=${encodeURIComponent(group.supplierId)}` as never)} />) : null}
          {buying.map((line) => (
            <Row key={line.key} title={line.name} right={line.buyText ?? ""} pill={line.orderedPacks ? { text: line.packs !== null && line.orderedPacks < line.packs ? `${line.orderedPacks} of ${line.packs} ordered` : "Ordered", tone: "good" } : line.ownListing ? { text: "You sell this yourself", tone: "plain" } : undefined} lines={[
              line.supplier ? `From ${line.supplier}` : null,
              line.packs ? `${line.packs} × ${line.packText}` : null,
              line.unitsDiffer ? `The pack is ${line.packText}, so check how many you need` : null,
              line.costMinor !== null ? `About ${cash(line.costMinor)}` : "No price yet",
            ]} />
          ))}
          {buying.length > 0 ? (
            <Card>
              <Line label="Estimated total" value={cash(list.estimate.minor)} strong />
              {list.estimate.noPrice.length > 0 ? <Text style={styles.warn}>{`Not counted, no price yet: ${list.estimate.noPrice.join(", ")}`}</Text> : null}
              <KitchenButton line title="Share list" onPress={share} />
            </Card>
          ) : null}
          {enough.length > 0 ? <Hint>{`You already have enough: ${enough.map((line) => line.name).join(", ")}.`}</Hint> : null}
        </>
      ) : null}

      {tab === "GOT" ? (
        <>
          <Heading>Ingredients received</Heading>
          {received.length === 0 ? <Hint>There was nothing to buy. Save to add your costs.</Hint> : <KitchenButton line title="I got everything" onPress={everything} />}
          {received.map((line) => (
            <Card key={line.key}>
              <View style={styles.top}><Text style={styles.name}>{line.name}</Text><Text style={styles.amount}>{line.buyText ? `Needed ${line.buyText}` : "Not needed now"}</Text></View>
              <View style={styles.two}>
                <View style={styles.flex}><TextField label={`You got (${line.unit})`} value={got[line.key] ?? ""} onChange={type(setGot, line.key)} keyboardType="decimal-pad" placeholder="0" maxLength={10} /></View>
                <View style={styles.flex}><TextField label={`You paid (${symbol})`} value={paid[line.key] ?? ""} onChange={type(setPaid, line.key)} keyboardType="decimal-pad" placeholder="0.00" maxLength={10} /></View>
              </View>
              {line.costMinor ? <Text style={styles.text}>{`We expected about ${cash(line.costMinor)}${line.packs ? ` for ${line.packs} × ${line.packText}` : ""}`}</Text> : null}
              {line.stillMissing ? <Text style={styles.warn}>{`Still missing ${line.stillMissing}`}</Text> : null}
            </Card>
          ))}
          <Hint>Type the full price you paid, even if there's some left over.</Hint>
        </>
      ) : null}

      {tab === "COST" ? (
        <>
          <Heading>What did this cooking day cost?</Heading>
          <Card>
            <Line label="Ingredients you bought" value={cash(list.costs.ingredientsMinor)} />
            <Line label="Packaging you bought" value={cash(list.costs.packagingMinor)} />
            {list.costs.notPriced.length > 0 ? <Text style={styles.warn}>{`Not counted, no price typed: ${list.costs.notPriced.join(", ")}`}</Text> : null}
            <Hint>Food you already had isn't counted.</Hint>
            {list.supplierDeliveryMinor > 0 ? <Hint>{`You paid ${cash(list.supplierDeliveryMinor)} for delivery of your orders on Eki. Add it to Transport.`}</Hint> : null}
            {COSTS.map(({ key, label }) => <TextField key={key} label={`${label} (${symbol})`} value={costs[key]} onChange={(value) => { typed.current = true; setNote(null); setCosts((all) => ({ ...all, [key]: value })); }} keyboardType="decimal-pad" placeholder="0.00" maxLength={10} />)}
          </Card>
          {leftOpen ? (
            <Card>
              <FieldTitle>What's left on your shelf?</FieldTitle>
              <Hint>We show it next time you make a list. Leave a box empty to skip it.</Hint>
              {needed.map((line) => <TextField key={line.key} label={`${line.name} (${line.unit})`} value={left[line.key] ?? ""} onChange={type(setLeft, line.key)} keyboardType="decimal-pad" placeholder="0" maxLength={10} />)}
            </Card>
          ) : <LinkButton title="Note what's left on your shelf" onPress={() => setLeftOpen(true)} />}
          <Card>
            <Text style={styles.name}>How the day went</Text>
            <Line label="Orders on Eki, after refunds" value={cash(list.takings.onEkiMinor)} />
            {list.takings.outsideMinor > 0 ? <Line label="Orders you took yourself" value={cash(list.takings.outsideMinor)} /> : null}
            {list.takings.orderFeesMinor > 0 ? <Line label="Eki order fees" value={`-${cash(list.takings.orderFeesMinor)}`} /> : null}
            <Line label="Costs so far" value={`-${cash(list.costs.totalMinor)}`} />
            <Line label={list.result.leftMinor < 0 ? "Short by" : "Left for you"} value={cash(Math.abs(list.result.leftMinor))} strong bad={list.result.leftMinor < 0} />
            {list.result.perPortionMinor !== null ? <Line label={`Cost of each of ${list.portions} portions`} value={cash(list.result.perPortionMinor)} /> : null}
            <Hint>An estimate from what you typed. Tax and any withdrawal fee aren't included.</Hint>
          </Card>
        </>
      ) : null}
    </SetupScreen>
  );
}

/** Handbook CX08. Shows exactly what goes in the basket and at what price; the cook taps, then pays as usual. */
function SupplierCard({ group, day, currency, busy, onAdd, onOpen }: { group: SupplierGroup; day: string; currency: string; busy: boolean; onAdd: () => void; onOpen: () => void }) {
  const count = group.items.length;
  const trade = group.items.filter((item) => item.atTrade).length;
  const items = `${count} ${count === 1 ? "item" : "items"}`;
  const total = group.items.every((item) => item.unitMinor !== null) ? group.items.reduce((sum, item) => sum + item.unitMinor! * item.quantity, 0) : null;
  if (count === 0 && group.choose.length === 0) return <Notice tone="good" title={`Ordered from ${group.name}`} action="Open this supplier" onAction={onOpen} />;
  return (
    <Card>
      <Text style={styles.name}>{`Reorder for ${day} from ${group.name}`}</Text>
      {count > 0 ? <Text style={styles.text}>{trade === count ? `${items} at your trade prices` : trade > 0 ? `${items}, ${trade} at your trade prices` : items}</Text> : null}
      {group.items.map((item) => <Line key={item.productId} label={`${item.quantity} × ${item.title}${item.enough ? "" : " (not enough in stock)"}`} value={item.unitMinor === null ? "" : money(item.unitMinor * item.quantity, currency)} />)}
      {count > 1 && total !== null ? <Line label="Before delivery" value={money(total, currency)} strong /> : null}
      {group.choose.length > 0 ? <Text style={styles.warn}>{`Choose how many yourself: ${group.choose.join(", ")}`}</Text> : null}
      {count > 0 ? <KitchenButton title="Add to basket" busy={busy} onPress={onAdd} /> : null}
      <LinkButton title={`See everything from ${group.name}`} onPress={onOpen} />
    </Card>
  );
}

function Line({ label, value, strong, bad }: { label: string; value: string; strong?: boolean; bad?: boolean }) {
  return <View style={styles.top}><Text style={[styles.label, strong && styles.strong]}>{label}</Text><Text style={[styles.value, strong && styles.strong, bad && styles.bad]}>{value}</Text></View>;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  two: { flexDirection: "row", gap: 12 },
  top: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: 12 },
  name: { flex: 1, color: "#282828", fontFamily: "Manrope-Bold", fontSize: 16 },
  amount: { color: "#076B51", fontFamily: "Manrope-Bold", fontSize: 15 },
  text: { color: "#4B5157", fontFamily: "Outfit-Regular", fontSize: 13, lineHeight: 19 },
  warn: { color: "#6B5200", fontFamily: "Outfit-Medium", fontSize: 14, lineHeight: 20 },
  label: { flex: 1, color: "#4B5157", fontFamily: "Outfit-Medium", fontSize: 14 },
  value: { color: "#282828", fontFamily: "Manrope-SemiBold", fontSize: 14 },
  strong: { color: "#076B51", fontFamily: "Manrope-Bold", fontSize: 16 },
  bad: { color: "#9B2C2C" },
});
