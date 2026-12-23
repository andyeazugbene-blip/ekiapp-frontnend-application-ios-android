import React, { useState, type ReactNode } from "react";

import type { Meal } from "../../services/kitchenService";
import type { BoxPick } from "../../services/mealBoxService";
import { AddButton } from "./KitchenInputs";
import { Row } from "./KitchenRows";
import { MealLinePicker, lineTitle, type MealLine } from "./MealLinePicker";
import { Hint, LinkButton, Notice } from "./SetupUI";

/** Saved picks as lines on screen. A meal, size or choice that no longer exists is left out. */
export const linesOf = (picks: BoxPick[], meals: Meal[]): MealLine[] => picks.flatMap((pick) => {
  const meal = meals.find((entry) => entry.id === pick.mealId);
  if (!meal || !meal.sizes.some((size) => size.id === pick.sizeId)) return [];
  const known = meal.groups.flatMap((group) => group.options.map((option) => option.id));
  return [{ meal, sizeId: pick.sizeId, optionIds: pick.optionIds.filter((id) => known.includes(id)), quantity: pick.quantity, note: "" }];
});
export const picksOf = (lines: MealLine[]): BoxPick[] => lines.map((line) => ({ mealId: line.meal.id, sizeId: line.sizeId, optionIds: line.optionIds, quantity: line.quantity }));

/** The meals in one box, with a picker that takes the screen while it is open. */
export function useBoxContents({ meals, currency, lines, onChange }: { meals: Meal[]; currency: string; lines: MealLine[]; onChange: (lines: MealLine[]) => void }): { picker: ReactNode | null; list: ReactNode } {
  const [picking, setPicking] = useState(false);
  if (picking) {
    return {
      picker: <MealLinePicker meals={meals} currency={currency} title="Add a meal to the box" onDone={(line) => { onChange([...lines, line]); setPicking(false); }} onBack={() => setPicking(false)} />,
      list: null,
    };
  }
  return {
    picker: null,
    list: (
      <>
        {lines.map((line, index) => (
          <Row key={index} title={lineTitle(line)} lines={[line.meal.allergens.length ? `Contains: ${line.meal.allergens.join(", ")}` : "No listed allergens"]}>
            <LinkButton title="Remove" onPress={() => onChange(lines.filter((_, at) => at !== index))} />
          </Row>
        ))}
        {meals.length === 0 ? <Notice tone="wait" title="Add a meal first">A box is made from meals on your menu, so buyers always see the right allergens.</Notice> : <AddButton title={lines.length ? "Add another meal" : "Add a meal"} onPress={() => setPicking(true)} />}
        {lines.length ? <Hint>Buyers see each meal and its allergens before they pay.</Hint> : null}
      </>
    ),
  };
}
