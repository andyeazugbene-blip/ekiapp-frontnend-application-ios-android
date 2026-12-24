import React, { useCallback, useEffect, useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { Redirect, useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";

import { PageHeader } from "../components/shared/PageHeader";
import { ErrorState, FloatingCard, IconAvatar, LoadingBlock, OutlineButton, PrimaryButton, premiumStyles, type Tone } from "../components/shared/PremiumBlocks";
import { useReturnToApp } from "../hooks/useReturnToApp";
import { ApiRequestError } from "../services/api";
import { localPaymentService, type LocalPaymentCheck, type LocalPaymentState } from "../services/localPaymentService";
import { useAuthStore } from "../stores/authStore";
import { useCartStore } from "../stores/cartStore";

const FAST_MS = 5_000;
const SLOW_MS = 15_000;
const FAST_FOR_MS = 2 * 60_000;
const STOP_AFTER_MS = 20 * 60_000;

const VIEWS: Record<LocalPaymentState, { icon: React.ComponentProps<typeof IconAvatar>["icon"]; tone: Tone; title: string; body: string }> = {
  pending: { icon: "time-outline", tone: "info", title: "Waiting for your payment", body: "Pay on the secure page. Your order is confirmed here as soon as the money arrives. A bank transfer can take a few minutes, so please don't pay twice." },
  success: { icon: "checkmark-circle-outline", tone: "success", title: "Payment received", body: "Your order is placed and the seller has been told." },
  failed: { icon: "close-circle-outline", tone: "error", title: "Payment not completed", body: "This order wasn't paid. Your basket is still there, so you can try again." },
  returned: { icon: "return-down-back-outline", tone: "warning", title: "Your money is going back", body: "Your payment arrived after this order had closed, so we're refunding it. A card can take up to 7 working days to show it." },
};

/**
 * Where a buyer waits while they pay on the payment company's page, and where
 * that page sends them back to (ekiapp://local-payment?ref=...). Only the
 * server says whether an order is paid.
 */
export default function LocalPaymentScreen() {
  const router = useRouter();
  const { ref, open } = useLocalSearchParams<{ ref?: string; open?: string }>();
  const signedIn = useAuthStore((state) => Boolean(state.user));
  const syncBasket = useCartStore((state) => state.syncWithServer);
  const [payment, setPayment] = useState<LocalPaymentCheck | null>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [checking, setChecking] = useState(false);
  const running = useRef(false);
  const opened = useRef(false);

  const check = useCallback(async (): Promise<LocalPaymentCheck | null> => {
    if (!ref || running.current) return null;
    running.current = true;
    try {
      const next = await localPaymentService.check(ref);
      setPayment(next);
      setError("");
      return next;
    } catch (failure) {
      setError(failure instanceof ApiRequestError && (failure.status === 403 || failure.status === 404)
        ? "We can't find this payment on your account."
        : "We couldn't check your payment. If you've paid, your money is safe: don't pay again.");
      return null;
    } finally {
      running.current = false;
    }
  }, [ref]);

  const openPage = useCallback(async (url: string) => {
    setNote("");
    try {
      await WebBrowser.openBrowserAsync(url);
    } catch {
      setNote("We couldn't open the payment page. Please try again.");
    }
    void check();
  }, [check]);

  const state = payment?.state;
  const waiting = state === undefined || state === "pending";

  useFocusEffect(useCallback(() => {
    if (!signedIn || !waiting) return;
    const started = Date.now();
    let timer: ReturnType<typeof setTimeout>;
    const again = () => {
      const age = Date.now() - started;
      if (age < STOP_AFTER_MS) timer = setTimeout(() => void check().finally(again), age < FAST_FOR_MS ? FAST_MS : SLOW_MS);
    };
    void check().finally(again);
    return () => { clearTimeout(timer); };
  }, [check, signedIn, waiting]));
  useReturnToApp(() => { if (signedIn && waiting) void check(); });

  // The page opens by itself once, right after "Pay". Coming back from it must not open it again.
  useEffect(() => {
    if (open !== "1" || opened.current || state !== "pending" || !payment?.payUrl) return;
    opened.current = true;
    void openPage(payment.payUrl);
  }, [open, openPage, payment?.payUrl, state]);

  useEffect(() => {
    if (state === undefined || state === "pending") return;
    // Closes the payment page if it is still in front. Phones that can't do this simply leave it open.
    try { void Promise.resolve(WebBrowser.dismissBrowser()).catch(() => {}); } catch { /* not available here */ }
    if (state === "success") void syncBasket().catch(() => {});
  }, [state, syncBasket]);

  if (!ref) return <Redirect href={"/(buyer)/cart" as any} />;

  const checkNow = async () => {
    setChecking(true);
    setNote("");
    const next = await check();
    if (next?.state === "pending") setNote("Not confirmed yet. We'll keep checking, and you'll find the order in Orders once it is.");
    setChecking(false);
  };

  const view = VIEWS[state ?? "pending"];
  return (
    <View style={premiumStyles.page}>
      <PageHeader title="Your payment" back="/(buyer)/cart" />
      {!signedIn ? (
        <Body>
          <Text style={styles.text}>Sign in with the account you ordered with to see this payment.</Text>
          <PrimaryButton label="Sign in" onPress={() => router.replace({ pathname: "/(auth)/login", params: { redirect: `/local-payment?ref=${encodeURIComponent(ref)}` } } as any)} />
        </Body>
      ) : !payment && error ? (
        <View style={premiumStyles.block}><ErrorState message={error} onRetry={() => void check()} /></View>
      ) : !payment ? (
        <LoadingBlock />
      ) : (
        <Body>
          <View style={styles.top} accessibilityLiveRegion="polite">
            <IconAvatar icon={view.icon} tone={view.tone} size={56} />
            <Text style={styles.title} accessibilityRole="header">{view.title}</Text>
            <Text style={styles.text}>{view.body}</Text>
          </View>
          {waiting && (note || error) ? <Text style={styles.note} accessibilityRole="alert">{note || error}</Text> : null}
          {waiting ? (
            <>
              {payment.payUrl ? <PrimaryButton label="Open the payment page" onPress={() => void openPage(payment.payUrl!)} /> : null}
              <OutlineButton label="I've paid, check now" loading={checking} onPress={() => void checkNow()} />
            </>
          ) : state === "success" ? (
            <>
              <PrimaryButton label="View order" onPress={() => router.replace({ pathname: "/(buyer)/track-order", params: { id: payment.orderId } } as any)} />
              <OutlineButton label="Continue shopping" onPress={() => router.replace("/(buyer)" as any)} />
            </>
          ) : (
            <PrimaryButton label="Back to basket" onPress={() => router.replace("/(buyer)/cart" as any)} />
          )}
        </Body>
      )}
    </View>
  );
}

function Body({ children }: { children: React.ReactNode }) {
  return (
    <ScrollView contentContainerStyle={premiumStyles.scrollContent}>
      <View style={premiumStyles.block}><FloatingCard style={styles.card}>{children}</FloatingCard></View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  card: { gap: 14 },
  top: { alignItems: "center", gap: 10, paddingVertical: 8 },
  title: { fontSize: 20, fontFamily: "Manrope-Bold", color: "#1F2A26", textAlign: "center" },
  text: { fontSize: 14, fontFamily: "Outfit-Regular", color: "#5F6B66", textAlign: "center", lineHeight: 21 },
  note: { fontSize: 13, fontFamily: "Outfit-Medium", color: "#8A5A00", textAlign: "center", lineHeight: 19 },
});
