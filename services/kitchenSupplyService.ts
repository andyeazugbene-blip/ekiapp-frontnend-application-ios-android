/** Private recipes, shopping lists and what a cooking day cost. The server works out every amount. */
import { apiClient } from "./api";

export type LineKind = "INGREDIENT" | "PACKAGING";
export interface RecipeLine {
  id: string;
  kind: LineKind;
  name: string;
  amount: number;
  unit: string;
  loss: number;
  optionId: string | null;
  productId: string | null;
  packAmount: number | null;
  packUnit: string | null;
  packPrice: number | null;
}
export interface RecipeCost { perPortionMinor: number | null; choices: { label: string; minor: number }[]; missing: string[] }
export interface MealRecipe {
  mealId: string;
  title: string;
  fromPriceMinor: number;
  currency: string;
  units: string[];
  options: { id: string; label: string; group: string }[];
  listings: { id: string; title: string; pack: string | null; packUnit: string | null; packMinor: number | null; supplier: string | null }[];
  recipe: { portions: number; note: string | null; version: number; lines: RecipeLine[] } | null;
  cost: RecipeCost | null;
}
export interface RecipeSummary { mealId: string; title: string; fromPriceMinor: number; cost: RecipeCost | null }

export type ListStep = "CHECK" | "BUY" | "COSTS" | "DONE";
export interface ShoppingHome {
  today: string;
  days: { date: string; name: string | null; orders: number }[];
  lists: { id: string; dates: string[]; step: ListStep; items: number }[];
  meals: { mealId: string; title: string; hasRecipe: boolean }[];
}
export interface ShoppingLine {
  key: string;
  kind: LineKind;
  name: string;
  unit: string;
  meals: string[];
  ownListing: boolean;
  supplier: string | null;
  /** Packs already ordered and paid for on Eki for this list. */
  orderedPacks: number | null;
  orderedMinor: number | null;
  productId: string | null;
  need: number;
  needText: string;
  have: number | null;
  got: number | null;
  paidMinor: number | null;
  buy: number;
  buyText: string | null;
  packs: number | null;
  /** The amount that comes home in whole packs. */
  bring: number;
  packText: string | null;
  costMinor: number | null;
  unitsDiffer: boolean;
  recorded: { amount: number; text: string; on: string } | null;
  stillMissing: string | null;
}
export interface SupplierGroup {
  supplierId: string;
  name: string;
  items: { productId: string; title: string; quantity: number; unitMinor: number | null; atTrade: boolean; enough: boolean }[];
  ordered: number;
  /** Items with no pack size, so the cook picks how many. */
  choose: string[];
}
export interface ShoppingList {
  id: string;
  version: number;
  dates: string[];
  currency: string;
  neededBy: string;
  past: boolean;
  step: ListStep;
  lines: ShoppingLine[];
  estimate: { minor: number; noPrice: string[] };
  meals: { mealId: string; title: string; ordered: number; extra: number; hasRecipe: boolean; hasChoices: boolean; recipeChanged: boolean }[];
  other: { title: string; portions: number }[];
  unpaid: number;
  orders: number;
  outOfDate: boolean;
  suppliers: SupplierGroup[];
  supplierDeliveryMinor: number;
  costs: { ingredientsMinor: number; packagingMinor: number; labourMinor: number | null; transportMinor: number | null; feesMinor: number | null; otherMinor: number | null; totalMinor: number; notPriced: string[] };
  takings: { onEkiMinor: number; outsideMinor: number; orderFeesMinor: number };
  portions: number;
  result: { leftMinor: number; perPortionMinor: number | null };
}

const BASE = "/api/home-cook/me";
const at = encodeURIComponent;
export const kitchenSupplyService = {
  recipes: () => apiClient.get<{ currency: string; items: RecipeSummary[] }>(`${BASE}/recipes`),
  recipe: (mealId: string) => apiClient.get<MealRecipe>(`${BASE}/recipes/${at(mealId)}`),
  saveRecipe: (mealId: string, input: { portions: number; note: string | null; lines: RecipeLine[] }) => apiClient.put<MealRecipe>(`${BASE}/recipes/${at(mealId)}`, input),
  removeRecipe: (mealId: string) => apiClient.delete<MealRecipe>(`${BASE}/recipes/${at(mealId)}`),
  shopping: () => apiClient.get<ShoppingHome>(`${BASE}/shopping`),
  createList: (input: { dates: string[]; extra: Record<string, number> }) => apiClient.post<ShoppingList>(`${BASE}/shopping`, input),
  list: (id: string) => apiClient.get<ShoppingList>(`${BASE}/shopping/${at(id)}`),
  refreshList: (id: string, version: number, extra?: Record<string, number>) => apiClient.post<ShoppingList>(`${BASE}/shopping/${at(id)}/refresh`, { version, ...(extra ? { extra } : {}) }),
  saveHave: (id: string, version: number, lines: { key: string; have?: number }[]) => apiClient.put<ShoppingList>(`${BASE}/shopping/${at(id)}/have`, { version, lines }),
  saveReceived: (id: string, version: number, lines: { key: string; got?: number; paidMinor: number | null }[]) => apiClient.put<ShoppingList>(`${BASE}/shopping/${at(id)}/received`, { version, lines }),
  saveCosts: (id: string, version: number, input: { labourMinor: number | null; transportMinor: number | null; feesMinor: number | null; otherMinor: number | null; left: { key: string; left: number }[] }) => apiClient.put<ShoppingList>(`${BASE}/shopping/${at(id)}/costs`, { version, ...input }),
  addToBasket: (id: string, supplierId: string) => apiClient.post<{ added: string[]; problems: string[] }>(`${BASE}/shopping/${at(id)}/basket`, { supplierId }),
  removeList: (id: string) => apiClient.delete<void>(`${BASE}/shopping/${at(id)}`),
};

/** "1.5" or "1,5" as a number. Empty is undefined; anything else that isn't an amount is null. */
export function readAmount(text: string): number | null | undefined {
  const clean = text.trim().replace(",", ".");
  if (!clean) return undefined;
  return /^\d{1,6}(\.\d{1,3})?$/.test(clean) ? Number(clean) : null;
}
export const amountLine = (line: Pick<RecipeLine, "amount" | "unit">) => `${line.amount} ${line.amount === 1 ? line.unit : ({ piece: "pieces", bunch: "bunches", pack: "packs", litre: "litres", cup: "cups" } as Record<string, string>)[line.unit] ?? line.unit}`;
