/** Membership trial and free allowance (Home Cook handbook, section 10). */
import { apiClient } from "./api";

export type ListingKind = "FOODSTUFF" | "MEAL" | "CHEF_PACKAGE" | "EXPERIENCE";
export const LISTING_KIND: Record<ListingKind, string> = { FOODSTUFF: "Foodstuff", MEAL: "Meal", CHEF_PACKAGE: "Chef package", EXPERIENCE: "Dining event" };

export interface MembershipStatus {
  kind: "MEMBER" | "TRIAL" | "FREE";
  planName: string;
  canStartTrial: boolean;
  trialDays: number;
  trial: { startedAt: string; endsAt: string; endedAt: string | null; daysLeft: number; endingSoon: boolean; pausedCount: number; keepChosen: boolean } | null;
  listings: { used: number; limit: number; freeLimit: number };
  cookingDays: { used: number; limit: number; freeLimit: number };
  keep: { limit: number; willPause: number; items: { id: string; title: string; kind: ListingKind; sales: number; kept: boolean }[] };
  paused: { id: string; title: string; kind: ListingKind; ready: boolean; why: string | null }[];
  firstOrder: { id: string; orderNumber: string } | null;
  results: { orders: number; liveListings: number; followers: number };
}

const BASE = "/api/subscriptions/membership";

export const membershipService = {
  status: () => apiClient.get<MembershipStatus>(BASE),
  startTrial: () => apiClient.post<MembershipStatus>(`${BASE}/trial`, {}),
  keep: (ids: string[]) => apiClient.put<MembershipStatus>(`${BASE}/keep`, { ids }),
  /** Takes one live listing off sale, to make room for another. */
  swapOut: (id: string) => apiClient.post<MembershipStatus>(`${BASE}/swap`, { id }),
  restore: () => apiClient.post<{ restored: number; left: number; status: MembershipStatus }>(`${BASE}/restore`, {}),
};
