/**
 * What a cook does once orders are in: prepare, label, hand over, add orders
 * taken elsewhere, and change plans. The server decides every total and refund.
 */
import { apiClient } from "./api";

export type Fulfilment = "COLLECTION" | "LOCAL_DELIVERY" | "COURIER";
export interface PrepLine { productId: string; title: string; quantity: number; size: string; choices: { group: string; label: string }[]; allergens: string[]; note: string | null }
export interface PrepOrder {
  id: string;
  kind: "EKI" | "MANUAL";
  number: string;
  buyer: string;
  from: string;
  to: string;
  fulfilment: Fulfilment;
  address: string | null;
  /** A collection point or a group order this bag goes with. */
  place?: string | null;
  status: "TO_DO" | "READY" | "DONE";
  notes: string | null;
  lines: PrepLine[];
}
export interface PrepTotal {
  mealId: string;
  title: string;
  quantity: number;
  exact: { label: string; quantity: number }[];
  allergens: string[];
  notes: { number: string; buyer: string; note: string }[];
}
export interface Batch { mealId: string; code: string; madeOn: string; useBy: string | null; storage: string | null; heating: string | null }
export interface Prep {
  today: string;
  date: string;
  days: { date: string; orders: number }[];
  orders: PrepOrder[];
  unpaid: PrepOrder[];
  containers: number;
  totals: PrepTotal[];
  unpaidTotals: PrepTotal[];
  batches: Batch[];
  labels: { ready: number; missing: { mealId: string; title: string; problems: string[]; labels: number }[] };
  sheetsUrl: string;
}

export type OutsideState = "PAID_OUTSIDE" | "UNPAID" | "LINK_WAITING" | "TAP_WAITING" | "LINK_EXPIRED" | "PAID_ON_EKI" | "DONE" | "CANCELLED";
export interface OutsideOrder {
  id: string;
  reference: string;
  buyerName: string;
  buyerContact: string | null;
  date: string;
  from: string;
  to: string;
  fulfilment: Fulfilment;
  deliveryAddress: string | null;
  items: { title: string; quantity: number; totalInCents: number; note: string | null }[];
  subtotalInCents: number;
  deliveryFeeInCents: number;
  totalInCents: number;
  currency: string;
  state: OutsideState;
  paidHow: string | null;
  notes: string | null;
  orderId: string | null;
  payUrl: string | null;
}
export interface OutsideOrderInput {
  buyerName: string;
  buyerContact: string;
  items: { mealId: string; sizeId: string; optionIds: string[]; quantity: number; note: string }[];
  date: string;
  from: string;
  to: string;
  fulfilment: Fulfilment;
  deliveryAddress: string;
  deliveryFeeInCents: number;
  agreedPriceInCents: number | null;
  payment: "PAID_OUTSIDE" | "UNPAID" | "LINK";
  paidHow: string;
  notes: string;
  goOver: boolean;
}

export type ChangeReason = "UNWELL" | "EQUIPMENT" | "INGREDIENTS" | "EMERGENCY" | "TOO_BUSY" | "OTHER";
export interface ChangePreview {
  date: string;
  dayName: string;
  currency: string;
  wholeDay: boolean;
  orders: { id: string; orderNumber: string; buyer: string; items: string[]; time: string; totalInCents: number; paid: boolean; askedAlready: boolean }[];
  refundInCents: number;
  paidOrders: number;
  finished: number;
  manual: { id: string; reference: string; buyer: string; contact: string | null; items: string[]; time: string; payment: string }[];
}
export type ChangeOutcome = "WAITING" | "MOVED" | "REFUNDING" | "REFUNDED" | "RELEASED" | "FAILED";
export interface KitchenChange {
  id: string;
  kind: "CANCEL" | "MOVE";
  /** A seller's reason, or NOT_ENOUGH_ORDERS when Eki cancelled a day that missed its minimum. */
  reason: ChangeReason | "NOT_ENOUGH_ORDERS" | "NOT_ENOUGH_AT_POINT" | "STALL_OFF" | "PARCEL";
  createdAt: string;
  dayName: string;
  newWhen: string | null;
  answerBy: string | null;
  orders: { id: string; orderNumber: string; buyer: string; totalInCents: number; currency: string; outcome: ChangeOutcome }[];
}
export interface ChangeInput {
  kind: "CANCEL" | "MOVE";
  date?: string;
  orderIds?: string[];
  reason: ChangeReason;
  message: string;
  /** Every order that was on screen, so one that came in since stops the change. */
  seen: string[];
  newDate?: string;
  newFrom?: string;
  newTo?: string;
}

export type FoodProblem = "ILLNESS" | "ALLERGY" | "FOREIGN_OBJECT" | "UNDERCOOKED" | "STORAGE" | "OTHER";
export type BuyerAction =
  | { action: "ARRIVED" | "RECEIVED" | "ACCEPT_DATE" | "REFUND_ME" }
  | { action: "PROBLEM"; problem: { about: "NOT_RECEIVED" | "WRONG_ITEM" | "FOOD_SAFETY"; kind?: FoodProblem; mealId?: string; description: string } };

const BASE = "/api/home-cook/me";
const at = (id: string) => encodeURIComponent(id);

export const kitchenToolsService = {
  ready: (orderId: string) => apiClient.post<unknown>(`${BASE}/orders/${at(orderId)}/ready`, {}),
  handOver: (orderId: string, input: { code: string } | { withoutCode: true; note: string }) => apiClient.post<{ paidNow: boolean }>(`${BASE}/orders/${at(orderId)}/hand-over`, input),
  missed: (orderId: string) => apiClient.post<unknown>(`${BASE}/orders/${at(orderId)}/missed`, {}),
  prep: (date?: string) => apiClient.get<Prep>(`${BASE}/prep${date ? `?date=${at(date)}` : ""}`),
  saveBatch: (mealId: string, input: { date: string; code: string; madeOn: string; useBy: string | null; storage: string; heating: string }) => apiClient.put<Prep>(`${BASE}/meals/${at(mealId)}/batch`, input),
  outsideOrders: () => apiClient.get<{ items: OutsideOrder[]; outsideThisMonth: { orders: number; totalInCents: number; currency: string } }>(`${BASE}/outside-orders`),
  outsideOrder: (id: string) => apiClient.get<OutsideOrder>(`${BASE}/outside-orders/${at(id)}`),
  addOutsideOrder: (input: OutsideOrderInput) => apiClient.post<OutsideOrder>(`${BASE}/outside-orders`, input),
  updateOutsideOrder: (id: string, input: { action: "PAID" | "NEW_LINK" | "DONE" | "CANCEL"; paidHow?: string }) => apiClient.post<OutsideOrder>(`${BASE}/outside-orders/${at(id)}/actions`, input),
  previewChange: (target: { date: string } | { orderId: string } | { orderIds: string }) => apiClient.get<ChangePreview>(`${BASE}/changes/preview?${"date" in target ? `date=${at(target.date)}` : "orderIds" in target ? `orderIds=${at(target.orderIds)}` : `orderId=${at(target.orderId)}`}`),
  applyChange: (input: ChangeInput) => apiClient.post<KitchenChange>(`${BASE}/changes`, input),
  changes: () => apiClient.get<{ items: KitchenChange[] }>(`${BASE}/changes`),
  reportFood: (input: { mealId: string | null; date: string; kind: FoodProblem; description: string }) => apiClient.post<{ buyers: number; outsideBuyers: number }>(`${BASE}/food-reports`, input),
  /** From the buyer's own order. */
  buyerAction: (orderId: string, input: BuyerAction) => apiClient.post<unknown>(`/api/orders/${at(orderId)}/buyer-actions`, input),
};

export const reasonOf = (error: unknown, fallback: string): string => (error instanceof Error && error.message ? error.message : fallback);
