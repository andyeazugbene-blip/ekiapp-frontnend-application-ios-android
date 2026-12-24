import React, { useCallback, useEffect, useState } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";

import { ChoiceCard, ErrorText, Heading, Hint, LinkButton, Notice, SetupScreen, TextField } from "../../components/home-cook/SetupUI";
import { OutlineButton } from "../../components/onboarding/FigmaNativeUI";
import { DatePickerField } from "../../components/shared/DatePickerField";
import { PhotoAttach } from "../../components/shared/PhotoAttach";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { useAssetUpload } from "../../hooks/useAssetUpload";
import { homeCookService, type HomeCookState, type KitchenCheck } from "../../services/homeCookService";
import { formatDayDate } from "../../utils/formatters";
import { classifyFailure } from "../../utils/disputeHelpers";

const HUB = "/(vendor-onboarding)/kitchen-setup" as never;
const MAX_BYTES = 10 * 1024 * 1024;

const STATUS: Record<string, { text: string; color: string; bg: string }> = {
  NOT_STARTED: { text: "Not started", color: "#5F6B66", bg: "#F1F4F2" },
  SUBMITTED: { text: "Sent", color: "#8A5A00", bg: "#FFF6E0" },
  APPROVED: { text: "Approved", color: "#076B51", bg: "#E7F4EE" },
  CHANGES_NEEDED: { text: "Needs changes", color: "#B42318", bg: "#FEE9E9" },
  DECLINED: { text: "Not accepted", color: "#B42318", bg: "#FEE9E9" },
};
const EXPIRY = {
  SOON: { text: "Expiring soon", color: "#8A5A00", bg: "#FFF6E0" },
  EXPIRED: { text: "Expired", color: "#B42318", bg: "#FEE9E9" },
};

function CheckCard({ check, onSaved }: { check: KitchenCheck; onSaved: (state: HomeCookState) => void }) {
  const shown = check.renewal ?? check;
  const [open, setOpen] = useState(check.required && check.status === "NOT_STARTED");
  const [reference, setReference] = useState(shown.reference ?? "");
  const [effectiveOn, setEffectiveOn] = useState<string | null>(shown.effectiveOn);
  const [expiresOn, setExpiresOn] = useState<string | null>(shown.expiresOn);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const upload = useAssetUpload("verification", MAX_BYTES);
  // An old message must not stay once a file or date was added.
  useEffect(() => setError(null), [upload.state.status, expiresOn, effectiveOn]);
  const look = check.expiry ? EXPIRY[check.expiry] : STATUS[check.status] ?? STATUS.NOT_STARTED;
  const sales = check.methods.length > 0 ? "bookings" : "orders and bookings";

  const send = async () => {
    if (upload.state.status === "uploading") return setError("Wait for your document to finish uploading.");
    if (check.needsDocument && !shown.hasDocument && !upload.state.assetId) return setError("Add a photo or PDF of the document.");
    if (check.needsExpiry && !expiresOn) return setError("Add the date it ends.");
    setError(null);
    setBusy(true);
    try {
      const next = await homeCookService.sendCheck(check.key, { reference: reference.trim() || undefined, effectiveOn, expiresOn, documentId: upload.state.assetId });
      upload.reset();
      setOpen(false);
      onSaved(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "We couldn't send this. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.card}>
      <View style={styles.top}>
        <Text style={styles.title}>{check.title}</Text>
        <View style={[styles.badge, { backgroundColor: look.bg }]}>
          <Text style={[styles.badgeText, { color: look.color }]}>{check.required || check.status !== "NOT_STARTED" ? look.text : "Optional"}</Text>
        </View>
      </View>
      <Hint>{check.why}</Hint>
      {check.expiry === "SOON" && check.expiresOn && !check.renewal ? <Notice tone="wait">{`Expires on ${formatDayDate(`${check.expiresOn}T12:00:00`)}. Update before then${check.required ? ` to keep taking ${sales}` : ""}.`}</Notice> : null}
      {check.expiry === "EXPIRED" && !check.renewal ? <Notice tone="bad">{check.required ? `This document has expired. New ${sales} are paused until you update it. Existing ones aren't affected.` : "This document has expired. Send the new one."}</Notice> : null}
      {check.sellerNote ? <Notice tone="bad">{check.sellerNote}</Notice> : null}
      {check.renewal ? <Notice tone={check.renewal.sellerNote ? "bad" : "wait"}>{check.renewal.sellerNote ?? "Your new document is being checked. The approved one stays in use until then."}</Notice> : null}
      {open ? (
        <View style={styles.form}>
          <Hint>{check.evidence}</Hint>
          {check.needsDate ? <DatePickerField label="Date you registered or got your permit" value={effectiveOn} onChange={setEffectiveOn} maximumDate={new Date()} /> : null}
          <TextField label={check.needsDocument ? "Reference number (optional)" : "Reference number"} value={reference} onChange={setReference} maxLength={120} autoCapitalize="characters" />
          <DatePickerField label={check.needsExpiry ? "Expiry date" : "Expiry date (if it has one)"} value={expiresOn} onChange={setExpiresOn} minimumDate={new Date()} placeholder={check.needsExpiry ? "Choose the date it ends" : "No expiry date"} />
          {expiresOn && !check.needsExpiry ? <LinkButton title="It has no expiry date" onPress={() => setExpiresOn(null)} /> : null}
          {shown.hasDocument && !upload.state.previewUri ? <Hint>Your document is saved. Add another only to replace it.</Hint> : null}
          <PhotoAttach state={upload.state} onPick={(source) => void upload.pick(source)} onPickPdf={() => void upload.pickPdf()} onRetry={() => void upload.retry()} onRemove={upload.reset} maxLabel="Only Eki's review team can open it. Up to 10 MB." />
          {error ? <ErrorText>{error}</ErrorText> : null}
          <OutlineButton title={busy ? "Sending..." : "Send this check"} onPress={() => void send()} disabled={busy} />
        </View>
      ) : (
        <LinkButton title={check.status === "NOT_STARTED" ? "Add details" : check.status === "APPROVED" ? (check.expiry ? "Update document" : "Send a new document") : "Change details"} onPress={() => setOpen(true)} />
      )}
    </View>
  );
}

export default function KitchenChecksScreen() {
  const router = useRouter();
  const [state, setState] = useState<HomeCookState | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [kitchen, setKitchen] = useState(false);
  const [allergens, setAllergens] = useState(false);
  const [address, setAddress] = useState("");
  const [rating, setRating] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setFailure(null);
    try {
      const next = await homeCookService.state();
      if (!next.kitchen) {
        router.replace("/(vendor-onboarding)/kitchen" as never);
        return;
      }
      setKitchen(Boolean(next.kitchen.kitchenDeclaredAt));
      setAllergens(Boolean(next.kitchen.allergenDeclaredAt));
      setAddress(next.kitchen.buyerFacingAddress ?? "");
      setRating(next.kitchen.hygieneRatingUrl ?? "");
      setState(next);
    } catch (err) {
      setFailure(err);
    }
  }, [router]);
  useEffect(() => {
    void load();
  }, [load]);

  // An old message must not stay once the answer it was about has changed.
  useEffect(() => setError(null), [kitchen, allergens, address, rating]);

  const back = () => router.dismissTo(HUB);
  if (failure) return <SetupScreen title="Your setup requirements" onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!state?.kitchen || !state.place || !state.checks) return <SetupScreen title="Your setup requirements" onBack={back}><LoadingState label="Loading..." /></SetupScreen>;

  const { place } = state;
  const general = state.checks.filter((check) => check.methods.length === 0);
  const service = state.checks.filter((check) => check.methods.length > 0);
  const card = (check: KitchenCheck) => <CheckCard key={`${check.key}:${check.status}:${check.renewal?.status ?? ""}`} check={check} onSaved={setState} />;
  const answer = state.kitchen.registrationAnswer;
  // The UK publishes hygiene ratings. Buyers get the seller's own page there, never a number typed by hand.
  const hasRatings = state.kitchen.countryCode === "GB" && state.kitchen.hygieneRatingUrl !== undefined;
  const save = async () => {
    if (place.buyerAddressRequired && !address.trim()) return setError("Add the business address buyers can write to.");
    if (!kitchen || !allergens) return setError("Tick both statements to save.");
    setError(null);
    setBusy(true);
    try {
      await homeCookService.saveStatements({ kitchen, allergens, buyerFacingAddress: address.trim() || undefined, ...(hasRatings ? { hygieneRatingUrl: rating.trim() || null } : {}) });
      back();
    } catch (err) {
      setError(err instanceof Error ? err.message : "We couldn't save this. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <SetupScreen title="Your setup requirements" subtitle="You can do these in any order." onBack={back} action="Save details" onAction={() => void save()} busy={busy} error={error}>
      <Hint>Requirements depend on where your business operates, what you sell and where you plan to sell it.</Hint>
      {place.registrationHelp && answer !== "YES" ? (
        <Notice tone="info" title={answer === "WAITING" ? "Waiting for an answer?" : "How to register"} action={place.guidanceUrl ? "Open the official guidance" : undefined} onAction={() => place.guidanceUrl && void Linking.openURL(place.guidanceUrl)}>
          {place.registrationHelp}
        </Notice>
      ) : null}
      {general.map(card)}
      {service.length > 0 ? (
        <>
          <Heading>Complete your service checks</Heading>
          <Hint>{`Because you cook for guests or host them, we need a few extra details for ${state.kitchen.regionName ?? state.kitchen.countryName}.${state.kitchen.methods.some((method) => method !== "PRIVATE_CHEF" && method !== "DINING_EXPERIENCE") ? " You can sell meals while we check these." : ""}`}</Hint>
          {service.map(card)}
        </>
      ) : null}
      <Heading>Before you sell</Heading>
      <TextField
        label={place.buyerAddressRequired ? "Business address for buyers" : "Business address for buyers (optional)"}
        value={address}
        onChange={setAddress}
        maxLength={300}
        multiline
        hint="Buyers can see this address. It can be somewhere other than your home."
      />
      {hasRatings ? <TextField label="Your food hygiene rating page (optional)" value={rating} onChange={setRating} maxLength={500} placeholder="https://ratings.food.gov.uk/business/..." hint="Find your kitchen on ratings.food.gov.uk and paste the link. Buyers see your official rating there." /> : null}
      <ChoiceCard multiple title="I confirm my kitchen is registered or permitted for the food I sell where I live." selected={kitchen} onPress={() => setKitchen((value) => !value)} />
      <ChoiceCard multiple title="I will keep my allergen information accurate." body={`${place.allergens.label} apply where you sell.`} selected={allergens} onPress={() => setAllergens((value) => !value)} />
      <Hint>Eki's checks don't replace local food rules. You stay responsible for following them.</Hint>
    </SetupScreen>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: "#FFFFFF", borderRadius: 16, borderWidth: 1, borderColor: "#E2E9E5", padding: 16, gap: 10 },
  top: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  title: { flex: 1, color: "#1F2A26", fontFamily: "Manrope-Bold", fontSize: 15, lineHeight: 21 },
  badge: { borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4 },
  badgeText: { fontFamily: "Manrope-SemiBold", fontSize: 12 },
  form: { gap: 14 },
});
