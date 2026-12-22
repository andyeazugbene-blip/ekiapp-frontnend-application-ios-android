import { apiClient } from "./api/client";

/** Handbook, app download incentive: bring a web order into the app (AD04 to AD06), and the welcome offer. */
export interface WebOrderPreview {
  storeName: string;
  title: string;
  fulfilOn: string | null;
  sentTo: string;
}

export interface SavedWebOrders {
  orders: { id: string; orderNumber: string }[];
  following: string[];
  offers: { vendorId: string; storeName: string; offer: string; expiresAt: string }[];
}

export interface WelcomeOffer {
  vendorId: string;
  storeName: string;
  storeSlug: string;
  offer: string;
  terms: { kind: "PERCENT" | "FIXED"; percent: number | null; fixedMinor: number | null; capMinor: number | null; currency: string };
  expiresAt: string;
}

export interface SellerWelcomeOffer {
  platformOn: boolean;
  enabled: boolean;
  kind: "PERCENT" | "FIXED";
  percent: number;
  fixedMinor: number | null;
  capMinor: number | null;
  currency: string;
  days: number;
  thisMonth: { webBuyers: number; savedToApp: number; used: number };
}

/** The offer on an amount in minor units, worked out as the server does. */
export function welcomeOff(terms: WelcomeOffer["terms"], baseMinor: number): number {
  const base = Math.max(0, Math.floor(baseMinor));
  const raw = terms.kind === "FIXED" ? terms.fixedMinor ?? 0 : Math.round((base * (terms.percent ?? 0)) / 100);
  const capped = terms.kind !== "FIXED" && terms.capMinor ? Math.min(raw, terms.capMinor) : raw;
  return Math.max(0, Math.min(capped, base));
}

export const webOrderService = {
  preview: (token: string) => apiClient.get<WebOrderPreview>(`/api/web-orders/preview?t=${encodeURIComponent(token)}`, { skipAuth: true }),
  sendCode: (input: { token?: string; email?: string }) => apiClient.post<{ sentTo: string }>("/api/web-orders/code", input, { skipAuth: true }),
  save: () => apiClient.post<SavedWebOrders>("/api/web-orders/save"),
  offers: () => apiClient.get<{ items: WelcomeOffer[] }>("/api/web-orders/welcome-offers"),
  /** A short-lived pass for web pages the app opens, so an order there counts as placed in the app. */
  handoff: () => apiClient.post<{ token: string }>("/api/web-orders/handoff"),
  seller: () => apiClient.get<SellerWelcomeOffer>("/api/growth/app-welcome"),
  updateSeller: (input: { enabled: boolean; kind: "PERCENT" | "FIXED"; percent?: number; fixedMinor?: number | null; capMinor?: number | null }) =>
    apiClient.put<SellerWelcomeOffer>("/api/growth/app-welcome", input),
};

/** The one seller-paid discount the app checkout takes off for a store: welcome offer, loyalty reward or first-order offer. */
export interface StoreDiscount {
  vendorId: string;
  label: string;
  terms: WelcomeOffer["terms"];
  expiresAt: string;
  /** When set, only these items count, and only once they reach the minimum. */
  productIds?: string[];
  minOrderMinor?: number | null;
}

/** What a store's discount takes off its items in the basket. The server works it out again. */
export function storeDiscountOff(offer: StoreDiscount, lines: { productId: string; minor: number }[]): number {
  const base = lines.filter((line) => !offer.productIds?.length || offer.productIds.includes(line.productId)).reduce((sum, line) => sum + line.minor, 0);
  return offer.minOrderMinor && base < offer.minOrderMinor ? 0 : welcomeOff(offer.terms, base);
}

export interface LoyaltyCard {
  vendorId: string;
  storeName: string;
  storeSlug: string;
  stamps: number;
  needed: number;
  reward: string;
  minimum: string | null;
  rewardDays: number;
  open: { offer: string; expiresAt: string } | null;
}

export interface SellerLoyalty {
  platformOn: boolean;
  created: boolean;
  enabled: boolean;
  stampsNeeded: number;
  minOrderMinor: number | null;
  kind: "PERCENT" | "FIXED";
  percent: number;
  fixedMinor: number | null;
  capMinor: number | null;
  rewardDays: number;
  startedAt: string | null;
  currency: string;
  stats: { collecting: number; givenThisMonth: number; usedThisMonth: number };
}

export const loyaltyService = {
  discounts: (vendorIds: string[]) => apiClient.get<{ items: StoreDiscount[]; giftsOn?: boolean }>(`/api/web-orders/discounts?vendorIds=${vendorIds.map(encodeURIComponent).join(",")}`),
  mine: () => apiClient.get<{ items: LoyaltyCard[] }>("/api/loyalty/mine"),
  forStore: (slug: string) => apiClient.get<{ card: LoyaltyCard | null }>(`/api/loyalty/store/${encodeURIComponent(slug)}`),
  seller: () => apiClient.get<SellerLoyalty>("/api/growth/loyalty"),
  updateSeller: (input: { enabled: boolean; stampsNeeded: number; minOrderMinor: number | null; kind: "PERCENT" | "FIXED"; percent?: number; fixedMinor?: number | null; capMinor?: number | null; rewardDays: number }) =>
    apiClient.put<SellerLoyalty>("/api/growth/loyalty", input),
};

/** Handbook AD09: hours the seller's app followers can order a new cooking day before the web link opens. */
export interface SellerEarlyAccess { platformOn: boolean; hours: number; choices: number[]; followers: number }

export const earlyAccessService = {
  seller: () => apiClient.get<SellerEarlyAccess>("/api/growth/early-access"),
  update: (hours: number) => apiClient.put<SellerEarlyAccess>("/api/growth/early-access", { hours }),
};
