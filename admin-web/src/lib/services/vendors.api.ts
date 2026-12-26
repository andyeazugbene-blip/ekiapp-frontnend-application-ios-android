import { apiClient } from "../api";
import { Vendor, VendorStatus, VendorStripeStatus } from "@/types";

function centsToUnit(value: unknown): number {
  return typeof value === "number" ? value / 100 : 0;
}

function normalizeVendor(raw: any): Vendor {
  const verification = (raw.verificationStatus ?? "PENDING").toString().toUpperCase();
  const verificationStatus = verification === "VERIFIED" ? "verified" : verification === "REJECTED" ? "rejected" : "pending_docs";
  const adminStatus: VendorStatus = raw.isSuspended ? "suspended" : verificationStatus === "verified" ? "active" : "pending";

  return {
    id: raw.id,
    storeName: raw.storeName ?? "",
    storeSlug: raw.storeSlug,
    ownerName: raw.ownerName ?? raw.user?.name ?? "",
    email: raw.contactEmail ?? raw.user?.email ?? "",
    phone: raw.contactPhone ?? "",
    country: raw.country ?? "",
    city: raw.city ?? "",
    rating: raw.rating ?? 0,
    totalProducts: raw.totalProducts ?? raw._count?.products ?? 0,
    totalOrders: raw.orderCount ?? raw.totalOrders ?? raw._count?.orderItems ?? 0,
    totalRevenue: centsToUnit(raw.totalRevenue),
    joinedAt: raw.joinedAt ?? raw.createdAt ?? "",
    coverImage: raw.coverImage,
    avatar: raw.avatar,
    verificationStatus,
    adminStatus,
    subscriptionPlan: (raw.subscriptionPlan ?? "free").toString().toLowerCase(),
    subscriptionStatus: (raw.subscriptionStatus ?? "active").toString().toLowerCase(),
    description: raw.description,
    isSuspended: raw.isSuspended ?? false,
  };
}

function toAdminVendorStatus(status?: VendorStatus | string): string | undefined {
  if (!status || status === "suspended") return undefined;
  if (status === "active") return "VERIFIED";
  if (status === "pending") return "PENDING";
  return String(status).toUpperCase();
}

export interface MembershipOffer {
  id: string; text: string; kind: "FREE_MONTHS" | "PERCENT" | "AMOUNT"; status: "PENDING" | "ACTIVE" | "UNSURE" | "ENDED" | "STOPPED" | "FAILED"; channel: "FREE_TIME" | "CARD";
  monthlyPrice: string | null; startsAt: string | null; endsAt: string | null; claimBy: string | null; createdAt: string; reason: string; createdBy: string;
  stoppedAt: string | null; stoppedBy: string | null; stopReason: string | null; canStop: boolean;
}
export interface MembershipOffers {
  billing: "CARD" | "GIVEN" | "NONE"; everyoneOnPaid: boolean; plan: { name: string; priceMinor: number; currency: string } | null; offers: MembershipOffer[];
}
export interface MembershipOfferInput { kind: MembershipOffer["kind"]; value: number; months?: number | null; claimDays?: number; requestKey: string }

export interface VendorMembership {
  trial: { startedAt: string; endsAt: string; endedAt: string | null; source: string; extendedDays: number; pausedCount: number; keepChosenAt: string | null } | null;
  pausedListings: number;
}

export const vendorsAPI = {
  async getVendors(params?: { status?: VendorStatus; search?: string; limit?: number }): Promise<Vendor[]> {
    const query = new URLSearchParams();
    const backendStatus = toAdminVendorStatus(params?.status);
    if (backendStatus) query.set("status", backendStatus);
    query.set("limit", String(params?.limit ?? 100));
    const res = await apiClient.get<any>(`/admin/vendors?${query.toString()}`);
    let vendors = (res.items ?? res.vendors ?? []).map(normalizeVendor);
    if (params?.status === "suspended") {
      vendors = vendors.filter((vendor: Vendor) => vendor.adminStatus === "suspended");
    }
    if (params?.search) {
      const search = params.search.toLowerCase();
      vendors = vendors.filter(
        (vendor: Vendor) =>
          vendor.storeName.toLowerCase().includes(search) ||
          vendor.ownerName.toLowerCase().includes(search)
      );
    }
    return vendors;
  },

  /** Up to 100 stores the server finds for these words. */
  async findStores(words: string): Promise<Vendor[]> {
    const query = new URLSearchParams({ limit: "100" });
    if (words.trim()) query.set("q", words.trim());
    const res = await apiClient.get<any>(`/admin/vendors?${query.toString()}`);
    return (res.items ?? []).map(normalizeVendor);
  },

  async getVendor(vendorId: string): Promise<any> {
    const res = await apiClient.get<any>(`/admin/vendors/${vendorId}`);
    const raw = res.vendor ?? res;
    return {
      ...normalizeVendor(raw),
      products: raw.products ?? [],
      recentOrders: raw.recentOrders ?? [],
      avgRating: raw.avgRating ?? null,
      totalReviews: raw.totalReviews ?? 0,
      totalRevenue: raw.totalRevenue ?? 0,
      storeOrders: raw.storeOrders ?? 0,
      contactEmail: raw.contactEmail ?? raw.user?.email ?? "",
      createdAt: raw.createdAt ?? "",
    };
  },

  async preloadVendor(vendorId: string): Promise<void> {
    await apiClient.prefetch(`/admin/vendors/${vendorId}`);
  },

  async approveVendor(vendorId: string): Promise<void> {
    await apiClient.patch(`/admin/vendors/${vendorId}/approve`, {});
  },

  async rejectVendor(vendorId: string, reason?: string): Promise<void> {
    await apiClient.patch(`/admin/vendors/${vendorId}/reject`, { reason });
  },

  async suspendVendor(vendorId: string, twoFactorCode?: string): Promise<void> {
    await apiClient.patch(`/admin/vendors/${vendorId}/suspend`, {}, { twoFactorCode });
  },

  async unsuspendVendor(vendorId: string, twoFactorCode?: string): Promise<void> {
    await apiClient.patch(`/admin/vendors/${vendorId}/unsuspend`, {}, { twoFactorCode });
  },

  async membership(vendorId: string): Promise<VendorMembership> {
    return apiClient.get<VendorMembership>(`/admin/vendors/${vendorId}/membership`);
  },

  async extendTrial(vendorId: string, days: number, reason: string, twoFactorCode?: string): Promise<VendorMembership> {
    return apiClient.post<VendorMembership>(`/admin/vendors/${vendorId}/membership/trial`, { days, reason }, { twoFactorCode });
  },

  async endFreeTime(vendorId: string, reason: string, twoFactorCode?: string): Promise<VendorMembership> {
    return apiClient.post<VendorMembership>(`/admin/vendors/${vendorId}/membership/trial/end`, { reason }, { twoFactorCode });
  },

  async membershipOffers(vendorId: string): Promise<MembershipOffers> {
    return apiClient.get<MembershipOffers>(`/admin/vendors/${vendorId}/membership/offers`);
  },

  async giveMembershipOffer(vendorId: string, input: MembershipOfferInput, reason: string, twoFactorCode?: string): Promise<MembershipOffers> {
    return apiClient.post<MembershipOffers>(`/admin/vendors/${vendorId}/membership/offers`, { ...input, reason }, { twoFactorCode });
  },

  async stopMembershipOffer(vendorId: string, offerId: string, reason: string, twoFactorCode?: string): Promise<MembershipOffers> {
    return apiClient.post<MembershipOffers>(`/admin/vendors/${vendorId}/membership/offers/${offerId}/stop`, { reason }, { twoFactorCode });
  },

  async assignSellerPlan(vendorId: string, plan: string, reason: string): Promise<void> {
    await apiClient.patch(`/admin/vendors/${vendorId}/seller-plan`, { plan, reason });
  },

  async getVendorStats(): Promise<VendorStats> {
    return apiClient.get<VendorStats>("/admin/vendors/stats");
  },

  async updateVendor(vendorId: string, data: Record<string, string | null>): Promise<void> {
    await apiClient.patch(`/admin/vendors/${vendorId}`, data);
  },

  async bulkReject(vendorIds: string[], reason?: string): Promise<{ affected: number }> {
    return apiClient.post<{ affected: number }>("/admin/vendors/bulk-reject", { vendorIds, reason });
  },

  async bulkSuspend(vendorIds: string[], twoFactorCode?: string): Promise<{ affected: number }> {
    return apiClient.post<{ affected: number }>("/admin/vendors/bulk-suspend", { vendorIds }, { twoFactorCode });
  },

  async inviteVendor(email: string): Promise<{ email: string }> {
    return apiClient.post<{ email: string }>("/admin/vendors/invite", { email });
  },

  // ─── Markets — the additive multi-market layer. Vendor.country/currency
  // (above) stay the primary market; these are the vendor's other approved
  // markets, each independently resolving its own currency. ──────────────

  async getVendorMarkets(vendorId: string): Promise<VendorMarket[]> {
    const res = await apiClient.get<{ markets: any[] }>(`/admin/vendors/${vendorId}/markets`);
    return (res.markets ?? []).map(normalizeVendorMarket);
  },

  async addVendorMarket(vendorId: string, market: string, reason?: string, twoFactorCode?: string): Promise<VendorMarket> {
    const res = await apiClient.post<{ market: any }>(`/admin/vendors/${vendorId}/markets`, { market, reason }, { twoFactorCode });
    return normalizeVendorMarket(res.market);
  },

  async setVendorMarketEnabled(vendorId: string, marketCode: string, enabled: boolean, reason?: string, twoFactorCode?: string): Promise<VendorMarket> {
    const res = await apiClient.patch<{ market: any }>(`/admin/vendors/${vendorId}/markets/${marketCode}`, { enabled, reason }, { twoFactorCode });
    return normalizeVendorMarket(res.market);
  },

  async getStripeStatus(vendorId: string, refresh = false): Promise<VendorStripeStatus> {
    return apiClient.get<VendorStripeStatus>(`/admin/vendors/${vendorId}/stripe-status${refresh ? "?refresh=true" : ""}`, { bypassCache: true });
  },

  async sendStripeReminder(vendorId: string): Promise<void> {
    await apiClient.post(`/admin/vendors/${vendorId}/stripe-reminder`, {});
  },

  async removeVendorMarket(vendorId: string, marketCode: string, twoFactorCode?: string): Promise<void> {
    await apiClient.delete(`/admin/vendors/${vendorId}/markets/${marketCode}`, { twoFactorCode });
  },
};

export interface VendorMarket {
  marketCode: string;
  countryName: string;
  currency: string;
  enabled: boolean;
}

function normalizeVendorMarket(raw: any): VendorMarket {
  return {
    marketCode: String(raw?.marketCode ?? ""),
    countryName: String(raw?.countryName ?? ""),
    currency: String(raw?.currency ?? ""),
    enabled: raw?.enabled !== false,
  };
}

export interface VendorStats {
  total: number;
  active: number;
  pending: number;
  rejected: number;
  suspended: number;
  verified: number;
  unverified: number;
  withOrders: number;
  withoutOrders: number;
  avgRevenue: number;
  gmv: number;
}
