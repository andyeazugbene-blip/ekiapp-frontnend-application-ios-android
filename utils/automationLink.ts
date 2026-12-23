/**
 * Where tapping an automated reminder takes the person. Used by the phone push
 * handler (app/_layout.tsx) and both in-app notification lists, so a reminder
 * opens the same screen however it is tapped.
 *
 * `eventKey` is the server's `automation_<type>` key. Pushes carry it in
 * `data.type`, in-app notifications in `data.eventKey`.
 */
const HOME_COOK_KEYS = ["booking", "home_cook", "cooking_day_published", "seller_campaign", "seller_campaign_update", "meal_box", "meal_box_seller"];

/** The alert's own key when it is one of these, however it arrived. Older screens group some of them under orders. */
export function homeCookAlert(data: Record<string, unknown> | null | undefined): string | null {
  const key = [data?.type, data?.eventKey].find((value) => typeof value === "string" && HOME_COOK_KEYS.includes(value));
  return (key as string | undefined) ?? null;
}

export function resolveAutomationLink(
  eventKey: string,
  data: Record<string, unknown> | null | undefined,
  role: string | null | undefined,
): string {
  const text = (key: string) => (typeof data?.[key] === "string" && data[key] ? encodeURIComponent(data[key] as string) : null);
  const isVendor = role === "vendor";

  // A message from a store is for whoever received it, sellers included.
  if (eventKey === "seller_campaign") {
    const token = text("token");
    return token ? `/store-message?token=${token}` : "/(buyer)";
  }

  // A seller can get a box from another cook too.
  if (eventKey === "meal_box") return "/(buyer)/my-meal-boxes";

  if (isVendor) {
    switch (eventKey) {
      case "booking": {
        const bookingId = text("bookingId");
        return bookingId ? `/(kitchen)/kitchen-booking?id=${bookingId}` : "/(kitchen)/kitchen-bookings";
      }
      case "meal_box_seller": {
        const boxId = text("boxId");
        return boxId ? `/(kitchen)/kitchen-box?id=${boxId}` : "/(kitchen)/kitchen-boxes";
      }
      case "home_cook": {
        if (data?.screen === "checks") return "/(vendor-onboarding)/kitchen-checks";
        if (data?.screen === "setup") return "/(vendor)";
        if (data?.screen === "shopping") return "/(kitchen)/kitchen-shopping";
        const venueId = text("venueId");
        if (venueId) return `/(kitchen)/kitchen-venue?id=${venueId}`;
        const cookingDayId = text("cookingDayId");
        if (cookingDayId) return `/(kitchen)/kitchen-day?id=${cookingDayId}${text("repost") ? `&repost=${text("repost")}` : ""}`;
        const togetherId = text("togetherId");
        return togetherId ? `/(kitchen)/kitchen-together-day?id=${togetherId}` : "/(kitchen)/kitchen-calendar";
      }
      case "seller_campaign_update": {
        const campaignId = text("campaignId");
        return campaignId ? `/(vendor)/campaign?id=${campaignId}` : "/(vendor)/campaigns";
      }
      // Sent before a Vendor profile exists, so use the store-setup flow.
      case "automation_registration_reminder":
        return "/(vendor-onboarding)/setup-store";
      case "automation_first_product_reminder":
        return "/(vendor)/foodstuff-add";
      case "automation_delivery_setup_reminder":
        return "/(vendor)/delivery";
      case "automation_verification_reminder":
        return "/(vendor-verification)/index";
      // The payload is a product count, not ids, so open the filtered list.
      case "automation_low_stock_alert":
        return "/(vendor)/foodstuff?filter=low_stock";
      // No dedicated first-sale screen; Grow Sales is the promotion hub.
      case "automation_first_sale":
        return "/(vendor)/grow-sales";
      case "automation_store_share_reminder":
        return "/(vendor)/share-store-link";
    }
  }

  switch (eventKey) {
    case "automation_cart_recovery":
      return "/(buyer)/cart";
    case "automation_reorder_reminder": {
      const productId = text("product_id");
      return productId ? `/(buyer)/product-detail?id=${productId}` : "/(buyer)/orders";
    }
    case "automation_review_request":
    case "automation_payment_recovery":
      return "/(buyer)/orders";
    case "automation_buyer_referral":
      return "/(buyer)/invite-friend";
    case "automation_renewal_reminder":
    case "automation_price_approval_reminder":
      return "/(buyer)/regular-deliveries";
    case "automation_campaign_deadline": {
      const campaignId = text("campaignId");
      return campaignId ? `/(buyer)/community-buy-campaign?id=${campaignId}` : "/(buyer)/community-buy";
    }
    case "automation_new_follower_welcome":
    case "automation_buyer_win_back": {
      const slug = text("storeSlug");
      return slug ? `/store/${slug}` : "/(buyer)";
    }
    case "booking":
      return "/(buyer)/my-bookings";
    case "cooking_day_published": {
      const slug = text("storeSlug");
      return slug ? `/store/${slug}` : "/(buyer)/following";
    }
  }

  return isVendor ? "/(vendor)/automation-center" : "/(buyer)";
}
