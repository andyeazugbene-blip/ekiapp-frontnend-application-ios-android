/**
 * A cook's own tools: menu, how buyers get food, cooking days and calendar.
 * Every limit and price is checked again by the server.
 */
import { apiClient } from "./api";

export type MealMethod = "COOKING_DAY" | "MADE_TO_ORDER" | "READY_MADE";
export type MealStatus = "DRAFT" | "LIVE" | "PAUSED";
export type GroupKind = "PROTEIN" | "SWALLOW" | "SPICE" | "SIDE" | "PACKAGING" | "OTHER";
export type Storage = "CHILLED" | "FROZEN" | "AMBIENT";

export interface MealSize { id: string; label: string; priceInCents: number; portions: number; available: boolean }
export interface MealOption {
  id: string;
  label: string;
  priceInCents: number;
  priceBySize: Record<string, number>;
  allergens: string[];
  portions: number;
  available: boolean;
  notWith: string[];
}
export interface MealGroup { id: string; name: string; kind: GroupKind; min: number; max: number; options: MealOption[] }

export interface Meal {
  id: string;
  title: string;
  description: string | null;
  images: string[];
  currency: string;
  fromPriceInCents: number;
  status: MealStatus;
  soldBy: MealMethod[];
  sizes: MealSize[];
  groups: MealGroup[];
  allergens: string[];
  mayContain: string[];
  allergensChecked: boolean;
  ingredients: string | null;
  /** What every version of the meal suits. Absent on older servers. */
  dietary?: string[];
  careNote?: string | null;
  prepacked: boolean;
  storage: Storage | null;
  useBy: string | null;
  stock: number | null;
  missing: string[];
}
export type MealInput = Omit<Meal, "id" | "currency" | "fromPriceInCents" | "status" | "missing"> & { stockBefore?: number };

export interface TimeWindow { from: string; to: string; maxOrders: number | null }
export interface DeliveryArea { name: string; postcodes: string[]; feeInCents: number; minOrderInCents: number; weekdays?: number[]; orderByTime?: string | null }
export interface ScheduleInput {
  weekdays: number[];
  windows: TimeWindow[];
  noticeHours: number;
  horizonDays: number;
  dailyPortions: number | null;
  collectionOn: boolean;
  collectionArea: string | null;
  collectionAddress: string | null;
  collectionNote: string | null;
  deliveryOn: boolean;
  areas: DeliveryArea[];
}
export interface Schedule extends ScheduleInput {
  saved: boolean;
  paused: boolean;
  currency: string;
  today: string;
}

export type CookingDayStatus = "DRAFT" | "OPEN" | "CLOSED" | "CANCELLED";
export interface CookingDay {
  id: string;
  date: string;
  name: string | null;
  orderByDate: string;
  orderByTime: string;
  status: CookingDayStatus;
  maxPortions: number | null;
  /** Fewest paid portions for the day to go ahead; checked when orders close. */
  minPortions: number | null;
  /** Null until orders close; then true (cooking) or false (cancelled and refunded). */
  goAhead: boolean | null;
  portions: number;
  portionsLeft: number | null;
  orders: number;
  windows: TimeWindow[];
  collection: boolean;
  delivery: boolean;
  /** Places away from the kitchen. Absent on older servers. */
  points?: { id: string; name: string; from: string; to: string; status: "OPEN" | "CLOSED" | "CANCELLED" }[];
  meals: { mealId: string; title: string; image: string | null; live: boolean; maxPortions: number | null; portions: number }[];
}
export interface CookingDayInput {
  date: string;
  name: string;
  orderByDate: string;
  orderByTime: string;
  maxPortions: number | null;
  minPortions: number | null;
  windows: TimeWindow[];
  collection: boolean;
  delivery: boolean;
  meals: { mealId: string; maxPortions: number | null }[];
}

export interface CalendarDate {
  date: string;
  closed: boolean;
  ownLimit: number | null;
  limit: number | null;
  portions: number;
  orders: number;
  cookingDays: { id: string; name: string | null; status: CookingDayStatus; points?: { name: string; from: string; to: string }[] }[];
  /** Booked parties and chef visits, and dining events. Absent on older servers. */
  bookings?: { id: string; kind: string; title: string; from: string; guests: number }[];
  events?: { id: string; title: string; from: string; seats: number }[];
}
export interface CalendarMonth { month: string; today: string; paused: boolean; dates: CalendarDate[] }

const BASE = "/api/home-cook/me";
const at = (id: string) => encodeURIComponent(id);

/** A market or pop-up coming up. */
/** A day this kitchen cooks with another one. */
export interface PublicTogether { id: string; with: string; date: string }
export interface PublicStall { id: string; name: string; area: string | null; date: string; from: string; to: string; phase: "PREORDER" | "WAITING" | "OPEN" }
/** What any buyer can see of a kitchen's menu. */
export interface StoreMenuData {
  /** Handbook AD09: a cooking day only followers can order yet. Absent on older servers. */
  earlyAccess?: { opensAt: string; opensAtText: string } | null;
  paused: boolean;
  currency: string;
  /** Absent on older servers. */
  kitchen?: { registered?: boolean; ratingUrl?: string | null };
  meals: { id: string; title: string; images: string[]; fromPriceInCents: number; sizes: MealSize[]; soldOut: boolean }[];
  /** Regular meal boxes. Absent on older servers. */
  boxes?: { id: string; title: string; portions: number; priceInCents: number; currency: string; every: string }[];
}

export const kitchenService = {
  storeMenu: (storeSlug: string) => apiClient.get<{ menu: StoreMenuData | null; /** Absent on older servers. */ stalls?: PublicStall[]; together?: PublicTogether[] }>(`/api/public/stores/${at(storeSlug)}/menu`),
  meals: () => apiClient.get<{ items: Meal[] }>(`${BASE}/meals`),
  meal: (id: string) => apiClient.get<Meal>(`${BASE}/meals/${at(id)}`),
  saveMeal: (id: string | null, input: MealInput) => (id ? apiClient.put<Meal>(`${BASE}/meals/${at(id)}`, input) : apiClient.post<Meal>(`${BASE}/meals`, input)),
  setMealStatus: (id: string, status: "LIVE" | "PAUSED") => apiClient.post<Meal>(`${BASE}/meals/${at(id)}/status`, { status }),
  deleteMeal: (id: string) => apiClient.delete<void>(`${BASE}/meals/${at(id)}`),
  schedule: () => apiClient.get<Schedule>(`${BASE}/schedule`),
  saveSchedule: (input: ScheduleInput) => apiClient.put<Schedule>(`${BASE}/schedule`, input),
  setPaused: (paused: boolean) => apiClient.post<Schedule>(`${BASE}/schedule/pause`, { paused }),
  calendar: (month: string) => apiClient.get<CalendarMonth>(`${BASE}/calendar?month=${month}`),
  setDate: (date: string, input: { closed: boolean; dailyPortions: number | null }) => apiClient.put<CalendarMonth>(`${BASE}/calendar/${date}`, input),
  cookingDays: () => apiClient.get<{ upcoming: CookingDay[]; past: CookingDay[] }>(`${BASE}/cooking-days`),
  /** Remembers what the shared card said, so Eki can ask for a fresh one when it changes. */
  cardShared: (id: string) => apiClient.post<unknown>(`${BASE}/cooking-days/${at(id)}/shared`, {}),
  cookingDay: (id: string) => apiClient.get<CookingDay>(`${BASE}/cooking-days/${at(id)}`),
  saveCookingDay: (id: string | null, input: CookingDayInput) =>
    id ? apiClient.put<CookingDay>(`${BASE}/cooking-days/${at(id)}`, input) : apiClient.post<CookingDay>(`${BASE}/cooking-days`, input),
  setCookingDayStatus: (id: string, status: "OPEN" | "CLOSED" | "DRAFT") => apiClient.post<CookingDay>(`${BASE}/cooking-days/${at(id)}/status`, { status }),
  duplicateCookingDay: (id: string, date: string) => apiClient.post<CookingDay>(`${BASE}/cooking-days/${at(id)}/duplicate`, { date }),
  deleteCookingDay: (id: string) => apiClient.delete<void>(`${BASE}/cooking-days/${at(id)}`),
};

export const newId = (): string => Math.random().toString(36).slice(2, 12) || "a";

export function money(cents: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency: currency.toUpperCase() }).format(cents / 100);
  } catch {
    return `${currency.toUpperCase()} ${(cents / 100).toFixed(2)}`;
  }
}
/** "£", "$" and so on, for labels. Works for every currency, unlike the shared list. */
export const moneySign = (currency: string): string => money(0, currency).replace(/[\d.,\s]/g, "") || currency.toUpperCase();
/** "12.50" or "12,50" as cents, or null when it isn't a price. */
export function toCents(text: string): number | null {
  const clean = text.trim().replace(",", ".");
  return /^\d{1,7}(\.\d{1,2})?$/.test(clean) ? Math.round(Number(clean) * 100) : null;
}
export const fromCents = (cents: number): string => (cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2));
/** A whole number of 1 or more, or null. */
export function toCount(text: string): number | null {
  return /^\d{1,6}$/.test(text.trim()) && Number(text) > 0 ? Number(text) : null;
}

export const addDays = (day: string, count: number): string => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
};
export const WEEKDAYS = [
  { value: "1", label: "Mon" }, { value: "2", label: "Tue" }, { value: "3", label: "Wed" }, { value: "4", label: "Thu" },
  { value: "5", label: "Fri" }, { value: "6", label: "Sat" }, { value: "0", label: "Sun" },
];
/** How the kitchen's country writes dates. The phone's own style until the kitchen has loaded. */
let kitchenLocale: string | undefined;
export const setKitchenLocale = (locale: string | undefined): void => {
  kitchenLocale = locale;
};
/** "Thu 24 Dec" in the kitchen's own style. */
export function shortDay(day: string, locale: string | undefined = kitchenLocale): string {
  const options: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" };
  const date = new Date(`${day}T00:00:00Z`);
  try {
    return date.toLocaleDateString(locale, options);
  } catch {
    return date.toLocaleDateString(undefined, options);
  }
}
export const windowText = (window: { from: string; to: string }): string => `${window.from} to ${window.to}`;
