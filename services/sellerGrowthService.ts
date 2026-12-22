import { apiClient } from "./api/client";

/** Handbook M06: a first-order offer the seller pays for, with a budget. */
export interface FirstOrderOffer {
  id: string;
  state: "OPEN" | "USED_UP" | "ENDED";
  offer: string;
  covers: string;
  minimum: string | null;
  until: string;
  budget: string;
  used: string;
  held: string | null;
  left: string;
  newBuyers: number;
  coversAtLeast: number;
}
export interface FirstOrderView { platformOn: boolean; currency: string; current: FirstOrderOffer | null; past: FirstOrderOffer[] }
export interface FirstOrderOptions { today: string; lastDay: string; percents: number[]; items: { id: string; title: string }[]; cookingDays: { id: string; title: string }[] }
export interface FirstOrderInput {
  kind: "PERCENT" | "FIXED";
  percent?: number;
  capMinor?: number | null;
  fixedMinor?: number | null;
  minOrderMinor: number | null;
  budgetMinor: number | null;
  scope: "ALL" | "ITEMS" | "DAY";
  productIds?: string[];
  cookingDayId?: string | null;
  endsOn: string;
}
export const firstOrderService = {
  view: () => apiClient.get<FirstOrderView>("/api/growth/new-buyer-offer"),
  options: () => apiClient.get<FirstOrderOptions>("/api/growth/new-buyer-offer/options"),
  start: (input: FirstOrderInput) => apiClient.post<FirstOrderView>("/api/growth/new-buyer-offer", input),
  end: () => apiClient.post<FirstOrderView>("/api/growth/new-buyer-offer/end", {}),
};

/** Handbook M07: reviews whose buyer said the seller may share them. */
export interface ReviewCardItem { id: string; rating: number; quote: string; name: string; createdAt: string; path: string }
export interface ReviewCardList { platformOn: boolean; notShared: number; items: ReviewCardItem[] }
export const reviewCardService = { list: () => apiClient.get<ReviewCardList>("/api/growth/review-cards") };

/** Handbook M08 and M16: one page for a season. */
export type Occasion = "CHRISTMAS" | "NEW_YEAR" | "EASTER" | "EID_AL_FITR" | "EID_AL_ADHA" | "CUSTOM";
export interface SeasonInput {
  occasion: Occasion;
  title: string;
  intro: string;
  eventOn: string;
  orderByDate: string;
  orderByTime: string;
  cookingDayIds: string[];
  productIds: string[];
  partyOrders: boolean;
}
export interface Season extends SeasonInput {
  id: string;
  eventText: string;
  orderByText: string;
  state: "DRAFT" | "OPEN" | "CLOSED";
  path: string;
  cardPath: string | null;
}
export interface SeasonOptions {
  today: string;
  lastDay: string;
  starts: { occasion: Occasion; label: string; date: string | null; dateNote: string | null; title: string; intro: string }[];
  cookingDays: { id: string; title: string; orderBy: string }[];
  items: { id: string; title: string }[];
  party: boolean;
}
const season = (id: string) => `/api/growth/seasons/${encodeURIComponent(id)}`;
export const seasonService = {
  list: () => apiClient.get<{ platformOn: boolean; items: Season[] }>("/api/growth/seasons"),
  options: () => apiClient.get<SeasonOptions>("/api/growth/seasons/options"),
  get: (id: string) => apiClient.get<Season>(season(id)),
  save: (input: SeasonInput, id?: string) => (id ? apiClient.put<Season>(season(id), input) : apiClient.post<Season>("/api/growth/seasons", input)),
  publish: (id: string) => apiClient.post<Season>(`${season(id)}/publish`, {}),
  end: (id: string) => apiClient.post<Season>(`${season(id)}/end`, {}),
};
