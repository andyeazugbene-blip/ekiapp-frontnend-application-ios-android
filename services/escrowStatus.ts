import type { EscrowStatus, Order } from "../types/order";

export interface EscrowTimelineStep {
  key: string;
  label: string;
  caption: string;
  done: boolean;
  current: boolean;
}

function upper(value?: string | null): string {
  return typeof value === "string" ? value.toUpperCase() : "";
}

function toEscrowType(value?: string | null): "NONE" | "DOMESTIC_AFRICA" {
  return upper(value) === "DOMESTIC_AFRICA" ? "DOMESTIC_AFRICA" : "NONE";
}

function formatMoment(value?: string | null): string {
  if (!value) return "Pending";
  try {
    return new Date(value).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return value;
  }
}

function statusSet(order?: Partial<Order> | null): Set<string> {
  const statuses = new Set<string>();
  if (!order) return statuses;

  const raw = upper(order.backendStatus);
  const ui = upper(order.status);
  const dispute = upper(order.dispute?.status);

  if (raw) statuses.add(raw);
  if (ui) statuses.add(ui);
  if (dispute) statuses.add(dispute);
  if (order.disputedAt) statuses.add("DISPUTED");
  if (order.deliveredAt) statuses.add("DELIVERED");
  if (order.autoReleasedAt) statuses.add("AUTO_RELEASED");

  return statuses;
}

export function deriveEscrowStatus(order?: Partial<Order> | null): EscrowStatus {
  if (!order) return "UNKNOWN";

  const statuses = statusSet(order);
  const escrowType = toEscrowType(order.escrowType);
  const paymentStatus = upper(order.paymentStatus);

  if (statuses.has("REFUNDED") || statuses.has("RESOLVED_BUYER")) return "REFUNDED";
  if (statuses.has("DISPUTED") || statuses.has("OPEN")) return "DISPUTED";
  if (statuses.has("CANCELLED") || statuses.has("FAILED")) return "CANCELLED";
  if (statuses.has("AUTO_RELEASED") || statuses.has("COMPLETED") || statuses.has("RESOLVED_VENDOR") || statuses.has("RESOLVED_PARTIAL")) {
    return "RELEASED";
  }
  if (statuses.has("DELIVERED")) return "DELIVERED";
  if (statuses.has("DISPATCHED") || statuses.has("IN_TRANSIT")) return "SHIPPED";
  if (statuses.has("VENDOR_CONFIRMED") || statuses.has("CONFIRMED") || statuses.has("PROCESSING")) return "VENDOR_ACCEPTED";
  if (statuses.has("PAYMENT_SECURED")) return "PAID_HELD";

  if (escrowType === "DOMESTIC_AFRICA") {
    if (statuses.has("PAID") || paymentStatus === "PAID") return "PAID_HELD";
    if (statuses.has("PENDING") || paymentStatus === "PENDING") return "PENDING_PAYMENT";
    return "UNKNOWN";
  }

  if (statuses.has("REFUNDED")) return "REFUNDED";
  // Paid, and Eki still holds the money until the order is delivered.
  if (statuses.has("PAID") || paymentStatus === "PAID") return "PAID_HELD";
  if (statuses.has("PENDING") || paymentStatus === "PENDING") return "PENDING_PAYMENT";

  return "UNKNOWN";
}

export function getEscrowStatusLabel(status: EscrowStatus): string {
  switch (status) {
    case "PENDING_PAYMENT":
      return "Pending payment";
    case "PAID_HELD":
      return "Payment protected";
    case "VENDOR_ACCEPTED":
      return "Vendor accepted";
    case "SHIPPED":
      return "Shipped";
    case "DELIVERED":
      return "Delivered";
    case "RELEASED":
      return "Payment released";
    case "DISPUTED":
      return "Disputed";
    case "REFUNDED":
      return "Refunded";
    case "CANCELLED":
      return "Cancelled";
    default:
      return "Payment status unavailable";
  }
}

export function getEscrowStatusColor(status: EscrowStatus): string {
  switch (status) {
    case "PENDING_PAYMENT":
      return "#8A8F94";
    case "PAID_HELD":
      return "#0A6C52";
    case "VENDOR_ACCEPTED":
      return "#D97706";
    case "SHIPPED":
      return "#076B51";
    case "DELIVERED":
      return "#1D7A57";
    case "RELEASED":
      return "#076B51";
    case "DISPUTED":
      return "#FB6363";
    case "REFUNDED":
    case "CANCELLED":
      return "#B42318";
    default:
      return "#8A8F94";
  }
}

function stepIndex(status: EscrowStatus): number {
  switch (status) {
    case "PENDING_PAYMENT":
      return -1;
    case "PAID_HELD":
      return 0;
    case "VENDOR_ACCEPTED":
      return 1;
    case "SHIPPED":
      return 2;
    case "DELIVERED":
      return 3;
    case "RELEASED":
    case "REFUNDED":
      return 4;
    case "DISPUTED":
      return 2;
    default:
      return -1;
  }
}

const COMPANIES: Record<string, string> = { paystack: "Paystack", nomba: "Nomba", stripe: "Stripe", wallet: "Wallet", gift_card: "Gift card" };

/** Who took the payment. Empty when it isn't known. */
export function paymentCompany(order?: Partial<Order> | null): string {
  return COMPANIES[(order?.paymentProvider ?? "").toLowerCase()] ?? "";
}

/** What happened to the money, in words. */
export function paymentStatusText(order: Partial<Order>): string {
  if (order.paymentStatus === "refunded" || (order.food && order.status === "cancelled" && order.paymentStatus === "paid")) return "Refunded";
  if (order.paymentStatus === "paid") return "Paid";
  if (order.paymentStatus === "failed") return "Payment failed";
  return order.status === "cancelled" ? "Not paid" : "Not paid yet";
}

/** Where a food order stands, in food words. Null for everything else. */
export function foodStatusText(order?: Partial<Order> | null, forBuyer = false): string | null {
  if (!order?.food) return null;
  const collecting = order.food.kind === "COLLECTION";
  switch (order.status) {
    case "pending": return "Not paid";
    case "paid": return forBuyer ? "Waiting for the cook" : "New";
    case "confirmed":
    case "processing": return forBuyer ? "Confirmed" : "Accepted";
    case "dispatched":
    case "in_transit": return collecting ? "Ready for collection" : "On its way";
    case "delivered":
    case "completed": return collecting ? "Collected" : "Delivered";
    case "disputed": return "Problem reported";
    case "refunded": return "Refunded";
    default: return "Cancelled";
  }
}

export function getEscrowTimeline(order?: Partial<Order> | null, forSeller = false): EscrowTimelineStep[] {
  if (!order) return [];
  const s = upper(order.status);
  const bs = upper(order.backendStatus);
  const ps = upper(order.paymentStatus);
  const isEscrow = toEscrowType(order.escrowType) === "DOMESTIC_AFRICA";
  function has(v: string): boolean { return s === v || bs === v; }
  let ci = 0;

  // A closed order never went through the later steps, so they aren't shown as done.
  if (!order.handover && (has("REFUNDED") || has("CANCELLED") || has("FAILED"))) {
    const paid = has("REFUNDED") || ps === "SUCCEEDED" || ps === "PAID" || ps === "REFUNDED";
    const end = has("REFUNDED")
      ? { label: "Refunded", caption: "The money went back to the way it was paid" }
      : has("CANCELLED")
        ? { label: "Cancelled", caption: "" }
        : { label: "Payment failed", caption: "Nothing was charged" };
    return [
      ...(paid ? [{ key: "paid", label: "Paid", caption: formatMoment(order.createdAt), done: true, current: false }] : []),
      { key: "released", ...end, done: true, current: false },
    ];
  }

  if (isEscrow) {
    if (has("COMPLETED") || has("AUTO_RELEASED")) ci = 5;
    else if (has("DELIVERED")) ci = 4;
    else if (has("DISPATCHED") || has("IN_TRANSIT")) ci = 3;
    else if (has("VENDOR_CONFIRMED") || has("CONFIRMED") || has("PROCESSING")) ci = 2;
    else if (has("PAYMENT_SECURED") || has("PAID") || ps === "SUCCEEDED") ci = 1;
    const rc = order?.autoReleasedAt ? `Auto-released ${formatMoment(order.autoReleasedAt)}`
      : order?.deliveredAt ? `Released after confirmation ${formatMoment(order.deliveredAt)}` : "Protected until confirmation";
    const sts = [
      { key: "paid", label: "Payment secured", caption: formatMoment(order.createdAt) },
      { key: "accepted", label: "Vendor accepted", caption: order?.vendorConfirmedAt ? formatMoment(order.vendorConfirmedAt) : "Waiting for vendor" },
      { key: "shipped", label: "Shipped", caption: ci > 2 ? "" : "Waiting for dispatch" },
      { key: "delivered", label: "Delivered", caption: order?.deliveredAt ? formatMoment(order.deliveredAt) : "Awaiting confirmation" },
      { key: "released", label: "Released", caption: rc },
    ];
    return sts.map((st, i) => ({ ...st, done: i < ci, current: i === ci }));
  }

  // Food is handed over in person, so it has its own five steps.
  if (order.handover) {
    const { handover } = order;
    const collecting = handover.kind === "COLLECTION";
    const over = has("REFUNDED") || has("CANCELLED");
    if (over) {
      return [
        { key: "paid", label: "Paid", caption: formatMoment(order.createdAt), done: true, current: false },
        { key: "released", label: ps === "PENDING" ? "Cancelled" : "Cancelled and refunded", caption: "", done: true, current: false },
      ];
    }
    if (handover.done || order.deliveredAt) ci = 5;
    else if (handover.ready || has("DISPUTED")) ci = 3;
    else if (has("CONFIRMED") || has("PROCESSING")) ci = 2;
    else if (has("PAID") || ps === "SUCCEEDED") ci = 1;
    return [
      { key: "paid", label: "Paid", caption: formatMoment(order.createdAt) },
      { key: "accepted", label: "Confirmed", caption: order.vendorConfirmedAt ? formatMoment(order.vendorConfirmedAt) : forSeller ? "Waiting for you" : "Waiting for the cook" },
      { key: "processing", label: handover.kind === "COURIER" ? "Packing" : "Being cooked", caption: handover.kind === "COURIER" ? handover.when : `For ${handover.when}` },
      { key: "shipped", label: collecting ? "Ready for collection" : handover.kind === "COURIER" ? "On its way" : "Out for delivery", caption: handover.parcel ? [handover.parcel.carrier, handover.parcel.tracking].filter(Boolean).join(", ") : handover.address ?? "" },
      { key: "delivered", label: collecting ? "Collected" : "Delivered", caption: order.deliveredAt ? formatMoment(order.deliveredAt) : "" },
    ].map((st, i) => ({ ...st, done: i < ci, current: i === ci }));
  }

  // STANDARD: 7 steps
  if (has("COMPLETED")) ci = 7;
  else if (has("DELIVERED")) ci = 6;
  else if (has("IN_TRANSIT")) ci = 5;
  else if (has("DISPATCHED")) ci = 4;
  else if (has("PROCESSING")) ci = 3;
  else if (has("CONFIRMED")) ci = 2;
  else if (has("PAID") || ps === "SUCCEEDED") ci = 1;
  // Only the step the order is waiting on says what is happening; the rest show real dates or nothing.
  const WAITING = ["Waiting for payment", forSeller ? "Waiting for you" : "Waiting for the seller", "Being prepared", "Waiting to be sent", "Handed to the courier", "On the way", "Waiting to be completed"];
  const order7 = ["paid", "confirmed", "processing", "dispatched", "in_transit", "delivered", "completed"];
  const gc = (k: string) => {
    if (k === "paid" && ci > 0) return formatMoment(order.createdAt);
    if (k === "delivered" && order.deliveredAt) return formatMoment(order.deliveredAt);
    const i = order7.indexOf(k);
    return i === ci ? WAITING[i] : "";
  };
  const sts = [
    { key: "paid", label: "Paid", caption: gc("paid") },
    { key: "confirmed", label: "Confirmed", caption: gc("confirmed") },
    { key: "processing", label: "Processing", caption: gc("processing") },
    { key: "dispatched", label: "Dispatched", caption: gc("dispatched") },
    { key: "in_transit", label: "In Transit", caption: gc("in_transit") },
    { key: "delivered", label: "Delivered", caption: gc("delivered") },
    { key: "completed", label: "Completed", caption: gc("completed") },
  ];
  return sts.map((st, i) => ({ ...st, done: i < ci, current: i === ci }));
}

export function canBuyerConfirmDelivery(order?: Partial<Order> | null): boolean {
  if (!order) return false;
  if (toEscrowType(order.escrowType) !== "DOMESTIC_AFRICA") return false;

  const statuses = statusSet(order);
  if (statuses.has("DISPUTED") || statuses.has("REFUNDED") || statuses.has("COMPLETED") || statuses.has("AUTO_RELEASED")) {
    return false;
  }

  return (
    statuses.has("DISPATCHED") ||
    statuses.has("IN_TRANSIT") ||
    statusSet(order).has("SHIPPED") ||
    upper(order.status) === "DISPATCHED" ||
    upper(order.status) === "IN_TRANSIT"
  );
}

export function canBuyerOpenDispute(order?: Partial<Order> | null): boolean {
  if (!order) return false;
  if (toEscrowType(order.escrowType) !== "DOMESTIC_AFRICA") return false;

  const statuses = statusSet(order);
  if (statuses.has("REFUNDED") || statuses.has("COMPLETED") || statuses.has("AUTO_RELEASED") || statuses.has("RESOLVED_BUYER") || statuses.has("RESOLVED_VENDOR")) {
    return false;
  }
  if (statuses.has("OPEN") || statuses.has("DISPUTED")) {
    return false;
  }

  return (
    statuses.has("DISPATCHED") ||
    statuses.has("IN_TRANSIT") ||
    statusSet(order).has("SHIPPED") ||
    upper(order.status) === "DISPATCHED" ||
    upper(order.status) === "IN_TRANSIT"
  );
}

export function canVendorMarkShipped(order?: Partial<Order> | null): boolean {
  if (!order) return false;

  const statuses = statusSet(order);
  if (statuses.has("DISPUTED") || statuses.has("REFUNDED") || statuses.has("COMPLETED") || statuses.has("AUTO_RELEASED")) {
    return false;
  }

  if (toEscrowType(order.escrowType) === "DOMESTIC_AFRICA") {
    return statuses.has("VENDOR_CONFIRMED") || statuses.has("CONFIRMED") || statuses.has("PROCESSING");
  }

  return statuses.has("CONFIRMED") || statuses.has("PROCESSING");
}

export function canVendorConfirmEscrowOrder(order?: Partial<Order> | null): boolean {
  if (!order) return false;
  if (toEscrowType(order.escrowType) !== "DOMESTIC_AFRICA") return false;

  const statuses = statusSet(order);
  if (statuses.has("DISPUTED") || statuses.has("REFUNDED") || statuses.has("COMPLETED") || statuses.has("AUTO_RELEASED")) {
    return false;
  }

  // Only an order that is paid and still waiting for the seller. Paid stays true after they accept it.
  return statuses.has("PAYMENT_SECURED") || statuses.has("PAID");
}

export function canAdminResolveDispute(dispute?: { status?: string | null } | null): boolean {
  return upper(dispute?.status) === "OPEN";
}
