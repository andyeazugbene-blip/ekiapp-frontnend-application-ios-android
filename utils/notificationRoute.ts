import { homeCookAlert, resolveAutomationLink } from "./automationLink";
import { resolveBroadcastLink } from "./broadcastLink";

/**
 * The screen an alert opens. The phone pop-up (app/_layout.tsx) and both in-app
 * lists use this, so the same alert always opens the same place.
 * Pushes carry the alert's name in `type`, some in-app alerts in `eventKey`.
 * Returns null when the alert is only information.
 */
export function notificationRoute(data: Record<string, unknown> | null | undefined, role: string | null | undefined): string | null {
  if (!data) return null;
  const text = (key: string) => (typeof data[key] === "string" && data[key] ? encodeURIComponent(data[key] as string) : null);
  const seller = role === "vendor" || role === "admin";
  const type = typeof data.type === "string" ? data.type : typeof data.eventKey === "string" ? data.eventKey : null;
  const event = typeof data.event === "string" ? data.event : null;
  const orderIds = Array.isArray(data.orderIds) ? (data.orderIds as string[]) : [];
  // One order opens itself. Several have no single screen, so the list opens.
  const orderId = text("orderId") ?? (orderIds.length === 1 ? encodeURIComponent(orderIds[0]) : null);
  const buyerOrder = orderId ? `/(buyer)/track-order?id=${orderId}` : "/(buyer)/orders";
  const order = seller ? (orderId ? `/(vendor)/order-detail?id=${orderId}` : "/(vendor)/orders") : buyerOrder;

  const link = resolveBroadcastLink(data, role);
  if (link) return link;
  const homeCook = homeCookAlert(data);
  if (homeCook) return resolveAutomationLink(homeCook, data, role);
  if (type?.startsWith("automation_")) return resolveAutomationLink(type, data, role);
  if (event?.startsWith("gift_card_")) return "/(buyer)/gift-cards";

  switch (type) {
    case "trade_prices":
      return data.side === "supplier" ? "/(vendor)/cook-customers" : `/(kitchen)/kitchen-supplier?id=${text("supplierId") ?? ""}`;
    // Only ever sent to the person who paid, who may also be a seller.
    case "order_paid":
    case "buyer_order_confirmed":
    case "buyer_order_shipped":
    case "buyer_order_delivered":
      return buyerOrder;
    case "order_status":
    case "new_order":
    case "order_delivered":
    case "order_refunded":
    case "vendor_first_order":
    case "vendor_order_unacknowledged":
      return order;
    case "new_message": {
      const conversationId = text("conversationId");
      const base = seller ? "/(vendor)/messages" : "/(buyer)/messages";
      return conversationId ? `${base}?conversationId=${conversationId}` : base;
    }
    case "earnings_released":
      return seller ? "/(vendor)/earnings" : "/(buyer)";
    // The payout list shows each request's live status.
    case "payout_requested":
    case "payout_approved":
    case "payout_rejected":
    case "payout_paid":
      return seller ? "/(vendor)/payout-history" : "/(buyer)";
    case "subscription_update": {
      const subscriptionId = text("subscriptionId");
      if (event === "vendor_renewal_paid") return "/(vendor)/regular-deliveries";
      if (event === "vendor_price_decision") return subscriptionId ? `/(vendor)/regular-delivery-subscriber-detail?id=${subscriptionId}` : "/(vendor)/regular-deliveries";
      if (event === "order_created") return "/(buyer)/orders";
      if (subscriptionId) return `/(buyer)/regular-delivery-detail?id=${subscriptionId}`;
      return role === "vendor" ? "/(vendor)/regular-deliveries" : "/(buyer)/regular-deliveries";
    }
    case "regular_delivery_frequency_changed": {
      const subscriptionId = text("subscriptionId");
      return subscriptionId ? `/(buyer)/regular-delivery-detail?id=${subscriptionId}` : "/(buyer)/regular-deliveries";
    }
    case "community_campaign_update":
      return campaignRoute(event, text("campaignId"), text("token"), data.audience === "organiser");
    case "low_stock":
      return role === "vendor" ? "/(vendor)/foodstuff?filter=low_stock" : null;
    case "support_case_response": {
      const campaignId = text("campaignId");
      return campaignId ? `/(buyer)/community-buy-support-cases?campaignId=${campaignId}` : "/(buyer)/community-buy-support-cases";
    }
    case "vendor_verification_approved":
      return "/(vendor-verification)/approved";
    case "vendor_verification_rejected":
      return "/(vendor-verification)/rejected";
    case "stripe_onboarding_reminder":
      return "/(vendor)/payout-account";
    case "membership":
    case "vendor_membership_first_payment":
    case "vendor_membership_trial_started":
    case "vendor_membership_capabilities_paused":
      return "/(vendor)/membership";
    case "vendor_referral_credit_earned":
      return "/(vendor)/referrals";
    case "vendor_store_first_visit":
      return "/(vendor)/analytics";
    case "vendor_welcome":
    case "vendor_store_ready":
    case "vendor_store_and_products_live":
      return "/(vendor)";
  }
  // A problem reported on an order carries the order but no name.
  return !type && data.disputeId ? order : null;
}

const ORGANISER_EVENTS = ["approved", "changes_requested", "rejected", "supplier_accepted", "inventory_confirmed", "supplier_declined"];
const SUPPLIER_EVENTS = [
  "payout_ready", "payout_held", "payout_initiated", "payout_in_transit", "payout_paid", "payout_failed",
  "fulfilment_follow_up", "emergency_disclosure_granted",
];

/** One event name goes to organisers, buyers and suppliers; an organiser's own copy says `audience: "organiser"`. */
function campaignRoute(event: string | null, campaignId: string | null, token: string | null, organiser: boolean): string | null {
  if (!campaignId) return "/(buyer)/community-buy";
  if (organiser || (event && ORGANISER_EVENTS.includes(event))) return `/(buyer)/community-buy-organiser-campaign?id=${campaignId}`;
  if (event === "supplier_invited") return "/(supplier)/community-buy-supplier";
  if (event && SUPPLIER_EVENTS.includes(event)) return `/(supplier)/community-buy-supplier-fulfilment?id=${campaignId}`;
  // A supplier's invitation is per link, even for someone already signed in.
  if (event === "supplier_invitation") return token ? `/supplier-invitation/${token}` : null;
  return `/(buyer)/community-buy-campaign?id=${campaignId}`;
}
