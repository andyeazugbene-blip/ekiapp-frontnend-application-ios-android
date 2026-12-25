/** Selling at a market, festival or pop-up: the stall, its food, and every sale taken there. */
import { apiClient } from "./api";
import type { Meal, MealGroup, MealSize, TimeWindow } from "./kitchenService";

export type StallPhase = "DRAFT" | "PREORDER" | "WAITING" | "OPEN" | "ENDED" | "CLOSED" | "CANCELLED";
export interface StallSummary { id: string; name: string; area: string | null; date: string; from: string; to: string; phase: StallPhase; orders: number; brought: number }
export interface StallMeal {
  mealId: string;
  title: string;
  image: string | null;
  live: boolean;
  stock: number;
  /** Prices for this event that differ from the menu, by size. */
  prices: Record<string, number>;
  /** Already at this event's prices. */
  sizes: MealSize[];
  groups: MealGroup[];
  sold: number;
  reserved: number;
  collected: number;
  outside: number;
  paying: number;
  left: number;
  over: number;
}
export interface StallOrder {
  id: string;
  orderNumber: string;
  buyer: string;
  totalInCents: number;
  from: string;
  to: string;
  /** Ordered at the stall, not ahead of time. */
  atStall: boolean;
  items: string[];
  notes: string[];
  step: "WAITING" | "COLLECTED" | "MISSED" | "REFUNDED";
  here: boolean;
}
export interface StallSale {
  id: string;
  reference: string;
  clientKey: string | null;
  items: string[];
  totalInCents: number;
  state: "PAID_OUTSIDE" | "LINK_WAITING" | "LINK_EXPIRED" | "TAP_WAITING" | "PAID_ON_EKI" | "UNPAID" | "CANCELLED";
  paidHow: string | null;
  soldAt: string;
  payUrl: string | null;
  /** Only in the answer to the phone that adds a tapped sale. */
  tapSecret?: string | null;
}
export type TapState = { available: true; locationId: string; storeName: string } | { available: false; why: string };
export interface Stall {
  id: string;
  currency: string;
  today: string;
  name: string;
  area: string | null;
  address: string;
  note: string | null;
  date: string;
  from: string;
  to: string;
  preorders: boolean;
  preorderByDate: string | null;
  preorderByTime: string | null;
  slots: TimeWindow[];
  phase: StallPhase;
  shareUrl: string;
  meals: StallMeal[];
  totals: { brought: number; sold: number; reserved: number; collected: number; outside: number; left: number };
  money: { onEkiInCents: number; outsideInCents: number };
  orders: StallOrder[];
  sales: StallSale[];
}
export interface StallInput {
  name: string;
  area: string;
  address: string;
  note: string;
  date: string;
  from: string;
  to: string;
  preorders: boolean;
  preorderByDate: string | null;
  preorderByTime: string | null;
  slots: TimeWindow[];
  meals: { mealId: string; stock: number; prices: Record<string, number> }[];
  permission: boolean;
  publish?: boolean;
}
export type SalePayment = "CASH" | "OTHER_CARD" | "LINK" | "TAP";
export interface SaleInput {
  clientKey: string;
  payment: SalePayment;
  items: { mealId: string; sizeId: string; optionIds: string[]; quantity: number }[];
  soldAt?: string;
  /** The money is already in the cook's hand, so save it even when the count disagrees. */
  goOver?: boolean;
}

export const STALL_LOOK: Record<StallPhase, { text: string; tone: "good" | "wait" | "plain" | "bad" }> = {
  DRAFT: { text: "Not published", tone: "wait" },
  PREORDER: { text: "Taking pre-orders", tone: "good" },
  WAITING: { text: "Opens on the day", tone: "plain" },
  OPEN: { text: "Open now", tone: "good" },
  ENDED: { text: "Finished", tone: "plain" },
  CLOSED: { text: "Closed", tone: "plain" },
  CANCELLED: { text: "Cancelled", tone: "bad" },
};

const BASE = "/api/home-cook/me/stalls";
const at = (id: string) => encodeURIComponent(id);

export const stallService = {
  list: () => apiClient.get<{ today: string; upcoming: StallSummary[]; past: StallSummary[] }>(BASE),
  get: (id: string) => apiClient.get<Stall>(`${BASE}/${at(id)}`),
  save: (id: string | null, input: StallInput) => (id ? apiClient.put<Stall>(`${BASE}/${at(id)}`, input) : apiClient.post<Stall>(BASE, input)),
  remove: (id: string) => apiClient.delete<void>(`${BASE}/${at(id)}`),
  setStatus: (id: string, status: "OPEN" | "CLOSED") => apiClient.post<Stall>(`${BASE}/${at(id)}/status`, { status }),
  cancel: (id: string, message: string) => apiClient.post<Stall>(`${BASE}/${at(id)}/cancel`, { confirm: true, message }),
  addSale: (id: string, sale: SaleInput) => apiClient.post<StallSale>(`${BASE}/${at(id)}/sales`, sale),
  sale: (id: string, saleId: string) => apiClient.get<StallSale>(`${BASE}/${at(id)}/sales/${at(saleId)}`),
  tapState: (id: string) => apiClient.get<TapState>(`${BASE}/${at(id)}/tap`),
  tapKey: (id: string) => apiClient.post<{ secret: string }>(`${BASE}/${at(id)}/tap/key`, {}),
  removeSale: (id: string, saleId: string) => apiClient.post<Stall>(`${BASE}/${at(id)}/sales/${at(saleId)}/remove`, {}),
};

/** A stall meal in the shape the shared meal picker reads. */
export const asMeal = (meal: StallMeal, currency: string): Meal => ({
  id: meal.mealId, title: meal.title, description: null, images: meal.image ? [meal.image] : [], currency,
  fromPriceInCents: Math.min(...meal.sizes.map((size) => size.priceInCents)), status: "LIVE", soldBy: [], sizes: meal.sizes, groups: meal.groups,
  allergens: [], mayContain: [], allergensChecked: true, ingredients: null, prepacked: false, storage: null, useBy: null, stock: meal.left, missing: [],
});
