/** Sending chilled and frozen meals by courier. The server decides dates, prices and refunds. */
import { apiClient } from "./api";

export interface CourierRules {
  packaging: string[];
  carrier: string;
  /** 0 Sunday to 6 Saturday. */
  sendDays: number[];
  transitDays: number;
  cutoffDays: number;
  cutoffTime: string;
  /** Empty: the whole country. */
  postcodes: string[];
  notPostcodes: string[];
  perKgInCents: number;
  packagingFeeInCents: number;
  minOrderInCents: number;
  maxGrams: number;
}
export interface CourierSettings extends CourierRules {
  allowed: boolean;
  reason: string | null;
  active: boolean;
  feeInCents: number | null;
  currency: string;
  meals: { id: string; title: string; status: string; storage: string | null; courierGrams: number | null; canSend: boolean }[];
}
export type ParcelProblem = "LATE" | "LOST" | "DAMAGED" | "WARM" | "RETURNED";

const BASE = "/api/home-cook/me";
const at = (id: string) => encodeURIComponent(id);

export const courierService = {
  get: () => apiClient.get<CourierSettings>(`${BASE}/courier`),
  save: (input: CourierRules & { active: true; safe: boolean; feeInCents: number; meals: { id: string; courierGrams: number | null }[] }) => apiClient.put<CourierSettings>(`${BASE}/courier`, input),
  stop: () => apiClient.put<CourierSettings>(`${BASE}/courier`, { active: false }),
  send: (orderId: string, input: { carrier: string; tracking: string | null; packedCold: boolean; packedTemp: number | null }) => apiClient.post<{ arriveOn: string }>(`${BASE}/orders/${at(orderId)}/parcel`, input),
  problem: (orderId: string, input: { problem: ParcelProblem; note: string | null; next: "WAIT" | "SEND_AGAIN" | "REFUND" }) => apiClient.post<{ next: string }>(`${BASE}/orders/${at(orderId)}/parcel-problem`, input),
};
