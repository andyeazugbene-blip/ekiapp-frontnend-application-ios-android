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
import { classifyFailure } from "../../utils/disputeHelpers";

const HUB = "/(vendor-onboarding)/kitchen-setup" as never;
const MAX_BYTES = 10 * 1024 * 1024;

const STATUS: Record<string, { text: string; color: string; bg: string }> = {
  NOT_STARTED: { text: "Not started", color: "#687076", bg: "#F0F0F0" },
  SUBMITTED: { text: "Sent", color: "#6B5200", bg: "#FFF6D6" },
  APPROVED: { text: "Approved", color: "#076B51", bg: "#EAF6F2" },
  CHANGES_NEEDED: { text: "Needs changes", color: "#9B2C2C", bg: "#FEE9E9" },
  DECLINED: { text: "Not accepted", color: "#9B2C2C", bg: "#FEE9E9" },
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
  const look = STATUS[check.status] ?? STATUS.NOT_STARTED;

  const send = async () => {
    if (upload.state.status === "uploading") return setError("Wait for your photo to finish uploading.");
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
      {check.sellerNote ? <Notice tone="bad">{check.sellerNote}</Notice> : null}
      {check.renewal ? <Notice tone={check.renewal.sellerNote ? "bad" : "wait"}>{check.renewal.sellerNote ?? "Your new document is being checked. The approved one stays in use until then."}</Notice> : null}
      {open ? (
        <View style={styles.form}>
          <Hint>{check.evidence}</Hint>
          {check.needsDate ? <DatePickerField label="Date you registered or got your permit" value={effectiveOn} onChange={setEffectiveOn} maximumDate={new Date()} /> : null}
          <TextField label={check.needsDocument ? "Reference number (optional)" : "Reference number"} value={reference} onChange={setReference} maxLength={120} autoCapitalize="characters" />
          <DatePickerField label="Expiry date (if it has one)" value={expiresOn} onChange={setExpiresOn} minimumDate={new Date()} placeholder="No expiry date" />
          {expiresOn ? <LinkButton title="It has no expiry date" onPress={() => setExpiresOn(null)} /> : null}
          {shown.hasDocument && !upload.state.previewUri ? <Hint>Your document is saved. Add a photo only to replace it.</Hint> : null}
          <PhotoAttach state={upload.state} onPick={(source) => void upload.pick(source)} onRetry={() => void upload.retry()} onRemove={upload.reset} maxLabel="Only Eki's review team can open it. Up to 10 MB." />
          {error ? <ErrorText>{error}</ErrorText> : null}
          <OutlineButton title={busy ? "Sending..." : "Send this check"} onPress={() => void send()} disabled={busy} />
        </View>
      ) : (
        <LinkButton title={check.status === "NOT_STARTED" ? "Add details" : check.status === "APPROVED" ? "Send a new document" : "Change details"} onPress={() => setOpen(true)} />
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
      setState(next);
    } catch (err) {
      setFailure(err);
    }
  }, [router]);
  useEffect(() => {
    void load();
  }, [load]);

  // An old message must not stay once the answer it was about has changed.
  useEffect(() => setError(null), [kitchen, allergens, address]);

  const back = () => router.dismissTo(HUB);
  if (failure) return <SetupScreen title="Your setup requirements" onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!state?.kitchen || !state.place || !state.checks) return <SetupScreen title="Your setup requirements" onBack={back}><LoadingState label="Loading..." /></SetupScreen>;

  const { place } = state;
  const answer = state.kitchen.registrationAnswer;
  const save = async () => {
    if (place.buyerAddressRequired && !address.trim()) return setError("Add the business address buyers can write to.");
    if (!kitchen || !allergens) return setError("Tick both statements to save.");
    setError(null);
    setBusy(true);
    try {
      await homeCookService.saveStatements({ kitchen, allergens, buyerFacingAddress: address.trim() || undefined });
      back();
    } catch (err) {
      setError(err instanceof Error ? err.message : "We couldn't save this. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <SetupScreen title="Your setup requirements" subtitle="You can do these in any order." onBack={back} action="Save details" onAction={() => void save()} busy={busy} error={error}>
      {place.registrationHelp && answer !== "YES" ? (
        <Notice tone="info" title={answer === "WAITING" ? "Waiting for an answer?" : "How to register"} action={place.guidanceUrl ? "Open the official guidance" : undefined} onAction={() => place.guidanceUrl && void Linking.openURL(place.guidanceUrl)}>
          {place.registrationHelp}
        </Notice>
      ) : null}
      {state.checks.map((check) => (
        <CheckCard key={`${check.key}:${check.status}:${check.renewal?.status ?? ""}`} check={check} onSaved={setState} />
      ))}
      <Heading>Before you sell</Heading>
      <TextField
        label={place.buyerAddressRequired ? "Business address for buyers" : "Business address for buyers (optional)"}
        value={address}
        onChange={setAddress}
        maxLength={300}
        multiline
        hint="Buyers can see this address. It can be somewhere other than your home."
      />
      <ChoiceCard multiple title="I confirm my kitchen is registered or permitted for the food I sell where I live." selected={kitchen} onPress={() => setKitchen((value) => !value)} />
      <ChoiceCard multiple title="I will keep my allergen information accurate." body={`${place.allergens.label} apply where you sell.`} selected={allergens} onPress={() => setAllergens((value) => !value)} />
      <Hint>Eki's checks don't replace local food rules. You stay responsible for following them.</Hint>
    </SetupScreen>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: "#FFFFFF", borderRadius: 16, borderWidth: 1, borderColor: "#ECECEC", padding: 16, gap: 10 },
  top: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  title: { flex: 1, color: "#282828", fontFamily: "Manrope-Bold", fontSize: 15, lineHeight: 21 },
  badge: { borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4 },
  badgeText: { fontFamily: "Manrope-SemiBold", fontSize: 12 },
  form: { gap: 14 },
});
