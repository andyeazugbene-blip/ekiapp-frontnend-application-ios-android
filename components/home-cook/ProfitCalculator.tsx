import React, { useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { estimateProfit, readMoney } from "../../utils/profitCalculator";
import { money } from "../../services/kitchenService";
import { Card } from "./KitchenInputs";
import { Hint, LinkButton, TextField } from "./SetupUI";

const COSTS = [
  { key: "ingredients", label: "Ingredients" },
  { key: "packaging", label: "Packaging" },
  { key: "labour", label: "Your time (labour)" },
  { key: "transport", label: "Transport" },
  { key: "fees", label: "Fees" },
  { key: "overhead", label: "Gas, electricity and other overhead" },
] as const;
type CostKey = (typeof COSTS)[number]["key"];

/** Free planning tool: an estimate for one cooking day, never a promise. */
export function ProfitCalculator({ currency, portions: startPortions, price: startPrice, onUseMinimum }: { currency: string; portions: number | null; price: number | null; onUseMinimum?: (portions: number) => void }) {
  const [open, setOpen] = useState(false);
  const [costs, setCosts] = useState<Record<CostKey, string>>({ ingredients: "", packaging: "", labour: "", transport: "", fees: "", overhead: "" });
  const [perPortion, setPerPortion] = useState("");
  const [portions, setPortions] = useState(startPortions ? String(startPortions) : "");
  const [price, setPrice] = useState(startPrice ? (startPrice / 100).toFixed(2) : "");

  const read = useMemo(() => {
    const fixed = COSTS.map((cost) => readMoney(costs[cost.key]));
    const variable = readMoney(perPortion);
    const each = readMoney(price);
    const count = /^\d{1,6}$/.test(portions.trim()) ? Number(portions.trim()) : null;
    if (fixed.some((value) => value === null) || variable === null || each === null || count === null) return null;
    return estimateProfit({ fixedCosts: fixed.reduce<number>((sum, value) => sum + (value ?? 0), 0), perPortionCost: variable, portions: count, pricePerPortion: each });
  }, [costs, perPortion, portions, price]);

  if (!open) return <LinkButton title="How much could this cooking day make?" onPress={() => setOpen(true)} />;

  return (
    <Card>
      <Text style={styles.title}>How much could this cooking day make?</Text>
      <Hint>Costs for the whole batch. Leave any you don't know empty.</Hint>
      {COSTS.map((cost) => (
        <TextField key={cost.key} label={cost.label} value={costs[cost.key]} onChange={(value) => setCosts((all) => ({ ...all, [cost.key]: value }))} keyboardType="decimal-pad" placeholder="0.00" maxLength={10} />
      ))}
      <TextField label="Cost for each extra portion (optional)" value={perPortion} onChange={setPerPortion} keyboardType="decimal-pad" placeholder="0.00" maxLength={10} />
      <TextField label="Portions" value={portions} onChange={setPortions} keyboardType="number-pad" placeholder="20" maxLength={6} />
      <TextField label="Price for each portion" value={price} onChange={setPrice} keyboardType="decimal-pad" placeholder="0.00" maxLength={10} />

      {!read ? (
        <Hint>Check the numbers: use amounts like 12.50 and whole portions.</Hint>
      ) : (
        <View style={styles.results} accessibilityLabel="Estimate">
          <Row label="Estimated costs" value={money(read.totalCosts, currency)} />
          <Row label="Takings if every portion sells" value={money(read.revenue, currency)} />
          <Row label="Cost of each portion" value={read.costPerPortion === null ? "–" : money(read.costPerPortion, currency)} />
          <Row label="Left over before other costs and tax" value={money(read.surplus, currency)} strong tone={read.surplus < 0 ? "bad" : "good"} />
          {read.breakEven === null ? (
            <Text style={styles.note}>Each portion costs at least what you charge, so there's no number of sales that covers your costs. Try a higher price or lower costs.</Text>
          ) : (
            <>
              <Row label="Portions to sell to cover costs" value={String(read.breakEven)} strong />
              {read.shortOfBreakEven ? <Text style={styles.note}>{`That's more than the ${portions.trim()} portions you plan to make.`}</Text> : null}
              {onUseMinimum && read.breakEven > 0 ? <LinkButton title={`Use ${read.breakEven} as the fewest portions worth cooking`} onPress={() => onUseMinimum(read.breakEven!)} /> : null}
            </>
          )}
          <Hint>This is an estimate, not a promise. It leaves out costs you didn't enter, and tax.</Hint>
        </View>
      )}
      <LinkButton title="Close the calculator" onPress={() => setOpen(false)} />
    </Card>
  );
}

function Row({ label, value, strong, tone }: { label: string; value: string; strong?: boolean; tone?: "good" | "bad" }) {
  return (
    <View style={styles.row}>
      <Text style={[styles.label, strong && styles.strong]}>{label}</Text>
      <Text style={[styles.value, strong && styles.strong, tone === "bad" && styles.bad]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  title: { color: "#101820", fontFamily: "Manrope-Bold", fontSize: 17 },
  results: { gap: 8, paddingTop: 6 },
  row: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  label: { color: "#3F4A52", fontFamily: "Manrope-Medium", fontSize: 14, flex: 1 },
  value: { color: "#101820", fontFamily: "Manrope-SemiBold", fontSize: 14 },
  strong: { fontFamily: "Manrope-Bold", color: "#076B51" },
  bad: { color: "#B42318" },
  note: { color: "#8A5A00", fontFamily: "Manrope-Medium", fontSize: 13 },
});
