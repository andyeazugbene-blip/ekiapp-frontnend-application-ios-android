import React, { useCallback, useState } from "react";
import { ActivityIndicator, Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import {
  ErrorState,
  FloatingCard,
  IconAvatar,
  LoadingBlock,
  PremiumHeader,
  StatusPill,
  premiumStyles,
  type Tone,
} from "../../components/shared/PremiumBlocks";
import { useReturnToApp } from "../../hooks/useReturnToApp";
import { vendorService, type VendorIdentityStatus, type VendorPayoutAccountStatus } from "../../services/vendorService";
import { goBackOrReplace } from "../../utils/navigation";

type StepView = { pill: string; tone: Tone; body: string; action: string | null };

function identityView(identity: VendorIdentityStatus): StepView {
  switch (identity.step) {
    case "verified":
      return { pill: "Verified", tone: "success", body: "Stripe has confirmed your identity.", action: null };
    case "processing":
      return { pill: "Checking", tone: "info", body: "Stripe is checking your documents. This usually takes a few minutes.", action: null };
    case "needs_input":
      return {
        pill: "Try again",
        tone: "error",
        body: identity.verificationFailureReason || "Stripe couldn't confirm your identity from that attempt.",
        action: "Try again",
      };
    case "in_progress":
      return { pill: "Not finished", tone: "warning", body: "You started the identity check but haven't finished it.", action: "Continue identity check" };
    default:
      return { pill: "Not started", tone: "neutral", body: "You may need a valid ID and a selfie, depending on the check. Our payment partner handles this securely.", action: "Start identity check" };
  }
}

function payoutView(account: VendorPayoutAccountStatus): StepView {
  if (account.payoutsEnabled && account.chargesEnabled) {
    return { pill: "Ready", tone: "success", body: "Stripe can pay your earnings to your bank.", action: null };
  }
  if (!account.stripeAccountId || account.status === "deauthorized") {
    return {
      pill: "Not started",
      tone: "neutral",
      body: "Add your details and bank account on Stripe. Stripe keeps your bank details; Eki never sees them.",
      action: "Set up payout account",
    };
  }
  if (account.requirements.length > 0) {
    return { pill: "Not finished", tone: "warning", body: `Stripe still needs: ${account.requirements.join(", ").toLowerCase()}.`, action: "Continue payout setup" };
  }
  if (account.status === "restricted") {
    return { pill: "On hold", tone: "error", body: "Stripe has put this account on hold. Open Stripe to see what it needs.", action: "Open Stripe" };
  }
  if (account.status === "pending_verification") {
    return { pill: "Checking", tone: "info", body: "Your details have been submitted. Stripe is checking them.", action: null };
  }
  return { pill: "Not finished", tone: "warning", body: "You started payout setup but haven't finished it.", action: "Continue payout setup" };
}

/** Identity is required to withdraw; the payout account is what lets Stripe pay the seller's bank. */
export default function PayoutAccountScreen() {
  const router = useRouter();
  const [identity, setIdentity] = useState<VendorIdentityStatus | null>(null);
  const [account, setAccount] = useState<VendorPayoutAccountStatus | null>(null);
  const [error, setError] = useState("");
  // Shown on the page, not in an alert: alerts don't appear in the web app.
  const [openError, setOpenError] = useState("");
  const [opening, setOpening] = useState<"identity" | "payout" | null>(null);

  const load = useCallback(async () => {
    setError("");
    try {
      const [nextIdentity, nextAccount] = await Promise.all([
        vendorService.getStripeVerificationStatus(),
        vendorService.getPayoutAccountStatus(),
      ]);
      setIdentity(nextIdentity);
      setAccount(nextAccount);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your Stripe status.");
    }
  }, []);

  useFocusEffect(useCallback(() => { void load(); }, [load]));
  useReturnToApp(() => void load());

  const open = async (step: "identity" | "payout") => {
    if (opening) return;
    setOpening(step);
    setOpenError("");
    try {
      const url = step === "identity"
        ? (await vendorService.createStripeVerificationSession()).url
        : (await vendorService.startPayoutAccountSetup()).onboardingUrl;
      await Linking.openURL(url);
    } catch (err) {
      setOpenError(err instanceof Error ? err.message : "Couldn't open Stripe. Please try again.");
      void load();
    } finally {
      setOpening(null);
    }
  };

  const goBack = () => goBackOrReplace(router, "/(vendor)/settings" as any);

  return (
    <View style={premiumStyles.page}>
      <PremiumHeader title="Verification and payouts" onBack={goBack} />
      {error && (!identity || !account) ? (
        <View style={premiumStyles.block}><ErrorState message={error} onRetry={() => void load()} /></View>
      ) : !identity || !account ? (
        <LoadingBlock />
      ) : (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={[premiumStyles.scrollContent, { paddingTop: 18 }]} showsVerticalScrollIndicator={false}>
          <View style={[premiumStyles.block, { gap: 14 }]}>
            <Text style={styles.intro}>Confirm your identity before you withdraw, and set up a payout account so Stripe can pay your bank. Available ways to receive your earnings depend on your business location. Eki never asks for your online banking password.</Text>
            {openError ? <Text style={styles.error} accessibilityRole="alert">{openError}</Text> : null}
            <StepCard icon="person-outline" title="1. Confirm your identity" view={identityView(identity)} busy={opening === "identity"} disabled={opening !== null} onPress={() => void open("identity")} />
            <StepCard icon="card-outline" title="2. How would you like to get paid?" view={payoutView(account)} busy={opening === "payout"} disabled={opening !== null} onPress={() => void open("payout")} />
          </View>
        </ScrollView>
      )}
    </View>
  );
}

function StepCard({ icon, title, view, busy, disabled, onPress }: {
  icon: React.ComponentProps<typeof IconAvatar>["icon"];
  title: string;
  view: StepView;
  busy: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <FloatingCard style={styles.card}>
      <View style={styles.cardTop}>
        <IconAvatar icon={icon} tone={view.tone} size={44} />
        <Text style={styles.cardTitle}>{title}</Text>
        <StatusPill label={view.pill} tone={view.tone} />
      </View>
      <Text style={styles.cardBody}>{view.body}</Text>
      {view.action ? (
        <TouchableOpacity
          onPress={onPress}
          disabled={disabled}
          activeOpacity={0.88}
          style={[styles.button, disabled && !busy && { opacity: 0.55 }]}
          accessibilityRole="button"
          accessibilityLabel={view.action}
          accessibilityState={{ busy, disabled }}
        >
          {busy ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Text style={styles.buttonText}>{view.action}</Text>}
        </TouchableOpacity>
      ) : null}
    </FloatingCard>
  );
}

const styles = StyleSheet.create({
  intro: { fontSize: 14, fontFamily: "Outfit-Regular", color: "#51625A", lineHeight: 20 },
  error: { fontSize: 14, fontFamily: "Outfit-Medium", color: "#B42318", lineHeight: 20 },
  card: { gap: 12 },
  cardTop: { flexDirection: "row", alignItems: "center", gap: 12 },
  cardTitle: { flex: 1, fontSize: 16, fontFamily: "Manrope-Bold", color: "#151E1B" },
  cardBody: { fontSize: 14, fontFamily: "Outfit-Regular", color: "#51625A", lineHeight: 20 },
  button: { minHeight: 48, borderRadius: 14, backgroundColor: "#076B51", alignItems: "center", justifyContent: "center", paddingHorizontal: 20 },
  buttonText: { fontSize: 15, fontFamily: "Manrope-Bold", color: "#FFFFFF" },
});
