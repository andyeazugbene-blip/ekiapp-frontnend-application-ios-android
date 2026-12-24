import React, { useCallback, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";

import { AddButton, Card, Tick } from "../../components/home-cook/KitchenInputs";
import { AskFirst, KitchenButton, Row } from "../../components/home-cook/KitchenRows";
import { ErrorText, FieldTitle, Hint, SetupScreen, TextField } from "../../components/home-cook/SetupUI";
import { CountrySelectField } from "../../components/shared/CountrySelectField";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { addressService, type SavedAddress } from "../../services/addressService";
import { useLaunchSettings } from "../../services/launchSettingsService";
import { buyerCountries, buyerCountryCode, countryDisplayName } from "../../utils/countries";
import { classifyFailure } from "../../utils/disputeHelpers";
import { goBackOrReplace } from "../../utils/navigation";

const TITLE = "Saved addresses";
interface Draft { id: string | null; recipientName: string; line1: string; line2: string; city: string; postalCode: string; country: string; phone: string; isDefault: boolean }
const draftOf = (entry: SavedAddress | null, country: string): Draft => ({
  id: entry?.id ?? null,
  recipientName: entry?.recipientName ?? "",
  line1: entry?.line1 ?? "",
  line2: entry?.line2 ?? "",
  city: entry?.city ?? "",
  postalCode: entry?.postalCode ?? "",
  country: entry?.country ?? country,
  phone: entry?.phone ?? "",
  isDefault: entry?.isDefault ?? false,
});
const missingFrom = (draft: Draft): string | null => {
  if (!draft.recipientName.trim()) return "Add the name of the person receiving it.";
  if (!draft.line1.trim()) return "Add the house number and street.";
  if (!draft.city.trim()) return "Add the town or city.";
  if (!draft.postalCode.trim()) return "Add the postcode.";
  return draft.country ? null : "Choose the country.";
};

/** G02: where this buyer's orders go. The same list is offered at checkout. */
export default function SavedAddressesScreen() {
  const router = useRouter();
  const { ukLaunchMode, launchMarket, localCountries = [] } = useLaunchSettings();
  // One launch country needs no question, unless a second one is open.
  const countries = buyerCountries(localCountries).filter((country) => !ukLaunchMode || country.code === launchMarket || localCountries.includes(country.code));
  const [items, setItems] = useState<SavedAddress[] | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [removing, setRemoving] = useState<SavedAddress | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setFailure(null);
    try {
      setItems(await addressService.getAddresses());
    } catch (err) {
      setFailure(err);
    }
  }, []);
  useFocusEffect(useCallback(() => void load(), [load]));

  const leave = () => goBackOrReplace(router, "/(buyer)/profile" as never);
  const close = () => {
    setDraft(null);
    setError(null);
  };
  if (failure) return <SetupScreen title={TITLE} onBack={leave}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!items) return <SetupScreen title={TITLE} onBack={leave}><LoadingState label="Loading..." /></SetupScreen>;

  const change = (part: Partial<Draft>) => {
    setError(null);
    setDraft((current) => (current ? { ...current, ...part } : current));
  };
  const run = async (work: () => Promise<unknown>, done: () => void) => {
    setBusy(true);
    setError(null);
    try {
      await work();
      setItems(await addressService.getAddresses());
      done();
    } catch (err) {
      setError(err instanceof Error ? err.message : "We couldn't save this. Try again.");
    } finally {
      setBusy(false);
    }
  };
  const save = () => {
    if (!draft) return;
    const missing = missingFrom(draft);
    if (missing) return setError(missing);
    const { id, isDefault, ...typed } = draft;
    // An empty second line or phone number is sent, so clearing one really clears it.
    const values = Object.fromEntries(Object.entries(typed).map(([key, value]) => [key, value.trim()])) as Omit<Draft, "id" | "isDefault">;
    const input = { ...values, ...(isDefault ? { isDefault } : {}) };
    void run(() => (id ? addressService.updateAddress(id, input) : addressService.createAddress({ ...input, isDefault })), close);
  };

  if (draft) {
    const saved = items.find((entry) => entry.id === draft.id);
    return (
      <SetupScreen title={draft.id ? "Edit address" : "Add an address"} onBack={close} action="Save address" onAction={save} busy={busy} error={error}>
        <TextField label="Full name" value={draft.recipientName} onChange={(recipientName) => change({ recipientName })} autoCapitalize="words" maxLength={100} />
        <TextField label="House number and street" value={draft.line1} onChange={(line1) => change({ line1 })} maxLength={150} />
        <TextField label="Flat, building or area (optional)" value={draft.line2} onChange={(line2) => change({ line2 })} maxLength={150} />
        <TextField label="Town or city" value={draft.city} onChange={(city) => change({ city })} maxLength={100} />
        <TextField label="Postcode" value={draft.postalCode} onChange={(postalCode) => change({ postalCode })} autoCapitalize="characters" maxLength={20} />
        {countries.length < 2 ? null : (
          <View style={styles.field}>
            <FieldTitle>Country</FieldTitle>
            <CountrySelectField options={countries} value={buyerCountryCode(draft.country)} onSelect={(code) => change({ country: countryDisplayName(code) })} sheetTitle="Choose a country" accessibilityLabel="Country" />
          </View>
        )}
        <TextField label="Phone (optional)" value={draft.phone} onChange={(phone) => change({ phone })} keyboardType="phone-pad" maxLength={30} hint="Used only if the seller or courier can't find you." />
        {saved?.isDefault || items.length === 0 ? null : <Tick label="Use this address first" on={draft.isDefault} onChange={(isDefault) => change({ isDefault })} />}
      </SetupScreen>
    );
  }

  const start = (entry: SavedAddress | null) => setDraft(draftOf(entry, ukLaunchMode ? countryDisplayName(launchMarket) : ""));
  return (
    <SetupScreen title={TITLE} subtitle="Choose one of these at checkout" onBack={leave}>
      {error && !removing ? <ErrorText>{error}</ErrorText> : null}
      {items.length === 0 ? <Hint>Save an address once and pick it every time you order.</Hint> : null}
      {items.map((entry) => (
        <Card key={entry.id}>
          <Row
            icon="location-outline"
            title={entry.recipientName}
            lines={[[entry.line1, entry.line2].filter(Boolean).join(", "), [entry.city, entry.postalCode].filter(Boolean).join(" "), entry.country, entry.phone]}
            pill={entry.isDefault ? { text: "Used first", tone: "good" } : undefined}
          />
          {removing?.id === entry.id ? (
            <>
              {error ? <ErrorText>{error}</ErrorText> : null}
              <AskFirst question="Remove this address?" body="Orders you've already placed keep their address." yes="Remove address" no="Keep it" busy={busy} onYes={() => void run(() => addressService.deleteAddress(entry.id), () => setRemoving(null))} onNo={() => { setRemoving(null); setError(null); }} />
            </>
          ) : (
            <View style={styles.actions}>
              <View style={styles.action}><KitchenButton title="Edit" line onPress={() => start(entry)} /></View>
              <View style={styles.action}><KitchenButton title="Remove" line onPress={() => { setError(null); setRemoving(entry); }} /></View>
            </View>
          )}
        </Card>
      ))}
      <AddButton title="Add an address" onPress={() => start(null)} />
    </SetupScreen>
  );
}

const styles = StyleSheet.create({
  field: { gap: 8 },
  actions: { flexDirection: "row", gap: 10 },
  action: { flex: 1 },
});
