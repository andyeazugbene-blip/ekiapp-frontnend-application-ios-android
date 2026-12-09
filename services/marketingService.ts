/**
 * Marketing service for vendor promotional actions.
 */
import { apiClient } from "./api";
import { messageService } from "./messageService";

export type DiscountAudience = "all" | "repeat" | "new" | "country";
export type DiscountKind = "percentage" | "fixed_amount";

export interface DiscountInput {
  productIds: string[];
  audience: DiscountAudience;
  audienceCountry?: string;
  kind: DiscountKind;
  value: number;
  code?: string;
  startsAt?: string;
  endsAt?: string;
}

export interface Discount extends DiscountInput {
  id: string;
  code?: string;
  shareUrl?: string;
  createdAt: string;
}

export interface BundleInput {
  name: string;
  productIds: string[];
  bundlePrice: number;
  currency: string;
  /** Optional — how many bundle units can ever be sold. Unset means unlimited. */
  quantityAvailable?: number | null;
}

export interface Bundle extends BundleInput {
  id: string;
  bundlePriceMinor: number;
  regularPriceMinor: number;
  isActive: boolean;
  shareUrl?: string;
  createdAt: string;
  quantityAvailable: number | null;
  quantitySold: number;
  /** Whether buyers can see it on the storefront now, and if not, why. Older servers don't send it. */
  storefront?: { live: boolean; reason: string | null; audience: "demo" | "real" };
}

export type FlashSaleStatus = "UPCOMING" | "ACTIVE" | "EXPIRED" | "INACTIVE";

export interface FlashSaleInput {
  productId: string;
  salePrice: number;
  currency: string;
  startsAt: string;
  endsAt: string;
}

export interface FlashSale extends FlashSaleInput {
  id: string;
  salePriceMinor: number;
  regularPriceMinor: number;
  isActive: boolean;
  status: FlashSaleStatus;
  shareUrl?: string;
  createdAt: string;
}

export type OfferAudience =
  | "all_buyers"
  | "last_30_days"
  | "repeat_buyers"
  | "inactive_buyers"
  | "bought_specific_product"
  | "first_time_buyers"
  | "top_customers"
  | "specific_buyer";

export interface OfferInput {
  audience: OfferAudience;
  buyerId?: string;
  message: string;
  productId?: string;
  productIds?: string[];
  expiresAt?: string;
}

/** A live deal as the server lists it. Older codes made before bundles and
 * flash sales were their own records carry only the code, value and store. */
interface PublicDealBase {
  id: string;
  vendorId: string;
  storeName: string;
  storeSlug?: string;
  code: string;
  type: string;
  value: number;
  currency?: string;
  shareUrl?: string;
}

export interface PublicBundleDeal extends PublicDealBase {
  kind?: "bundle";
  name?: string;
  productIds: string[];
  bundlePriceMinor?: number;
  regularPriceMinor?: number;
  quantityAvailable?: number | null;
  items?: { productId: string; title: string; priceMinor: number; currency: string; image: string | null }[];
}

export interface PublicFlashDeal extends PublicDealBase {
  kind?: "flash";
  productId: string;
  productTitle?: string;
  image?: string | null;
  salePriceMinor?: number;
  regularPriceMinor?: number;
  startsAt?: string;
  endsAt: string | null;
}

export interface PublicDeals {
  bundles: PublicBundleDeal[];
  flashSales: PublicFlashDeal[];
}

/** Why a buyer in the audience isn't sent the offer. Matches the server's reasons. */
export type OfferExclusionReason = "no_marketing_consent" | "account_suspended" | "account_closed" | "test_account_boundary";

export const OFFER_EXCLUSION_LABELS: Record<OfferExclusionReason, string> = {
  no_marketing_consent: "haven't agreed to marketing messages",
  account_suspended: "account suspended",
  account_closed: "account closed",
  test_account_boundary: "demo/real account mismatch",
};

/** Who an offer will reach, worked out by the server from every buyer in the store. */
export interface OfferAudienceBreakdown {
  audience: OfferAudience;
  /** Buyers who match the audience. */
  segmentTotal: number;
  /** Buyers the offer can go to. */
  eligible: number;
  excluded: Partial<Record<OfferExclusionReason, number>>;
}

export interface OfferDelivery extends OfferAudienceBreakdown {
  sent: number;
  alreadySent: number;
  failed: number;
}

export interface Offer {
  id: string;
  audience: OfferAudience;
  delivery?: OfferDelivery;
  buyerId?: string;
  message: string;
  shareUrl?: string;
  createdAt: string;
}

function generatePromoCode(prefix = "EKI"): string {
  const date = new Date();
  return `${prefix}${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}${Math.random()
    .toString(36)
    .slice(2, 6)
    .toUpperCase()}`;
}

function toIsoDateOrThrow(value?: string): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;

  const slashMatch = trimmed.match(/^(\d{2})\/(\d{2})\/(\d{2}|\d{4})$/);
  if (slashMatch) {
    const day = Number(slashMatch[1]);
    const month = Number(slashMatch[2]);
    const year = Number(slashMatch[3].length === 2 ? `20${slashMatch[3]}` : slashMatch[3]);
    const parsed = new Date(Date.UTC(year, month - 1, day));
    if (
      parsed.getUTCFullYear() !== year ||
      parsed.getUTCMonth() !== month - 1 ||
      parsed.getUTCDate() !== day
    ) {
      throw new Error("Use a valid start and end date.");
    }
    return parsed.toISOString();
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error("Use a valid start and end date.");
  }

  return parsed.toISOString();
}

function normalizeBundle(raw: any): Bundle {
  return {
    id: String(raw?.id ?? ""),
    name: typeof raw?.name === "string" ? raw.name : "",
    productIds: Array.isArray(raw?.items)
      ? raw.items.map((item: any) => String(item?.productId ?? item?.product?.id ?? "")).filter(Boolean)
      : [],
    bundlePriceMinor: Number(raw?.bundlePriceMinor ?? 0),
    bundlePrice: Number(raw?.bundlePriceMinor ?? 0) / 100,
    regularPriceMinor: Number(raw?.regularPriceMinor ?? 0),
    currency: typeof raw?.currency === "string" ? raw.currency : "",
    isActive: raw?.isActive !== false,
    shareUrl: typeof raw?.shareUrl === "string" ? raw.shareUrl : undefined,
    createdAt: raw?.createdAt ?? new Date().toISOString(),
    quantityAvailable: typeof raw?.quantityAvailable === "number" ? raw.quantityAvailable : null,
    quantitySold: typeof raw?.quantitySold === "number" ? raw.quantitySold : 0,
    storefront:
      raw?.storefront && typeof raw.storefront.live === "boolean"
        ? { live: raw.storefront.live, reason: typeof raw.storefront.reason === "string" ? raw.storefront.reason : null, audience: raw.storefront.audience === "demo" ? "demo" : "real" }
        : undefined,
  };
}

function normalizeFlashSale(raw: any): FlashSale {
  const status: FlashSaleStatus =
    raw?.status === "UPCOMING" || raw?.status === "ACTIVE" || raw?.status === "EXPIRED" || raw?.status === "INACTIVE"
      ? raw.status
      : "ACTIVE";
  return {
    id: String(raw?.id ?? ""),
    productId: String(raw?.productId ?? ""),
    salePriceMinor: Number(raw?.salePriceMinor ?? 0),
    salePrice: Number(raw?.salePriceMinor ?? 0) / 100,
    regularPriceMinor: Number(raw?.regularPriceMinor ?? raw?.product?.priceInCents ?? 0),
    currency: typeof raw?.currency === "string" ? raw.currency : "",
    startsAt: raw?.startsAt instanceof Date ? raw.startsAt.toISOString() : String(raw?.startsAt ?? ""),
    endsAt: raw?.endsAt instanceof Date ? raw.endsAt.toISOString() : String(raw?.endsAt ?? ""),
    isActive: raw?.isActive !== false,
    status,
    shareUrl: typeof raw?.shareUrl === "string" ? raw.shareUrl : undefined,
    createdAt: raw?.createdAt ?? new Date().toISOString(),
  };
}

function normalizeDiscount(raw: any): Discount {
  const backendType = (raw?.type ?? "PERCENTAGE").toString().toUpperCase();
  const kind: DiscountKind = backendType === "FIXED_AMOUNT" ? "fixed_amount" : "percentage";
  const value = kind === "fixed_amount" ? Number(raw?.value ?? 0) / 100 : Number(raw?.value ?? 0);

  return {
    id: String(raw?.id ?? raw?.code ?? ""),
    code: typeof raw?.code === "string" ? raw.code : undefined,
    productIds: Array.isArray(raw?.productIds) ? raw.productIds.filter((item: unknown): item is string => typeof item === "string") : [],
    audience:
      raw?.audience === "repeat" || raw?.audience === "new" || raw?.audience === "country"
        ? raw.audience
        : "all",
    audienceCountry: typeof raw?.audienceCountry === "string" ? raw.audienceCountry : undefined,
    kind,
    value,
    startsAt: raw?.validFrom ?? undefined,
    endsAt: raw?.validUntil ?? undefined,
    createdAt: raw?.createdAt ?? new Date().toISOString(),
    shareUrl: typeof raw?.shareUrl === "string" ? raw.shareUrl : undefined,
  };
}

export const marketingService = {
  async createDiscount(input: DiscountInput): Promise<Discount> {
    const code = (input.code ?? generatePromoCode()).trim().toUpperCase();
    const payload = {
      code,
      type: input.kind === "fixed_amount" ? "FIXED_AMOUNT" : "PERCENTAGE",
      value: input.kind === "fixed_amount" ? Math.round(input.value * 100) : Math.round(input.value),
      productIds: input.productIds,
      audience: input.audience,
      audienceCountry: input.audienceCountry,
      validFrom: toIsoDateOrThrow(input.startsAt),
      validUntil: toIsoDateOrThrow(input.endsAt),
    };

    const res = await apiClient.post<{ promoCode?: any }>("/api/promo-codes/me", payload);
    return normalizeDiscount(res.promoCode ?? payload);
  },

  async listDiscounts(): Promise<Discount[]> {
    const res = await apiClient.get<{ promoCodes?: any[] }>("/api/promo-codes/me");
    return (res.promoCodes ?? []).map(normalizeDiscount);
  },

  async createBundle(input: BundleInput): Promise<Bundle> {
    const res = await apiClient.post<{ bundle: any }>("/api/bundles/me", {
      name: input.name,
      productIds: input.productIds,
      bundlePriceMinor: Math.round(input.bundlePrice * 100),
      currency: input.currency,
      quantityAvailable: input.quantityAvailable ?? null,
    });
    return normalizeBundle(res.bundle);
  },

  async listBundles(): Promise<Bundle[]> {
    const res = await apiClient.get<{ items?: any[] }>("/api/bundles/me");
    return (res.items ?? []).map(normalizeBundle);
  },

  async deleteBundle(id: string): Promise<void> {
    await apiClient.delete(`/api/bundles/me/${id}`);
  },

  async createFlashSale(input: FlashSaleInput): Promise<FlashSale> {
    const res = await apiClient.post<{ flashSale: any }>("/api/flash-sales/me", {
      productId: input.productId,
      salePriceMinor: Math.round(input.salePrice * 100),
      currency: input.currency,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
    });
    return normalizeFlashSale(res.flashSale);
  },

  async listFlashSales(): Promise<FlashSale[]> {
    const res = await apiClient.get<{ items?: any[] }>("/api/flash-sales/me");
    return (res.items ?? []).map(normalizeFlashSale);
  },

  async deleteFlashSale(id: string): Promise<void> {
    await apiClient.delete(`/api/flash-sales/me/${id}`);
  },

  async sendOffer(input: OfferInput): Promise<Offer> {
    const message = input.message.trim();
    if (!message) {
      throw new Error("Write a message before sending an offer.");
    }

    if (input.audience === "specific_buyer" && !input.buyerId) {
      throw new Error("Choose a buyer before sending this offer.");
    }
    if (input.audience === "bought_specific_product" && !input.productId) {
      throw new Error("Choose a product before sending this offer.");
    }

    // The server picks the recipients from the store's whole buyer list,
    // with the same rules Buyer Insights uses, and leaves out anyone who
    // hasn't agreed to marketing messages.
    const delivery = await apiClient.post<OfferDelivery>("/api/vendors/me/offers", {
      audience: input.audience,
      buyerId: input.buyerId,
      productId: input.productId,
      message,
    });

    return {
      id: `offer_${Date.now()}`,
      audience: input.audience,
      buyerId: input.buyerId,
      message,
      delivery,
      createdAt: new Date().toISOString(),
    };
  },

  async previewOfferAudience(input: Pick<OfferInput, "audience" | "buyerId" | "productId">): Promise<OfferAudienceBreakdown> {
    const params = new URLSearchParams({ audience: input.audience });
    if (input.buyerId) params.set("buyerId", input.buyerId);
    if (input.productId) params.set("productId", input.productId);
    return apiClient.get<OfferAudienceBreakdown>(`/api/vendors/me/offers/audience?${params.toString()}`);
  },

  async listOffers(): Promise<Offer[]> {
    return [];
  },

  async deleteDiscount(id: string): Promise<void> {
    await apiClient.delete(`/api/promo-codes/me/${id}`);
  },

  async getPublicDeals(): Promise<PublicDeals> {
    const deals = await apiClient.get<Partial<PublicDeals>>("/api/promo-codes/deals");
    return { bundles: deals.bundles ?? [], flashSales: deals.flashSales ?? [] };
  },
};
