/** Ingredient kits, the seller's Today list, and how each side of a store is doing. */
import { apiClient } from "./api";
import type { HomeCookState } from "./homeCookService";

export interface KitListing { id: string; title: string; image: string | null; size: string | null; priceMinor: number; stock: number; onSale: boolean; packsPerServing: number | null }
export interface Kit { id: string; name: string; note: string | null; serves: number; priceMinor: number; stock: number; live: boolean; hiddenByEki: boolean; parts: { productId: string; quantity: number }[] }
export interface KitView {
  meal: { id: string; title: string; live: boolean; hasRecipe: boolean } | null;
  sellsFoodstuffs: boolean;
  currency: string;
  defaultServes: number;
  listings: KitListing[];
  kit: Kit | null;
}
export interface KitInput { name: string; note: string | null; serves: number; priceMinor: number; parts: { productId: string; quantity: number }[] }

export interface TodayItem {
  key: string;
  kind: "PACK" | "COOK" | "VISIT" | "EVENT";
  open: { type: "ORDER" | "OUTSIDE_ORDER" | "BOOKING" | "EVENT"; id: string };
  title: string;
  who: string;
  lines: string[];
  at: string;
  until: string | null;
  ready: boolean;
  /** Absent on older servers, like everything after it. */
  side?: "FOODSTUFF" | "MEAL" | "PARTY" | "CHEF" | "EXPERIENCE";
  handover?: "COLLECTION" | "DELIVERY" | null;
}
export interface UpcomingItem { key: string; open: TodayItem["open"]; title: string; date: string; from: string; line: string }
export interface Today {
  date: string; toPack: number; toCook: number; items: TodayItem[];
  /** Portions still to cook today. */
  portions?: number;
  upcoming?: UpcomingItem[];
  needs?: { toAccept: number; /** Only the meals. Absent on older servers. */ mealsToAccept?: number; toQuote: number; balances: number };
  /** Set when noted stock won't cover the next cooking day. */
  shortStock?: string | null;
}

export type SidesPeriod = "30d" | "90d" | "all";
export interface SideNumbers { earningsMinor: number; orders: number; buyers: number }
export interface Sides {
  period: SidesPeriod; currency: string; otherCurrencyOrders: number;
  foodstuffs: SideNumbers; homeCook: SideNumbers; both: SideNumbers & { buyersOfBoth: number };
  kits: { id: string; name: string; dish: string | null; kitOrders: number; dishOrders: number | null }[];
}

const BASE = "/api/home-cook/me";
const at = encodeURIComponent;
export const kitService = {
  forMeal: (mealId: string) => apiClient.get<KitView>(`${BASE}/kits/for-meal/${at(mealId)}`),
  one: (id: string) => apiClient.get<KitView>(`${BASE}/kits/${at(id)}`),
  create: (mealId: string, input: KitInput) => apiClient.post<KitView>(`${BASE}/kits`, { mealId, ...input }),
  update: (id: string, input: KitInput) => apiClient.put<KitView>(`${BASE}/kits/${at(id)}`, input),
  setOnSale: (id: string, on: boolean) => apiClient.put<KitView>(`${BASE}/kits/${at(id)}/on-sale`, { on }),
  remove: (id: string) => apiClient.delete<void>(`${BASE}/kits/${at(id)}`),
  today: () => apiClient.get<Today>(`${BASE}/today`),
  sides: (period: SidesPeriod) => apiClient.get<Sides>(`${BASE}/sides?period=${period}`),
  addFoodstuffs: () => apiClient.post<HomeCookState>(`${BASE}/foodstuffs`, {}),
};
