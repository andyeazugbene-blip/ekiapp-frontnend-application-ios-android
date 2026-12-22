import React, { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";

import { Card } from "../../components/home-cook/KitchenInputs";
import { Hint, Notice, SetupScreen, TextField } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { fromCents, money, moneySign, toCents, toCount } from "../../services/kitchenService";
import { reasonOf } from "../../services/kitchenToolsService";
import { supplierService, type TradePriceRow } from "../../services/supplierService";
import { classifyFailure } from "../../utils/disputeHelpers";
import { goBackOrReplace } from "../../utils/navigation";

const TITLE = "Set trade prices";
interface Typed { price: string; min: string }
const typedOf = (rows: TradePriceRow[]): Record<string, Typed> => Object.fromEntries(rows.map((row) => [row.productId, { price: row.tradeMinor === null ? "" : fromCents(row.tradeMinor), min: row.minQuantity > 1 ? String(row.minQuantity) : "" }]));

/** Handbook CX04: one list of trade prices for every cook the seller approves. */
export default function TradePricesScreen() {
  const router = useRouter();
  const [rows, setRows] = useState<TradePriceRow[] | null>(null);
  const [typed, setTyped] = useState<Record<string, Typed>>({});
  const [search, setSearch] = useState("");
  const [failure, setFailure] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saves, setSaves] = useState(0);
  const fill = (items: TradePriceRow[]) => { setRows(items); setTyped(typedOf(items)); };
  const load = useCallback(() => { setFailure(null); setSaved(false); setError(null); supplierService.prices().then((data) => fill(data.items)).catch(setFailure); }, []);
  useFocusEffect(load);

  const back = () => goBackOrReplace(router, "/(vendor)/cook-customers" as never);
  if (failure) return <SetupScreen title={TITLE} onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={load} /></SetupScreen>;
  if (!rows) return <SetupScreen title={TITLE} onBack={back}><LoadingState label="Loading..." /></SetupScreen>;
  if (rows.length === 0) return <SetupScreen title={TITLE} onBack={back}><Notice tone="info" title="No foodstuffs for sale yet" action="Open your foodstuffs" onAction={() => router.push("/(vendor)/foodstuff" as never)}>Publish a listing first, then give it a trade price.</Notice></SetupScreen>;

  const set = (id: string, change: Partial<Typed>) => { setSaved(false); setError(null); setTyped((all) => ({ ...all, [id]: { ...all[id], ...change } })); };
  const before = typedOf(rows);
  const save = async () => {
    const items: { productId: string; tradeMinor: number | null; minQuantity: number }[] = [];
    for (const row of rows) {
      const { price, min } = typed[row.productId];
      if (price === before[row.productId].price && min === before[row.productId].min) continue;
      const tradeMinor = price.trim() ? toCents(price) : null;
      if (price.trim() && !tradeMinor) return setError(`Check the trade price of ${row.title}, such as 12.50.`);
      if (tradeMinor !== null && tradeMinor >= row.shopMinor) return setError(`The trade price of ${row.title} must be lower than ${money(row.shopMinor, row.currency)}.`);
      const minQuantity = min.trim() ? toCount(min) : 1;
      if (!minQuantity) return setError(`Check the smallest order of ${row.title}, such as 5.`);
      if (min.trim() && tradeMinor === null && minQuantity > 1) return setError(`Add a trade price for ${row.title}, or empty both boxes.`);
      items.push({ productId: row.productId, tradeMinor, minQuantity });
    }
    if (items.length === 0) return setError("Nothing has changed yet.");
    setBusy(true);
    try { fill((await supplierService.savePrices(items)).items); setSaved(true); setSaves((count) => count + 1); } catch (err) { setError(reasonOf(err, "We couldn't save your prices. Try again.")); } finally { setBusy(false); }
  };
  const shown = rows.filter((row) => row.title.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <SetupScreen key={saves} title={TITLE} subtitle="Only cooks you approve see these." onBack={back} action="Save trade prices" onAction={() => void save()} busy={busy} error={error}>
      {saved ? <Notice tone="good" title="Trade prices saved">New orders use them. Orders already placed don't change.</Notice> : <Hint>Leave a price empty to sell that item at its usual price.</Hint>}
      {rows.length > 8 ? <TextField label="Find an item" value={search} onChange={setSearch} placeholder="Rice" /> : null}
      {shown.map((row) => (
        <Card key={row.productId}>
          <Text style={styles.name}>{row.title}</Text>
          <Text style={styles.text}>{`Usual price ${money(row.shopMinor, row.currency)}`}</Text>
          <View style={styles.two}>
            <View style={styles.flex}><TextField label={`Trade price (${moneySign(row.currency)})`} value={typed[row.productId]?.price ?? ""} onChange={(price) => set(row.productId, { price })} keyboardType="decimal-pad" placeholder="None" maxLength={10} /></View>
            <View style={styles.flex}><TextField label="Smallest order" value={typed[row.productId]?.min ?? ""} onChange={(min) => set(row.productId, { min })} keyboardType="number-pad" placeholder="1" maxLength={5} /></View>
          </View>
        </Card>
      ))}
    </SetupScreen>
  );
}

const styles = StyleSheet.create({
  name: { color: "#282828", fontFamily: "Manrope-Bold", fontSize: 16 },
  text: { color: "#4B5157", fontFamily: "Outfit-Regular", fontSize: 14 },
  two: { flexDirection: "row", gap: 12 },
  flex: { flex: 1 },
});
