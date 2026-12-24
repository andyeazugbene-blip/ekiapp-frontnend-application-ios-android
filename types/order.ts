import { CartItem } from "./product";

export type OrderStatus =
  | "pending"
  | "paid"
  | "confirmed"
  | "processing"
  | "dispatched"
  | "in_transit"
  | "delivered"
  | "completed"
  | "disputed"
  | "cancelled"
  | "refunded";

export type PaymentStatus = "pending" | "paid" | "failed" | "refunded";
export type EscrowType = "none" | "domestic_africa";
export type EscrowStatus =
  | "PENDING_PAYMENT"
  | "PAID_HELD"
  | "VENDOR_ACCEPTED"
  | "SHIPPED"
  | "DELIVERED"
  | "RELEASED"
  | "DISPUTED"
  | "REFUNDED"
  | "CANCELLED"
  | "UNKNOWN";

export type DeliveryCountry = "USA" | "UK" | "Canada" | "Germany" | "France" | "Netherlands";

export interface DeliveryDetails {
  recipientName: string;
  address: string;
  city: string;
  country: DeliveryCountry;
  postalCode: string;
  phone: string;
  estimatedDays: string;
  deliveryCost: number;
  totalWeight: number;
}

export interface OrderDisputeSummary {
  id: string;
  status: string;
  reason?: string;
  resolution?: string;
  refundAmount?: number;
  resolvedAt?: string;
}

/** When and where a meal order changes hands. Foodstuff orders have none. */
export interface OrderHandover {
  kind: "COLLECTION" | "LOCAL_DELIVERY" | "COURIER";
  label: string;
  date: string;
  when: string;
  address: string | null;
  /** The name of a collection point away from the kitchen. */
  place?: string | null;
  /** "Ada's group order", when people ordered together. */
  group?: string | null;
  note: string | null;
  ready: boolean;
  done: boolean;
  arrivedAt: string | null;
  missedAt: string | null;
  paidAfter: string | null;
  /** The latest parcel of an order sent by courier. */
  parcel?: { carrier: string; tracking: string | null; sentAt: string; problem: string | null; outcome: "WAIT" | "SEND_AGAIN" | "REPLACED" | "REFUND" | null; sent: number } | null;
  /** The courier this kitchen usually uses. */
  carrier?: string | null;
  /** Only the buyer gets these. */
  code?: string | null;
  canArrive?: boolean;
  canReceive?: boolean;
}

/** A new date the cook offered and the buyer still has to answer. */
export interface OrderDateChange { newWhen: string; answerBy: string; message: string | null }

/** The food is for someone else. The buyer gets `url`, a page to send them. The seller gets `recipientPhone` until it's handed over. */
export interface OrderGift { recipientName: string; fromName: string; note: string | null; url?: string; recipientPhone?: string | null }

/** What was agreed for one meal on the day it was ordered. */
export interface MealLineDetail {
  note: string | null;
  allergens: string[];
  mayContain: string[];
}

export interface OrderLine extends CartItem {
  meal?: MealLineDetail;
  /** What was in an ingredient kit when it was ordered, for one kit. */
  kit?: { title: string; quantity: number; size: string | null }[];
}

export interface Order {
  id: string;
  orderNumber: string;
  buyerId: string;
  buyerName: string;
  buyerAvatar?: string;
  renewal?: { id: string; cycleDate: string; status: string; stockConfirmedAt?: string | null } | null;
  vendorId: string;
  vendorName: string;
  items: OrderLine[];
  /** Set on food orders: how and when the buyer gets it. Lists have this without the full `handover`. */
  food?: { kind: "COLLECTION" | "LOCAL_DELIVERY"; day: string | null; from: string | null; to: string | null } | null;
  /** What was bought: foodstuffs, a meal, a quoted party or chef visit, or seats at an event. */
  side?: "FOODSTUFF" | "MEAL" | "BOOKING" | "EVENT";
  handover?: OrderHandover | null;
  dateChange?: OrderDateChange | null;
  gift?: OrderGift | null;
  subtotal: number;
  deliveryCost: number;
  total: number;
  currency: "GBP" | "USD" | "EUR" | "NGN" | "GHS" | "KES";
  status: OrderStatus;
  backendStatus?: string;
  paymentStatus: PaymentStatus;
  paymentProvider?: string;
  paymentReference?: string;
  escrowType?: EscrowType;
  escrowExpiresAt?: string;
  vendorConfirmedAt?: string;
  disputedAt?: string;
  autoReleasedAt?: string;
  platformFee?: number;
  /** A discount the seller paid for, such as the app welcome offer. Already taken off subtotal. */
  /** The kitchen a cook bought this for. */
  businessBuyer?: string | null;
  /** The part of the total a gift card paid. */
  giftCardPaid?: number;
  /** What the buyer paid. Less than the total when an Eki offer covered part of it. */
  paidAmount?: number;
  sellerDiscount?: { amount: number; label: string } | null;
  vendorEarnings?: number;
  deliveryDetails: DeliveryDetails;
  deliveryAddress?: string;
  dispute?: OrderDisputeSummary | null;
  paymentMethod?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
  deliveredAt?: string;
}

export interface Payout {
  id: string;
  vendorId: string;
  amount: number;
  currency: string;
  status: "paid" | "pending" | "processing" | "failed";
  orderId?: string;
  orderNumber?: string;
  createdAt: string;
}

export type PayoutMode = "per_order" | "weekly";

export interface VendorEarnings {
  totalEarnings: number;
  pendingPayout: number;
  availableBalance: number;
  availableBalanceNgn?: number;
  salesToday: number;
  salesTodayNgn: number;
  salesThisWeek: number;
  salesThisWeekNgn: number;
  salesThisMonth: number;
  salesThisMonthNgn: number;
  pendingPayoutNgn?: number;
  currency: string;
  localCurrency: string;
  localRate: number;
  payoutMode: PayoutMode;
  recentPayouts: Payout[];
}
