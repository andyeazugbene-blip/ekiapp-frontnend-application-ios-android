/** Membership trial and free allowance (Home Cook handbook, section 10). */
import { Linking } from "react-native";

import { apiClient } from "./api";

export type ListingKind = "FOODSTUFF" | "MEAL" | "CHEF_PACKAGE" | "EXPERIENCE";
export const LISTING_KIND: Record<ListingKind, string> = { FOODSTUFF: "Foodstuff", MEAL: "Meal", CHEF_PACKAGE: "Chef package", EXPERIENCE: "Dining event" };

export interface MembershipStatus {
  kind: "MEMBER" | "TRIAL" | "FREE";
  planName: string;
  /** False when Eki switched the membership on without a card. */
  paysByCard?: boolean;
  canStartTrial: boolean;
  trialDays: number;
  trial: { startedAt: string; endsAt: string; endedAt: string | null; daysLeft: number; endingSoon: boolean; pausedCount: number; keepChosen: boolean } | null;
  /** Free months or a discount from Eki. `waiting` means the seller hasn't used it yet. */
  offer?: { text: string; waiting: boolean; until: string | null } | null;
  listings: { used: number; limit: number; freeLimit: number };
  cookingDays: { used: number; limit: number; freeLimit: number };
  keep: { limit: number; willPause: number; items: { id: string; title: string; kind: ListingKind; sales: number; kept: boolean }[] };
  paused: { id: string; title: string; kind: ListingKind; ready: boolean; why: string | null }[];
  firstOrder: { id: string; orderNumber: string } | null;
  results: { orders: number; liveListings: number; followers: number };
}

const BASE = "/api/subscriptions/membership";

const BUSINESS_PORTAL_URL = "https://culinarytales.app/business-portal";
let opening = false;

/**
 * Opens the seller's own plans page in the browser, already signed in: the link works
 * once. If it can't be made, the Business Portal opens instead, where they sign in.
 */
export async function openPlansPage(): Promise<void> {
  if (opening) return;
  opening = true;
  try {
    let url = BUSINESS_PORTAL_URL;
    try {
      url = (await apiClient.post<{ url: string }>(`${BASE}/plans-link`, {})).url || url;
    } catch {
      // An older server, or no connection: the Business Portal shows its own message.
    }
    await Linking.openURL(url);
  } finally {
    opening = false;
  }
}

export const membershipService = {
  status: () => apiClient.get<MembershipStatus>(BASE),
  startTrial: () => apiClient.post<MembershipStatus>(`${BASE}/trial`, {}),
  keep: (ids: string[]) => apiClient.put<MembershipStatus>(`${BASE}/keep`, { ids }),
  /** Takes one live listing off sale, to make room for another. */
  swapOut: (id: string) => apiClient.post<MembershipStatus>(`${BASE}/swap`, { id }),
  restore: () => apiClient.post<{ restored: number; left: number; status: MembershipStatus }>(`${BASE}/restore`, {}),
};
