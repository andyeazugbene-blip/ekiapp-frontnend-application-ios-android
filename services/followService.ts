/**
 * Stores the signed-in buyer follows. Following saves the store to the
 * account; it isn't permission for the store to send marketing.
 */
import { apiClient } from "./api";

export interface FollowedStore {
  vendorId: string;
  storeName: string;
  storeSlug: string;
  avatar: string | null;
  coverImage: string | null;
  city: string | null;
  country: string | null;
  followedAt: string;
  /** Sells home cooked food. Missing from older servers. */
  kitchen?: boolean;
}

export const followService = {
  async list(): Promise<FollowedStore[]> {
    const response = await apiClient.get<{ items?: FollowedStore[] }>("/api/follows");
    return response.items ?? [];
  },

  status(vendorId: string): Promise<{ following: boolean; available: boolean }> {
    return apiClient.get(`/api/follows/${encodeURIComponent(vendorId)}`);
  },

  follow(vendorId: string): Promise<{ following: boolean }> {
    return apiClient.put(`/api/follows/${encodeURIComponent(vendorId)}`);
  },

  unfollow(vendorId: string): Promise<{ following: boolean }> {
    return apiClient.delete(`/api/follows/${encodeURIComponent(vendorId)}`);
  },
};

export interface UpcomingFromKitchen { key: string; kind: "COOKING_DAY" | "STALL" | "EVENT" | "TOGETHER"; storeName: string; image: string | null; title: string; date: string; note: string | null; path: string }
export interface OrderAgain { mealId: string; title: string; image: string | null; storeName: string; path: string }
export interface FollowedKitchen { vendorId: string; storeName: string; image: string | null }
export interface YourKitchens { on: boolean; following: number; kitchens?: FollowedKitchen[]; upcoming: UpcomingFromKitchen[]; again: OrderAgain[] }

/** What the kitchens this buyer follows are doing next, and meals they had before. */
export const getYourKitchens = (): Promise<YourKitchens> => apiClient.get("/api/follows/kitchens");
