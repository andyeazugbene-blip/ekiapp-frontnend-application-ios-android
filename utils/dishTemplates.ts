import type { GroupKind } from "../services/kitchenService";
import { newId } from "../services/kitchenService";
import { newOption, type GroupDraft, type SizeDraft } from "./mealDraft";

type Volume = "L" | "QT";
interface Dish {
  name: string;
  /** Soups and stews are sold by volume; everything else by portion, tray or piece. */
  sizes: "VOLUME" | "PORTIONS" | "PIECES";
  protein?: string[];
  swallow?: string[];
  /** Asked, never ticked for the cook: only they know what went in the pot. */
  check: string;
}

const SOUP_PROTEIN = ["Assorted meat", "Goat", "Chicken", "Fish"];
const SWALLOW = ["Pounded yam", "Eba", "Amala"];
export const DISHES: Dish[] = [
  { name: "Egusi soup", sizes: "VOLUME", protein: SOUP_PROTEIN, swallow: SWALLOW, check: "Egusi soup often contains fish and crustaceans." },
  { name: "Jollof rice", sizes: "PORTIONS", protein: ["Chicken", "Beef", "Fish", "No protein"], check: "Jollof rice can contain celery, and stock cubes can contain gluten or milk." },
  { name: "Ofada stew", sizes: "VOLUME", protein: ["Assorted meat", "Beef", "Boiled egg"], check: "Ofada stew often contains crustaceans, fish and eggs." },
  { name: "Waakye", sizes: "PORTIONS", protein: ["Fish", "Beef", "Boiled egg"], check: "Waakye is often served with fish, crustaceans, eggs and gluten in the spaghetti." },
  { name: "Ndolé", sizes: "VOLUME", protein: ["Beef", "Prawns", "Fish"], check: "Ndolé often contains peanuts, crustaceans and fish." },
  { name: "Thieboudienne", sizes: "PORTIONS", check: "Thieboudienne contains fish, and can contain molluscs and celery." },
  { name: "Small chops", sizes: "PIECES", check: "Small chops often contain gluten, eggs and milk." },
];

const size = (label: string, portions: string): SizeDraft => ({ id: newId(), label, price: "", portions, available: true });
function sizesFor(kind: Dish["sizes"], volume: Volume): SizeDraft[] {
  if (kind === "PORTIONS") return [size("1 portion", "1"), size("Small tray", "5"), size("Large tray", "10")];
  if (kind === "PIECES") return [size("20 pieces", "2"), size("50 pieces", "5"), size("100 pieces", "10")];
  return volume === "QT" ? [size("1 quart", "2"), size("2 quarts", "4"), size("4 quarts", "8")] : [size("1 L", "2"), size("2 L", "4"), size("4 L", "8")];
}
const group = (kind: GroupKind, name: string, min: number, labels: string[]): GroupDraft => ({ id: newId(), name, kind, min, max: 1, options: labels.map((label) => ({ ...newOption(), label })) });

/** Handbook O04: a familiar dish with its usual sizes and choices. Prices stay empty: they are the cook's own. */
export function fillDish(name: string, volume: Volume): { sizes: SizeDraft[]; groups: GroupDraft[] } | null {
  const dish = DISHES.find((entry) => entry.name === name);
  if (!dish) return null;
  return {
    sizes: sizesFor(dish.sizes, volume),
    groups: [...(dish.protein ? [group("PROTEIN", "Protein", 1, dish.protein)] : []), ...(dish.swallow ? [group("SWALLOW", "Swallow", 0, dish.swallow)] : [])],
  };
}

export const allergenPrompt = (title: string): string | null => DISHES.find((dish) => dish.name.toLowerCase() === title.trim().toLowerCase())?.check ?? null;
