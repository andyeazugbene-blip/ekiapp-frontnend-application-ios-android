/**
 * Promo service for buyer promo code validation.
 */
import { apiClient } from "./api";

export interface PromoValidationResult {
  valid: boolean;
  discountAmount: number;
  code: string;
  type: "PERCENTAGE" | "FIXED_AMOUNT";
  value: number;
  vendorId: string;
  storeSlug: string;
}

/** One basket line, in the store's minor units, so a product-scoped code is checked against the right items. */
export interface PromoLine {
  productId: string;
  amount: number;
  quantity: number;
}

export const promoService = {
  async validatePromo(code: string, orderAmount: number, vendorId?: string, storeSlug?: string, items?: PromoLine[]): Promise<PromoValidationResult> {
    const res = await apiClient.post<PromoValidationResult | { promo: PromoValidationResult }>("/api/promo-codes/validate", {
      code,
      orderAmount,
      vendorId,
      storeSlug,
      items,
    });
    return "promo" in res ? res.promo : res;
  },
};
