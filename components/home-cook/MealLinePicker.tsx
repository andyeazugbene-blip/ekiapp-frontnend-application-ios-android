import React, { useState } from "react";
import { StyleSheet, View } from "react-native";

import { money, type Meal } from "../../services/kitchenService";
import { Card } from "./KitchenInputs";
import { Row, Stepper } from "./KitchenRows";
import { Chips, FieldTitle, SetupScreen, TextField } from "./SetupUI";

/** One meal with its size, choices and how many. */
export interface MealLine { meal: Meal; sizeId: string; optionIds: string[]; quantity: number; note: string }

const optionPrice = (line: MealLine, optionId: string): number => {
  const option = line.meal.groups.flatMap((group) => group.options).find((entry) => entry.id === optionId);
  return option ? option.priceBySize[line.sizeId] ?? option.priceInCents : 0;
};
export const lineTotal = (line: MealLine): number => ((line.meal.sizes.find((size) => size.id === line.sizeId)?.priceInCents ?? 0) + line.optionIds.reduce((sum, id) => sum + optionPrice(line, id), 0)) * line.quantity;
export const lineTitle = (line: MealLine): string => {
  const parts = [line.meal.sizes.length > 1 ? line.meal.sizes.find((size) => size.id === line.sizeId)?.label : null, ...line.meal.groups.flatMap((group) => group.options).filter((option) => line.optionIds.includes(option.id)).map((option) => option.label)];
  return `${line.quantity} × ${line.meal.title}${parts.filter(Boolean).length ? ` (${parts.filter(Boolean).join(", ")})` : ""}`;
};
/** Meals that can be used outside the shop front: priced, with their allergens checked. */
export const usableMeals = (meals: Meal[]): Meal[] => meals.filter((meal) => meal.allergensChecked && meal.sizes.length > 0);

/** Picks a meal, then its size, choices and amount. Takes the whole screen until it is done. */
export function MealLinePicker({ meals, currency, title, subtitle, withNote, start, onDone, onBack }: { meals: Meal[]; currency: string; title: string; subtitle?: string; withNote?: boolean; /** Skips the list and opens on this meal. */ start?: Meal; onDone: (line: MealLine) => void; onBack: () => void }) {
  const open = (meal: Meal): MealLine => ({ meal, sizeId: meal.sizes[0].id, optionIds: [], quantity: 1, note: "" });
  const [draft, setDraft] = useState<MealLine | null>(start ? open(start) : null);
  const [error, setError] = useState<string | null>(null);
  const change = (next: MealLine | null) => { setDraft(next); setError(null); };

  if (!draft) {
    return (
      <SetupScreen key="pick" title={title} subtitle={subtitle} onBack={onBack}>
        {meals.map((meal) => (
          <Row
            key={meal.id}
            title={meal.title}
            lines={[`${meal.sizes.length > 1 ? "From " : ""}${money(meal.fromPriceInCents, currency)}${meal.stock !== null ? ` · ${meal.stock} ready` : ""}`]}
            onPress={() => change(open(meal))}
          />
        ))}
      </SetupScreen>
    );
  }

  const toggle = (groupId: string, optionId: string) => {
    const group = draft.meal.groups.find((entry) => entry.id === groupId)!;
    const inGroup = group.options.map((option) => option.id);
    const had = draft.optionIds.includes(optionId);
    const others = draft.optionIds.filter((id) => (group.max === 1 ? !inGroup.includes(id) : id !== optionId));
    change({ ...draft, optionIds: had ? draft.optionIds.filter((id) => id !== optionId) : [...others, optionId] });
  };
  const done = () => {
    const short = draft.meal.groups.find((group) => group.options.filter((option) => draft.optionIds.includes(option.id)).length < group.min);
    if (short) return setError(`Choose ${short.name.toLowerCase()}.`);
    onDone(draft);
  };
  return (
    <SetupScreen key="line" title={draft.meal.title} onBack={start ? onBack : () => change(null)} action={`Add, ${money(lineTotal(draft), currency)}`} onAction={done} error={error}>
      {draft.meal.sizes.length > 1 ? (
        <>
          <FieldTitle>Size</FieldTitle>
          <Chips label="Size" options={draft.meal.sizes.map((size) => ({ value: size.id, label: `${size.label}, ${money(size.priceInCents, currency)}` }))} selected={[draft.sizeId]} onToggle={(sizeId) => change({ ...draft, sizeId })} />
        </>
      ) : null}
      {draft.meal.groups.map((group) => (
        <View key={group.id} style={styles.stack}>
          <FieldTitle>{`${group.name}${group.min === 0 ? " (optional)" : ""}`}</FieldTitle>
          <Chips
            label={group.name}
            options={group.options.map((option) => { const price = optionPrice(draft, option.id); return { value: option.id, label: `${option.label}${price ? `, +${money(price, currency)}` : ""}` }; })}
            selected={draft.optionIds}
            onToggle={(id) => toggle(group.id, id)}
          />
        </View>
      ))}
      <Card><Stepper label="How many?" value={draft.quantity} min={1} onChange={(quantity) => change({ ...draft, quantity })} /></Card>
      {withNote ? <TextField label="Note (optional)" value={draft.note} onChange={(note) => change({ ...draft, note })} placeholder="Less pepper" maxLength={300} /> : null}
    </SetupScreen>
  );
}

const styles = StyleSheet.create({ stack: { gap: 10 } });
