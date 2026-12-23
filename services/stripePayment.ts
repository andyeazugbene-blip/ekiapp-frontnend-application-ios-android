/**
 * Stripe PaymentSheet integration.
 *
 * The native Stripe SDK only loads in dev-client/standalone builds.
 * In Expo Go we return a clear unsupported result so the UI can show
 * a helpful message instead of crashing.
 *
 * Flow:
 *   1. Backend POST /api/payments/create-intent returns { clientSecret, ... }
 *   2. presentPaymentSheet(clientSecret) opens native Stripe UI
 *   3. Returns { status: "succeeded" | "cancelled" | "failed" | "unsupported" }
 *
 * The frontend NEVER marks an order as paid itself — payment status is
 * authoritative on the backend (via webhook) and refreshed by polling
 * GET /api/orders/:id.
 */
import Constants from "expo-constants";
import { STRIPE_PUBLISHABLE_KEY } from "./api";

const isExpoGo = Constants.appOwnership === "expo";

export type PaymentResult =
  | { status: "succeeded" }
  | { status: "cancelled"; message?: string }
  | { status: "failed"; message: string }
  | { status: "unsupported"; message: string };

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let stripeModule: any = null;
let stripeLoadAttempted = false;

function loadStripe(): any {
  if (stripeLoadAttempted) return stripeModule;
  stripeLoadAttempted = true;
  if (isExpoGo || !STRIPE_PUBLISHABLE_KEY) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    stripeModule = require("@stripe/stripe-react-native");
  } catch {
    stripeModule = null;
  }
  return stripeModule;
}

export function isPaymentSheetAvailable(): boolean {
  return loadStripe() != null;
}

/**
 * Present the native Stripe PaymentSheet for a clientSecret.
 *
 * Returns a discriminated union — never throws.
 */
export async function presentPayment(params: {
  clientSecret: string;
  merchantDisplayName?: string;
  customerId?: string;
  customerEphemeralKeySecret?: string;
}): Promise<PaymentResult> {
  const stripe = loadStripe();
  if (!stripe) {
    return {
      status: "unsupported",
      message:
        "Stripe PaymentSheet is not available in Expo Go. Use a development build (eas build) to test live payments.",
    };
  }

  const { initPaymentSheet, presentPaymentSheet } = stripe;
  if (typeof initPaymentSheet !== "function" || typeof presentPaymentSheet !== "function") {
    return {
      status: "unsupported",
      message: "Stripe SDK loaded but PaymentSheet API is not exposed.",
    };
  }

  // ── 1. Initialize PaymentSheet ───────────────────────────────────────────
  const { error: initError } = await initPaymentSheet({
    merchantDisplayName: params.merchantDisplayName ?? "Eki Marketplace",
    paymentIntentClientSecret: params.clientSecret,
    customerId: params.customerId,
    customerEphemeralKeySecret: params.customerEphemeralKeySecret,
    allowsDelayedPaymentMethods: false,
    returnURL: "ekiapp://stripe-redirect",
  });

  if (initError) {
    return {
      status: "failed",
      message: initError.message ?? "Could not initialize payment.",
    };
  }

  // ── 2. Present PaymentSheet ──────────────────────────────────────────────
  const { error: presentError } = await presentPaymentSheet();

  if (presentError) {
    if (presentError.code === "Canceled") {
      return { status: "cancelled", message: "Payment cancelled." };
    }
    return {
      status: "failed",
      message: declinedMessage(presentError) ?? presentError.message ?? "Payment failed.",
    };
  }

  return { status: "succeeded" };
}

/** The bank said no. Null for any other problem, where Stripe's own words say more. */
function declinedMessage(error: { type?: string; declineCode?: string | null; stripeErrorCode?: string | null }): string | null {
  const declined = Boolean(error.declineCode) || error.stripeErrorCode === "card_declined" || error.type === "card_error";
  return declined ? "Your card was declined. You haven't been charged. Try another card." : null;
}

/**
 * Present the native Stripe PaymentSheet in "setup" mode to save a card for
 * later off-session use (Regular Deliveries). No charge happens here — the
 * backend later confirms the SetupIntent server-side before saving anything.
 */
export async function presentSetupIntent(params: {
  clientSecret: string;
  merchantDisplayName?: string;
  /** Set when the card belongs in a supplier's connected account (two-stage Community Buys). */
  stripeAccountId?: string;
}): Promise<PaymentResult> {
  if (params.stripeAccountId) {
    const { stripeAccountId, ...rest } = params;
    return withConnectedAccount(stripeAccountId, () => presentSetupIntent(rest));
  }
  const stripe = loadStripe();
  if (!stripe) {
    return {
      status: "unsupported",
      message: "Stripe PaymentSheet is not available in Expo Go. Use a development build (eas build) to test saving a card.",
    };
  }

  const { initPaymentSheet, presentPaymentSheet } = stripe;
  if (typeof initPaymentSheet !== "function" || typeof presentPaymentSheet !== "function") {
    return { status: "unsupported", message: "Stripe SDK loaded but PaymentSheet API is not exposed." };
  }

  const { error: initError } = await initPaymentSheet({
    merchantDisplayName: params.merchantDisplayName ?? "Eki Marketplace",
    setupIntentClientSecret: params.clientSecret,
    allowsDelayedPaymentMethods: false,
    returnURL: "ekiapp://stripe-redirect",
  });

  if (initError) {
    return { status: "failed", message: initError.message ?? "Could not start card setup." };
  }

  const { error: presentError } = await presentPaymentSheet();

  if (presentError) {
    if (presentError.code === "Canceled") {
      return { status: "cancelled", message: "Card setup cancelled." };
    }
    return { status: "failed", message: declinedMessage(presentError) ?? presentError.message ?? "Could not save card." };
  }

  return { status: "succeeded" };
}

/**
 * Points the Stripe SDK at a supplier's connected account for one action, then
 * always back at the platform so ordinary checkout is never affected.
 */
async function withConnectedAccount(stripeAccountId: string, action: () => Promise<PaymentResult>): Promise<PaymentResult> {
  const stripe = loadStripe();
  if (!stripe || typeof stripe.initStripe !== "function") {
    return { status: "unsupported", message: "Stripe is not available in this build." };
  }
  await stripe.initStripe({ publishableKey: STRIPE_PUBLISHABLE_KEY, stripeAccountId });
  try {
    return await action();
  } finally {
    await stripe.initStripe({ publishableKey: STRIPE_PUBLISHABLE_KEY });
  }
}

/** Runs the buyer's bank check (3-D Secure) for a hold placed on a saved card. */
export async function completeHoldBankCheck(params: {
  clientSecret: string;
  stripeAccountId: string;
  paymentMethodId: string;
  needsConfirmation: boolean;
}): Promise<PaymentResult> {
  return withConnectedAccount(params.stripeAccountId, async () => {
    const stripe = loadStripe();
    const { error } = params.needsConfirmation
      ? await stripe.confirmPayment(params.clientSecret, { paymentMethodType: "Card", paymentMethodData: { paymentMethodId: params.paymentMethodId } })
      : await stripe.handleNextAction(params.clientSecret, "ekiapp://stripe-redirect");
    if (error) {
      if (error.code === "Canceled") return { status: "cancelled", message: "Bank check cancelled." };
      return { status: "failed", message: error.message ?? "Your bank didn't approve this." };
    }
    return { status: "succeeded" };
  });
}
