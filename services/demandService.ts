import { apiClient } from "./api/client";

/** Stage 8: buyers waiting for a meal, and polls on what to cook next. Counts only, never contacts. */
export interface PollOption { id: string; productId: string; title: string; votes: number }
export interface SellerPoll {
  id: string;
  question: string;
  open: boolean;
  closesAt: string;
  totalVotes: number;
  waitingForResult: number;
  options: PollOption[];
  chosenOptionId: string | null;
  cookingDayId: string | null;
  announcedAt: string | null;
  url: string;
}
export interface Demand {
  waitlist: { productId: string; title: string; waiting: number }[];
  polls: SellerPoll[];
}

type MealCount = { mealId: string; title: string; count: number };
/** What buyers near a kitchen want. Every number is a total; nothing points at one person. */
export interface DemandDashboard {
  days: number;
  area: string | null;
  searches: { term: string; people: number; onYourMenu: boolean }[];
  minSearchers: number;
  waitlist: MealCount[];
  votes: MealCount[];
  sold: MealCount[];
  orders: number;
  buyers: { total: number; repeat: number };
  followers: { total: number; recent: number };
  requests: { open: number; unmet: number };
  leftBaskets: number;
  suggestion: { mealId: string; title: string; date: string; minPortions: number; why: string[] } | null;
}

const BASE = "/api/home-cook";
const at = (id: string) => encodeURIComponent(id);

export const demandService = {
  demand: () => apiClient.get<Demand>(`${BASE}/me/demand`),
  dashboard: (days: number) => apiClient.get<DemandDashboard>(`${BASE}/me/demand/dashboard?days=${days}`),
  createPoll: (input: { productIds: string[]; closesAt: string; question?: string }) => apiClient.post<{ id: string; url: string }>(`${BASE}/me/polls`, input),
  closePoll: (id: string) => apiClient.post<{ closed: true }>(`${BASE}/me/polls/${at(id)}/close`, {}),
  announcePoll: (id: string, optionId: string, cookingDayId: string) => apiClient.post<{ announced: true; told: number }>(`${BASE}/me/polls/${at(id)}/announce`, { optionId, cookingDayId }),
  mealAlert: (mealId: string) => apiClient.get<{ waiting: boolean }>(`${BASE}/meals/${at(mealId)}/alert`),
  joinMealAlert: (mealId: string) => apiClient.post<{ waiting: boolean }>(`${BASE}/meals/${at(mealId)}/alert`, {}),
};

/** GL13 Kitchen Wrapped: numbers only, never buyer names or earnings. */
export const WRAPPED_STATS = ["portions", "days", "dish", "returning", "places"] as const;
export type WrappedStat = (typeof WRAPPED_STATS)[number];
export interface Wrapped {
  period: "month" | "year";
  at: string;
  label: string;
  portions: number;
  days: number;
  dish: { title: string; portions: number } | null;
  returning: number;
  places: number;
}
export const wrappedService = {
  stats: (period: "month" | "year", at: string) => apiClient.get<Wrapped>(`${BASE}/me/wrapped?period=${period}&at=${encodeURIComponent(at)}`),
  card: (period: "month" | "year", at: string, show: WrappedStat[]) => apiClient.post<{ url: string }>(`${BASE}/me/wrapped/card`, { period, at, show }),
};
