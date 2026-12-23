import React, { useCallback, useState } from "react";
import { StyleSheet, Text } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";

import { Card } from "../../components/home-cook/KitchenInputs";
import { AskFirst, Row, Stepper } from "../../components/home-cook/KitchenRows";
import { Heading, Hint, LinkButton, Notice, SetupScreen, TextField } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { money, shortDay } from "../../services/kitchenService";
import { reasonOf } from "../../services/kitchenToolsService";
import { supplierService, type SupplierDetail, type SupplierItem } from "../../services/supplierService";
import { useCartStore } from "../../stores/cartStore";
import { classifyFailure } from "../../utils/disputeHelpers";

/** One saved supplier: ask for trade prices, choose what to buy, find past orders. */
export default function KitchenSupplierScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [data, setData] = useState<SupplierDetail | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [search, setSearch] = useState("");
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ added: number; problems: string[] } | null>(null);
  const [saves, setSaves] = useState(0);

  const load = useCallback(async () => {
    try { setData(await supplierService.one(id)); setFailure(null); } catch (err) { setFailure((old: unknown) => old ?? err); }
  }, [id]);
  useFocusEffect(useCallback(() => void load(), [load]));

  const back = () => (router.canGoBack() ? router.back() : router.replace("/(kitchen)/kitchen-suppliers" as never));
  if (!data) return <SetupScreen title="Supplier" onBack={back}>{failure ? <FailureState failure={classifyFailure(failure)} onRetry={() => { setFailure(null); void load(); }} /> : <LoadingState label="Loading..." />}</SetupScreen>;

  const chosen = data.items.filter((item) => (counts[item.productId] ?? 0) > 0);
  const priceOf = (item: SupplierItem, quantity: number) => (item.tradeMinor !== null && quantity >= (item.minQuantity ?? 1) ? item.tradeMinor : item.shopMinor);
  const total = chosen.reduce((sum, item) => sum + priceOf(item, counts[item.productId]) * counts[item.productId], 0);
  const usual = data.items.filter((item) => item.lastQuantity && item.stock > 0);
  const shown = data.items.filter((item) => item.title.toLowerCase().includes(search.trim().toLowerCase()));
  const run = async (work: () => Promise<void>, fallback: string) => {
    setBusy(true);
    setError(null);
    try { await work(); } catch (err) { setError(reasonOf(err, fallback)); } finally { setBusy(false); }
  };
  const add = () => void run(async () => {
    const answer = await supplierService.addToBasket(id, chosen.map((item) => ({ productId: item.productId, quantity: counts[item.productId] })));
    setResult({ added: answer.added.length, problems: answer.problems });
    setCounts({});
    setSaves((count) => count + 1);
    void useCartStore.getState().syncWithServer();
    void load();
  }, "We couldn't add these to your basket. Try again.");
  const ask = () => void run(async () => setData(await supplierService.ask(id)), "We couldn't send your request. Try again.");
  const remove = () => void run(async () => { await supplierService.remove(id); back(); }, "We couldn't remove this supplier. Try again.");

  return (
    <SetupScreen key={saves} title={data.name} subtitle={data.city ?? "Your supplier"} onBack={back} action={chosen.length > 0 ? `Add to basket · ${money(total, chosen[0].currency)}` : undefined} onAction={add} busy={busy} error={error}>
      {result && result.added > 0 ? <Notice tone="good" title={result.added === 1 ? "Added to your basket" : `${result.added} items added to your basket`} action="Open basket" onAction={() => router.push("/(buyer)/cart" as never)} /> : null}
      {result?.problems.map((problem) => <Notice key={problem} tone="wait" title={problem} />)}
      {!data.open ? <Notice tone="wait" title="This store is closed right now">You can order again when it opens.</Notice> : null}

      {data.status === "ACTIVE" ? <Notice tone="good" title="Trade prices are on">Only you and other cooks they approved see these.</Notice> : null}
      {data.status === "REQUESTED" ? <Notice tone="wait" title="You asked for trade prices">{`We'll tell you when ${data.name} answers.`}</Notice> : null}
      {data.message ? <Notice tone="info" title={data.message} action={data.canAsk ? "Ask again" : undefined} onAction={ask}>{data.askAgainOn ? `You can ask again from ${shortDay(data.askAgainOn)}.` : undefined}</Notice> : null}
      {data.open && !data.message && data.canAsk ? <Notice tone="info" title="Do you buy in bulk?" action="Ask for trade prices" onAction={ask}>{`${data.name} decides. They'll see your kitchen's name and town.`}</Notice> : null}

      {data.items.length > 0 ? <Heading>What do you need?</Heading> : data.open ? <Hint>They have no foodstuffs for sale right now.</Hint> : null}
      {usual.length > 0 && chosen.length === 0 ? <LinkButton title="Same as last time" onPress={() => setCounts(Object.fromEntries(usual.map((item) => [item.productId, Math.min(item.lastQuantity!, item.stock)])))} /> : null}
      {data.items.length > 8 ? <TextField label="Find an item" value={search} onChange={setSearch} placeholder="Rice" /> : null}
      {shown.map((item) => {
        const count = counts[item.productId] ?? 0;
        const min = item.minQuantity ?? 1;
        return (
          <Card key={item.productId}>
            <Stepper label={item.title} value={count} max={item.stock} onChange={(value) => { setResult(null); setCounts((all) => ({ ...all, [item.productId]: value })); }} />
            {item.tradeMinor !== null ? <Text style={styles.trade}>{`Trade price ${money(item.tradeMinor, item.currency)}${min > 1 ? ` each when you buy ${min} or more` : ""}`}</Text> : null}
            <Text style={styles.text}>{`${item.tradeMinor !== null ? "Usual price" : "Price"} ${money(item.shopMinor, item.currency)}${item.stock === 0 ? " · Sold out" : item.stock < 10 ? ` · ${item.stock} left` : ""}`}</Text>
            {item.tradeMinor !== null && count > 0 && count < min ? <Text style={styles.warn}>{`Add ${min - count} more for the trade price`}</Text> : null}
          </Card>
        );
      })}

      {data.orders.length > 0 ? <Heading>Your orders</Heading> : null}
      {data.orders.map((order) => <Row key={order.id} title={order.number} right={money(order.totalMinor, order.currency)} lines={[shortDay(order.on.slice(0, 10)), order.receipt ? "Business receipt" : null]} onPress={() => router.push((order.receipt ? `/(kitchen)/kitchen-receipt?id=${encodeURIComponent(order.id)}` : `/(buyer)/track-order?id=${encodeURIComponent(order.id)}`) as never)} />)}

      {asking ? <AskFirst question={`Remove ${data.name}?`} body="Trade prices stop for new orders. Orders you already placed don't change." yes="Remove supplier" busy={busy} onYes={remove} onNo={() => setAsking(false)} /> : <LinkButton title="Remove this supplier" onPress={() => setAsking(true)} />}
    </SetupScreen>
  );
}

const styles = StyleSheet.create({
  trade: { color: "#076B51", fontFamily: "Manrope-Bold", fontSize: 14 },
  text: { color: "#4B5157", fontFamily: "Outfit-Regular", fontSize: 14 },
  warn: { color: "#6B5200", fontFamily: "Outfit-Medium", fontSize: 14 },
});
