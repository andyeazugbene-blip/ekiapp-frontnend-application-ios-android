/** Offers a cook puts on their own meals (handbook M11). */
import { apiClient } from "./api";

export type MealOfferKind = "PERCENT" | "AMOUNT" | "DELIVERY" | "BUNDLE" | "MORE";
export interface MealOffer {
  id: string;
  code: string;
  offer: string;
  covers: string;
  minimum: string | null;
  used: number;
  limit: number | null;
  until: string | null;
  state: "RUNNING" | "USED_UP" | "ENDED";
  shareUrl: string;
}
export interface MealOffersView { today: string; lastDay: string; currency: string; meals: { id: string; title: string }[]; offers: MealOffer[] }
export interface MealOfferInput {
  kind: MealOfferKind;
  value?: number;
  productIds: string[];
  minMeals?: number;
  minOrderMinor: number | null;
  maxUses: number;
  endsOn: string;
  code?: string;
}

const path = "/api/home-cook/me/meal-offers";
export const mealOfferService = {
  list: () => apiClient.get<MealOffersView>(path),
  create: (input: MealOfferInput) => apiClient.post<MealOffersView>(path, input),
  end: (id: string) => apiClient.post<MealOffersView>(`${path}/${encodeURIComponent(id)}/end`, {}),
};
