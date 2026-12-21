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
