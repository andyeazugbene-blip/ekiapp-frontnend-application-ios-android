import { apiClient } from "./api";

/** How a basket can be paid inside its own country (Nigeria, Ghana), in minor units of that currency. */
export interface LocalPaymentOption {
  provider: "nomba" | "paystack";
  countryCode: "NG" | "GH";
  currency: "NGN" | "GHS";
  subtotal: number;
  delivery: number;
  total: number;
}

/** "returned": paid after the order had closed, so the money is going back. */
export type LocalPaymentState = "pending" | "success" | "failed" | "returned";

export interface LocalPaymentCheck {
  state: LocalPaymentState;
  orderId: string;
  /** The payment page, while it can still be paid. */
  payUrl: string | null;
}

const STATES: Record<string, LocalPaymentState> = { success: "success", failed: "failed", abandoned: "failed", returned: "returned" };

export const localPaymentService = {
  /** Null when this basket can't be paid locally, which is the normal answer outside Africa. */
  async option(country: string): Promise<LocalPaymentOption | null> {
    const res = await apiClient.get<{ option: LocalPaymentOption | null }>(`/api/local-payments/option?country=${encodeURIComponent(country)}`);
    return res.option ?? null;
  },

  /** Makes the order and its payment page. Nothing is made if the total on screen is no longer right. */
  async start(input: { deliveryAddress: string; deliveryCountry: string; expectedTotal: number }): Promise<{ reference: string; orderId: string }> {
    return apiClient.post<{ reference: string; orderId: string }>("/api/local-payments/initialize", input);
  },

  async check(reference: string): Promise<LocalPaymentCheck> {
    const res = await apiClient.get<{ status: string; orderId: string; payUrl?: string }>(`/api/local-payments/verify/${encodeURIComponent(reference)}`);
    return { state: STATES[res.status] ?? "pending", orderId: res.orderId, payUrl: res.payUrl ?? null };
  },
};
