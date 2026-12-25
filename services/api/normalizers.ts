/**
 * Data Normalizers
 * Convert backend Prisma model shapes → frontend-friendly types.
 *
 * Backend realities (from schema.prisma):
 * - All money is stored as integer CENTS (priceInCents, subtotalAmount, totalAmount, etc.)
 * - Product uses `title` not `name`, `priceInCents` not `price`, `weightGrams` not `weight`
 * - Order.status is UPPERCASE enum: PENDING, PAID, CONFIRMED, PROCESSING, …
 * - List endpoints return { items: T[], nextCursor: string | null }
 * - currency values are lowercase: "usd", "gbp"
 */

import type { Product, ProductStatus } from "../../types/product";
import type { Order, OrderStatus } from "../../types/order";

// ─── Constants ─────────────────────────────────────────────────────────────────

/** Approximate NGN/GBP rate used for local currency display */
const NGN_RATE = 1500;

// ─── Helpers ───────────────────────────────────────────────────────────────────

function centsToUnit(cents: number | undefined | null): number {
  return typeof cents === "number" ? cents / 100 : 0;
}

function isoString(v: Date | string | undefined | null): string {
  if (!v) return new Date().toISOString();
  return v instanceof Date ? v.toISOString() : v;
}

/**
 * weightGrams is always TRUE grams server-side (used directly in real
 * delivery-fee math), but the vendor types the number in whatever unit
 * they picked. Real mass units convert properly; count/volume units
 * (pack/bunch/piece/litre/ml) have no real grams equivalent, so they
 * pass through 1:1, same as before this unit was tracked at all. A
 * vendor-typed custom unit (e.g. "crate") is unknown by definition, so it
 * must also pass through 1:1 — falling back to the kg factor here would
 * silently multiply a custom quantity by 1000.
 */
const WEIGHT_UNIT_TO_GRAMS: Record<string, number> = {
  kg: 1000,
  g: 1,
  lb: 453.59237,
  oz: 28.349523125,
  pack: 1,
  bunch: 1,
  piece: 1,
  litre: 1,
  ml: 1,
};

function gramsToDisplayWeight(grams: number, unit: string | undefined): number {
  const factor = WEIGHT_UNIT_TO_GRAMS[unit ?? "kg"] ?? 1;
  return grams / factor;
}

function displayWeightToGrams(weight: number, unit: string | undefined): number {
  const factor = WEIGHT_UNIT_TO_GRAMS[unit ?? "kg"] ?? 1;
  return Math.round(weight * factor);
}

// ─── Product ───────────────────────────────────────────────────────────────────

/**
 * Map backend Product (Prisma) → frontend Product type.
 */
export function normalizeProduct(raw: Record<string, any>): Product {
  const priceGBP = centsToUnit(raw.priceInCents ?? raw.price);
  const costPrice =
    raw.costPriceInCents !== undefined
      ? centsToUnit(raw.costPriceInCents)
      : raw.costAmount !== undefined
      ? centsToUnit(raw.costAmount)
      : raw.costPrice !== undefined
      ? Number(raw.costPrice)
      : undefined;

  // Backend Product.status (DRAFT/PENDING_ACTIVATION/PUBLISHED/PAUSED/
  // REJECTED) is the source of truth. Only PUBLISHED gets the stock-level
  // refinement (active/low_stock/out_of_stock) — the other four map
  // straight through. Falls back to the old isActive-only derivation if
  // an older API response has no status field at all.
  let status: ProductStatus;
  switch (raw.status) {
    case "PENDING_ACTIVATION":
      status = "pending_activation";
      break;
    case "PAUSED":
      status = "paused";
      break;
    case "REJECTED":
      status = "rejected";
      break;
    case "DRAFT":
      status = "draft";
      break;
    case "PUBLISHED":
      status = (raw.stock ?? 0) <= 0 ? "out_of_stock" : (raw.stock ?? 0) <= 5 ? "low_stock" : "active";
      break;
    default:
      if (raw.isActive === false) status = "draft";
      else if ((raw.stock ?? 0) <= 0) status = "out_of_stock";
      else if ((raw.stock ?? 0) <= 5) status = "low_stock";
      else status = "active";
  }

  return {
    id: raw.id ?? "",
    productCode: raw.productCode ?? undefined,
    name: raw.title ?? raw.name ?? "",
    description: raw.description ?? "",
    price: priceGBP,
    costPrice,
    currency: (raw.currency?.toUpperCase() ?? "GBP") as Product["currency"],
    costCurrency: (raw.costCurrency?.toUpperCase() ?? raw.currency?.toUpperCase() ?? "GBP") as Product["costCurrency"],
    images: Array.isArray(raw.images) ? raw.images.filter(Boolean) : [],
    category: raw.category ?? "",
    vendorId: raw.vendorId ?? "",
    vendorUserId: raw.vendor?.userId ?? raw.vendorUserId ?? undefined,
    vendorName: raw.vendor?.storeName ?? raw.vendorName ?? "",
    vendorCity: raw.vendor?.city ?? raw.vendorCity ?? "",
    stock: raw.stock ?? 0,
    status,
    weight:
      typeof raw.weightGrams === "number"
        ? gramsToDisplayWeight(raw.weightGrams, raw.weightUnit)
        : raw.weight,
    unit: raw.weightUnit ?? raw.unit ?? "kg",
    isKit: raw.isKit === true,
    createdAt: isoString(raw.createdAt),
    updatedAt: isoString(raw.updatedAt),
  };
}

export function normalizeProducts(items: Record<string, any>[]): Product[] {
  return items.map(normalizeProduct);
}

/**
 * Convert frontend Product create payload → backend CreateProductInput.
 * price (GBP float) → priceAmount (integer cents)
 * name → title
 * weight (kg) → weightGrams (integer grams)
 */
export function toBackendProductInput(
  data: Partial<Product> & { priceAmount?: number; asDraft?: boolean }
): Record<string, any> {
  const out: Record<string, any> = {};

  if (data.name !== undefined) out.title = data.name;
  if (data.description !== undefined) out.description = data.description;
  if (data.price !== undefined) out.priceAmount = Math.round(data.price * 100);
  if (data.costPrice !== undefined) {
    out.costAmount = data.costPrice === null ? null : Math.round(data.costPrice * 100);
  }
  if ((data as any).priceAmount !== undefined)
    out.priceAmount = (data as any).priceAmount;
  if (data.currency !== undefined) out.currency = data.currency.toLowerCase();
  if (data.costCurrency !== undefined) out.costCurrency = data.costCurrency.toLowerCase();
  if (data.images !== undefined) out.images = data.images;
  if (data.category !== undefined) out.category = data.category;
  if (data.stock !== undefined) out.stock = data.stock;
  if (data.weight !== undefined)
    out.weightGrams = displayWeightToGrams(data.weight as number, data.unit);
  if (data.unit !== undefined) out.weightUnit = data.unit;
  if (data.asDraft) out.asDraft = true;

  return out;
}

// ─── Order ─────────────────────────────────────────────────────────────────────

const STATUS_MAP: Record<string, OrderStatus> = {
  PENDING: "pending",
  PAID: "paid",
  CONFIRMED: "confirmed",
  PROCESSING: "processing",
  DISPATCHED: "dispatched",
  IN_TRANSIT: "in_transit",
  DELIVERED: "delivered",
  COMPLETED: "completed",
  PAYMENT_SECURED: "pending",
  VENDOR_CONFIRMED: "confirmed",
  DISPUTED: "disputed",
  AUTO_RELEASED: "completed",
  CANCELLED: "cancelled",
  REFUNDED: "refunded",
  FAILED: "cancelled",
};

const STATUS_MAP_REVERSE: Record<OrderStatus, string> = {
  pending: "PENDING",
  paid: "PAID",
  confirmed: "CONFIRMED",
  processing: "PROCESSING",
  dispatched: "DISPATCHED",
  in_transit: "IN_TRANSIT",
  delivered: "DELIVERED",
  completed: "COMPLETED",
  disputed: "DISPUTED",
  cancelled: "CANCELLED",
  refunded: "REFUNDED",
};

export function normalizeBackendOrderStatus(status?: string | null): string {
  return typeof status === "string" ? status.trim().toUpperCase() : "";
}

export function normalizeOrderStatus(status: string): OrderStatus {
  return STATUS_MAP[status?.toUpperCase()] ?? "pending";
}

export function toBackendOrderStatus(status: OrderStatus): string {
  return STATUS_MAP_REVERSE[status] ?? status.toUpperCase();
}

export function normalizeOrder(raw: Record<string, any>): Order {
  const items = (raw.items ?? []).map((item: Record<string, any>) => {
    const product: Product = item.product
      ? normalizeProduct(item.product)
      : {
          id: item.productId ?? "",
          name: item.productTitle ?? "",
          description: "",
          price: centsToUnit(item.unitAmount),
          currency: ((item.currency ?? "GBP").toUpperCase()) as Product["currency"],
          images: [],
          category: "",
          vendorId: item.vendorId ?? "",
          vendorName: "",
          vendorCity: "",
          stock: 0,
          status: "active",
          createdAt: "",
          updatedAt: "",
        };
    const quantity = item.quantity ?? 1;
    const snapshot = item.mealSnapshot;
    if (!snapshot) return Array.isArray(item.kitParts) && item.kitParts.length > 0 ? { product, quantity, kit: item.kitParts } : { product, quantity };
    // A meal is shown as it was ordered: its choices, its price and its allergens on that day.
    return {
      product: { ...product, name: item.productTitle ?? product.name, price: centsToUnit(item.unitAmount) },
      quantity,
      meal: { note: item.buyerNote ?? null, allergens: snapshot.allergens ?? [], mayContain: snapshot.mayContain ?? [] },
    };
  });

  // Set when a company in Africa took the payment. Those orders have no card payment.
  const local = raw.payment ? undefined : raw.paystackTransaction;
  const paidLocally = local?.status === "SUCCESS" || local?.status === "REVERSED";
  const providerFromPayment = typeof raw.payment?.provider === "string" ? raw.payment.provider : local?.provider;
  const inferredProvider =
    providerFromPayment
      ?? (raw.escrowType === "DOMESTIC_AFRICA"
        ? "paystack"
        : raw.payment?.stripePaymentIntentId
        ? "stripe"
        : raw.payment?.status === "SUCCEEDED"
        ? "wallet"
        : undefined);

  const deliveryCountry = (raw.deliveryZone?.country ?? raw.deliveryCountry ?? "") as Order["deliveryDetails"]["country"];
  const paymentStatus =
    raw.status === "REFUNDED"
      ? "refunded"
      : raw.payment?.status === "SUCCEEDED" || paidLocally
      ? "paid"
      : raw.payment?.status === "FAILED" || local?.status === "FAILED"
      ? "failed"
      : "pending";

  return {
    id: raw.id ?? "",
    orderNumber: raw.orderNumber ?? `EKI-${(raw.id ?? "").slice(-6).toUpperCase()}`,
    buyerId: raw.buyerId ?? "",
    buyerName: raw.buyer?.name ?? raw.buyerName ?? "",
    buyerAvatar: raw.buyer?.avatar ?? undefined,
    renewal: raw.renewal ?? null,
    vendorId: raw.items?.[0]?.vendorId ?? raw.vendorId ?? "",
    vendorName: raw.vendorName ?? raw.vendor?.storeName ?? raw.items?.[0]?.vendor?.storeName ?? "",
    items,
    food: raw.fulfilment ? { kind: raw.fulfilment, day: raw.fulfilOn ? String(raw.fulfilOn).slice(0, 10) : null, from: raw.fulfilFrom ?? null, to: raw.fulfilTo ?? null } : null,
    side: raw.sessionId ? "EVENT" : raw.bookingId ? "BOOKING" : raw.mealMethod || raw.fulfilment ? "MEAL" : "FOODSTUFF",
    handover: raw.handover ?? null,
    dateChange: raw.dateChange ?? null,
    gift: raw.gift ?? null,
    subtotal: centsToUnit(raw.subtotalAmount ?? raw.subtotal),
    deliveryCost: centsToUnit(raw.deliveryFeeAmount ?? raw.deliveryCost),
    total: centsToUnit(raw.totalAmount ?? raw.total),
    currency: ((raw.currency ?? "GBP").toUpperCase()) as Order["currency"],
    status: normalizeOrderStatus(raw.status),
    backendStatus: normalizeBackendOrderStatus(raw.status) || undefined,
    paymentStatus,
    paymentProvider: inferredProvider,
    paymentReference: raw.paystackTransaction?.reference ?? raw.payment?.stripePaymentIntentId ?? undefined,
    escrowType: raw.escrowType ? raw.escrowType.toLowerCase() : "none",
    escrowExpiresAt: raw.escrowExpiresAt ? isoString(raw.escrowExpiresAt) : undefined,
    vendorConfirmedAt: raw.vendorConfirmedAt ? isoString(raw.vendorConfirmedAt) : undefined,
    disputedAt: raw.disputedAt ? isoString(raw.disputedAt) : undefined,
    autoReleasedAt: raw.autoReleasedAt ? isoString(raw.autoReleasedAt) : undefined,
    platformFee: centsToUnit(raw.platformFeeAmount),
    businessBuyer: raw.businessBuyerName ?? null,
    giftCardPaid: centsToUnit(raw.giftCardPaid ?? 0),
    paidAmount: centsToUnit(raw.paidAmount ?? raw.totalAmount ?? raw.total),
    sellerDiscount: raw.sellerDiscountAmount > 0 ? { amount: centsToUnit(raw.sellerDiscountAmount), label: raw.sellerDiscountLabel ?? "Discount" } : null,
    vendorEarnings: centsToUnit(raw.vendorEarnings),
    deliveryDetails: {
      recipientName: raw.buyer?.name ?? "",
      address: raw.deliveryAddress ?? raw.deliveryZone?.name ?? "",
      city: "",
      country: deliveryCountry,
      postalCode: "",
      phone: "",
      estimatedDays: "",
      deliveryCost: centsToUnit(raw.deliveryFeeAmount ?? raw.deliveryCost),
      totalWeight: 0,
    },
    deliveryAddress: raw.deliveryAddress ?? undefined,
    dispute: raw.dispute
      ? {
          id: raw.dispute.id ?? "",
          status: raw.dispute.status ?? "",
          reason: raw.dispute.reason ?? undefined,
          resolution: raw.dispute.resolution ?? undefined,
          refundAmount: centsToUnit(raw.dispute.refundAmount),
          resolvedAt: raw.dispute.resolvedAt ? isoString(raw.dispute.resolvedAt) : undefined,
        }
      : null,
    notes: raw.notes,
    createdAt: isoString(raw.createdAt),
    updatedAt: isoString(raw.updatedAt),
    deliveredAt: raw.deliveredAt ? isoString(raw.deliveredAt) : undefined,
  };
}

export function normalizeOrders(items: Record<string, any>[]): Order[] {
  return items.map(normalizeOrder);
}

// ─── Vendor Dashboard ──────────────────────────────────────────────────────────

/**
 * Backend dashboard earnings are in cents.
 * Frontend expects GBP pounds + optional NGN equivalent.
 */
export function normalizeDashboardEarnings(raw: {
  salesToday?: number;
  salesThisWeek?: number;
  salesThisMonth?: number;
  pendingPayout?: number;
  availableBalance?: number;
  currency?: string;
}) {
  const salesToday = centsToUnit(raw.salesToday);
  const salesThisWeek = centsToUnit(raw.salesThisWeek);
  const salesThisMonth = centsToUnit(raw.salesThisMonth);
  const pendingPayout = centsToUnit(raw.pendingPayout);
  const availableBalance = centsToUnit(raw.availableBalance);

  return {
    salesToday,
    salesTodayNgn: Math.round(salesToday * NGN_RATE),
    salesThisWeek,
    salesThisWeekNgn: Math.round(salesThisWeek * NGN_RATE),
    salesThisMonth,
    salesThisMonthNgn: Math.round(salesThisMonth * NGN_RATE),
    pendingPayout,
    pendingPayoutNgn: Math.round(pendingPayout * NGN_RATE),
    currency: (raw.currency ?? "GBP").toUpperCase(),
    availableBalance,
    availableBalanceNgn: Math.round(availableBalance * NGN_RATE),
  };
}

// ─── Upload ────────────────────────────────────────────────────────────────────

const FOLDER_TO_CATEGORY: Record<string, string> = {
  products: "product",
  product: "product",
  avatars: "avatar",
  avatar: "avatar",
  stores: "cover",
  cover: "cover",
  store: "cover",
  verification: "verification",
  messages: "message",
  message: "message",
  review: "review",
};

/**
 * Map frontend folder strings to the backend's allowed category values:
 * "product" | "avatar" | "cover" | "verification"
 */
export function mapUploadCategory(folder: string): string {
  const normalized = folder?.toLowerCase().replace(/\\/g, "/") ?? "";
  const root = normalized.split("/")[0];
  return FOLDER_TO_CATEGORY[normalized] ?? FOLDER_TO_CATEGORY[root] ?? "product";
}

// ─── Payout ────────────────────────────────────────────────────────────────────

export function normalizePayoutRequest(raw: Record<string, any>) {
  const backendStatus = (raw.status ?? "PENDING").toString().toUpperCase();
  const status =
    backendStatus === "PAID"
      ? "paid"
      : backendStatus === "APPROVED"
        ? "processing"
        : backendStatus === "REJECTED"
          ? "failed"
          : "pending";

  return {
    id: raw.id ?? "",
    amount: centsToUnit(raw.amount),
    currency: (raw.currency ?? "GBP").toUpperCase(),
    status,
    method: raw.payoutMethod?.type ?? raw.method ?? "",
    createdAt: isoString(raw.createdAt),
  };
}
