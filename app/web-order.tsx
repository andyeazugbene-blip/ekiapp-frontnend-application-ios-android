import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";

import { Row } from "../components/home-cook/KitchenRows";
import { Heading, Hint, LinkButton, Notice, SetupScreen, TextField } from "../components/home-cook/SetupUI";
import { LoadingState } from "../components/shared/ScreenStates";
import { authService } from "../services/authService";
import { webOrderService, type SavedWebOrders, type WebOrderPreview } from "../services/webOrderService";
import { useAuthStore } from "../stores/authStore";

type Step = "loading" | "welcome" | "email" | "code" | "saved";

const day = (iso: string) => new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const messageOf = (error: unknown, fallback: string) => (error instanceof Error && error.message ? error.message : fallback);

/**
 * Handbook, app download incentive, AD04 to AD06. Opened from a web order
 * (ekiapp://web-order?t=...) or from "Ordered on the web? Find your order".
 * The buyer proves the email with a code; their web orders, follows and the
 * seller's welcome offer then move into the app.
 */
export default function WebOrderScreen() {
  const router = useRouter();
  const { t } = useLocalSearchParams<{ t?: string }>();
  const signedInId = useAuthStore((state) => state.user?.id ?? null);
  const [step, setStep] = useState<Step>(t ? "loading" : "email");
  const [preview, setPreview] = useState<WebOrderPreview | null>(null);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [useEmail, setUseEmail] = useState(!t);
  const [saved, setSaved] = useState<SavedWebOrders | null>(null);
  const [otherAccount, setOtherAccount] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!t) return;
    webOrderService.preview(t)
      .then((data) => { setPreview(data); setStep("welcome"); })
      .catch(() => { setUseEmail(true); setStep("email"); });
  }, [t]);

  const who = () => (useEmail ? { email: email.trim().toLowerCase() } : { token: t });

  const sendCode = async () => {
    if (useEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError("Enter the email you used on the website.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await webOrderService.sendCode(who());
      setSentTo(result.sentTo);
      setCode("");
      setStep("code");
    } catch (failure) {
      setError(messageOf(failure, "We couldn't send a code. Try again."));
    } finally {
      setBusy(false);
    }
  };

  const confirm = async () => {
    if (!/^\d{6}$/.test(code.trim())) {
      setError("Enter the 6-digit code.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await authService.confirmWebOrder({ ...who(), code: code.trim() });
      if (!signedInId || result.user.id === signedInId) {
        await authService.adoptSession(result.token);
        useAuthStore.getState().finalizeOAuthSession(result.user, result.token);
      } else {
        // Someone else is signed in here: they stay signed in, and the orders went to the account with that email.
        setOtherAccount(true);
      }
      setSaved(result.saved);
      setStep("saved");
    } catch (failure) {
      setError(messageOf(failure, "That code didn't work. Check it and try again."));
    } finally {
      setBusy(false);
    }
  };

  const back = () => (router.canGoBack() ? router.back() : router.replace("/(buyer)" as any));

  if (step === "loading") return <LoadingState label="Finding your order…" />;

  if (step === "welcome" && preview) {
    return (
      <SetupScreen title="Welcome" onBack={back} action="Save my order" onAction={sendCode} busy={busy} error={error}>
        <Heading>{`Welcome. Your order from ${preview.storeName} is here.`}</Heading>
        <Row icon="bag-handle-outline" title={preview.title} lines={[preview.fulfilOn ? `For ${day(preview.fulfilOn)}` : null]} />
        <Hint>{`We'll send a code to ${preview.sentTo} to check it's you.`}</Hint>
      </SetupScreen>
    );
  }

  if (step === "email") {
    return (
      <SetupScreen title="Find your order" subtitle="Ordered on the web?" onBack={back} action="Send me a code" onAction={sendCode} busy={busy} error={error}>
        <TextField label="Email you used on the website" value={email} onChange={setEmail} autoCapitalize="none" keyboardType="email-address" maxLength={254} />
        <Hint>We'll send a 6-digit code to check it's you. Your web orders then move into the app.</Hint>
      </SetupScreen>
    );
  }

  if (step === "code") {
    return (
      <SetupScreen title="Confirm it's you" onBack={() => setStep(useEmail ? "email" : "welcome")} action="Confirm" onAction={confirm} busy={busy} error={error}>
        <Heading>{`Enter the code we sent to ${sentTo}`}</Heading>
        <TextField label="6-digit code" value={code} onChange={(value) => setCode(value.replace(/\D/g, "").slice(0, 6))} keyboardType="number-pad" maxLength={6} />
        <LinkButton title="Resend code" onPress={sendCode} />
        {!useEmail ? <LinkButton title="Ordered with an email instead?" onPress={() => { setUseEmail(true); setError(""); setStep("email"); }} /> : null}
      </SetupScreen>
    );
  }

  const firstOrder = saved?.orders[0];
  return (
    <SetupScreen
      title="Your order is saved"
      onBack={() => router.replace("/(buyer)" as any)}
      action={firstOrder && !otherAccount ? "Track my order" : "Done"}
      onAction={() => (firstOrder && !otherAccount ? router.replace(`/order/${firstOrder.id}` as any) : router.replace("/(buyer)" as any))}
    >
      {otherAccount ? (
        <Notice tone="info" title="Saved to another account">{`These orders belong to ${sentTo}. Sign in with that email to see them.`}</Notice>
      ) : null}
      <View style={{ gap: 4 }}>
        {saved && saved.orders.length > 0
          ? <Row icon="checkmark-circle-outline" title={saved.orders.length === 1 ? "Your order is saved" : `${saved.orders.length} orders saved`} lines={[saved.orders.map((order) => order.orderNumber).join(", ")]} />
          : <Row icon="information-circle-outline" title="No web orders yet" lines={["Orders from the website show here once they're paid."]} />}
        {saved?.following.map((name) => <Row key={name} icon="heart-outline" title={`You're following ${name}`} />)}
        {saved?.offers.map((offer) => (
          <Row key={offer.vendorId} icon="pricetag-outline" title={`${offer.offer} your next order`} lines={[`From ${offer.storeName}, in the app, until ${day(offer.expiresAt)}`]} />
        ))}
      </View>
      {saved && saved.offers.length > 0 ? <Text style={{ color: "#5F6B66", fontSize: 12, fontFamily: "Outfit-Regular", marginTop: 8 }}>The offer applies by itself at checkout.</Text> : null}
    </SetupScreen>
  );
}
