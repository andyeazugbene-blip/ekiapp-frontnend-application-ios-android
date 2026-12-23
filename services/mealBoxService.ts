/** Regular meal boxes: what a cook offers, who has one, and what goes in each week. */
import { apiClient } from "./api";
import type { Fulfilment } from "./kitchenToolsService";

export type BoxStatus = "DRAFT" | "LIVE" | "CLOSED" | "ENDED";
export type BoxFrequency = "WEEKLY" | "TWO_WEEKLY" | "MONTHLY";
export interface BoxPick { mealId: string; sizeId: string; optionIds: string[]; quantity: number }

export interface MealBoxInput {
  title: string;
  description: string;
  fixedMenu: boolean;
  picks: BoxPick[];
  portions: number | null;
  frequency: BoxFrequency;
  priceInCents: number;
  weekdays: number[];
  fromTime: string;
  toTime: string;
  collectionOn: boolean;
  deliveryOn: boolean;
  maxSubscribers: number;
}
export interface MealBoxBase extends Omit<MealBoxInput, "description" | "portions"> {
  id: string;
  description: string | null;
  portions: number;
  currency: string;
  status: BoxStatus;
}
export interface MealBoxSummary extends MealBoxBase { active: number; paused: number }
export interface BoxItem { title: string; quantity: number; allergens: string[]; mayContain: string[] }
export interface BoxWeek {
  /** The Monday. */
  week: string;
  off: boolean;
  changed: boolean;
  picks: BoxPick[];
  items: BoxItem[];
  portions: number;
  /** Why this menu can't be cooked as it is, such as a meal that was removed. */
  problem: string | null;
  fixedAt: string;
  canChange: boolean;
  canTurnOff: boolean;
  boxes: number;
  skipping: number;
  unpaid: number;
  days: { date: string; boxes: number; portions: number; paid: number }[];
}
export type PlannedStatus = "PLANNED" | "READY" | "SKIPPED" | "CHARGING" | "PAID" | "FAILED" | "MISSED";
export interface BoxSubscriber {
  id: string;
  name: string;
  status: "ACTIVE" | "PAUSED";
  weekday: number;
  fulfilment: Fulfilment;
  priceInCents: number;
  deliveryFeeInCents: number;
  next: { date: string; status: PlannedStatus; orderId: string | null } | null;
  needsCard: boolean;
}
export interface MealBoxDetail extends MealBoxSummary {
  canPublish: boolean;
  shareUrl: string;
  items: BoxItem[];
  problem: string | null;
  weeks: BoxWeek[];
  subscribers: BoxSubscriber[];
}
export interface MyMealBox {
  id: string;
  title: string;
  storeName: string;
  status: "ACTIVE" | "PAUSED" | "CANCELLED";
  frequency: BoxFrequency;
  nextOn: string | null;
  fromTime: string;
  totalInCents: number;
  currency: string;
  needsCard: boolean;
  url: string;
}

export const EVERY: Record<BoxFrequency, string> = { WEEKLY: "every week", TWO_WEEKLY: "every 2 weeks", MONTHLY: "every month" };
const BASE = "/api/home-cook/me/meal-boxes";
const at = (id: string) => encodeURIComponent(id);

export const mealBoxService = {
  list: () => apiClient.get<{ canPublish: boolean; items: MealBoxSummary[] }>(BASE),
  get: (id: string) => apiClient.get<MealBoxDetail>(`${BASE}/${at(id)}`),
  save: (id: string | null, input: MealBoxInput) => (id ? apiClient.put<MealBoxDetail>(`${BASE}/${at(id)}`, input) : apiClient.post<MealBoxDetail>(BASE, input)),
  setStatus: (id: string, status: "LIVE" | "CLOSED" | "ENDED") => apiClient.post<MealBoxDetail>(`${BASE}/${at(id)}/status`, { status }),
  setWeek: (id: string, week: string, change: { picks: BoxPick[] } | { off: true } | { usual: true }) => apiClient.put<MealBoxDetail>(`${BASE}/${at(id)}/week`, { week, ...change }),
  /** The buyer's own boxes. Skipping, pausing and cards are on each box's own page. */
  mine: () => apiClient.get<{ items: MyMealBox[] }>("/api/home-cook/my-meal-boxes"),
};
