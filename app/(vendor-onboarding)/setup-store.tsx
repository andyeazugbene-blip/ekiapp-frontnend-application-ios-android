import React, { useEffect, useMemo, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { useRouter } from "expo-router";
import { useOnboardingStore } from "../../stores/onboardingStore";
import { useAuthStore } from "../../stores/authStore";
import { homeCookService } from "../../services/homeCookService";
import { vendorService } from "../../services/vendorService";
import { COUNTRIES, countryCodeForName, countryDisplayName, getCitiesForCountry } from "../../utils/countries";
import { CountrySelectField } from "../../components/shared/CountrySelectField";
import {
  FieldLabel,
  FormCard,
  OnboardingHeader,
  PrimaryButton,
  SelectBox,
} from "../../components/onboarding/FigmaNativeUI";

export default function SetupStoreScreen() {
  const router = useRouter();
  const { storeDetails, updateStoreDetails, sellingChoice } = useOnboardingStore();
  const { user, checkAuth } = useAuthStore();
  const isVendor = user?.role === "vendor";
  const vendorUser = isVendor ? (user as any) : null;

  const [storeName, setStoreName] = useState(storeDetails.storeName || vendorUser?.storeName || "");
  // No default market — Eki has no product rule requiring one, and a silent
  // default (this used to be "Nigeria"/"Lagos") let a vendor complete
  // onboarding without ever consciously picking a market, in a country that
  // was never actually approved for launch. Require explicit selection
  // instead (enforced below in handleContinue). A vendor may now serve more
  // than one approved market — the first one picked (in the list's order)
  // becomes their primary market/currency.
  const [markets, setMarkets] = useState<string[]>(vendorUser?.country ? [vendorUser.country] : []);
  const [city, setCity] = useState<string>(vendorUser?.city || "");
  const [description, setDescription] = useState(storeDetails.description || vendorUser?.storeDescription || "");
  const [submitting, setSubmitting] = useState(false);
  // Client correction: Hero's "Suppliers" card sends a brand-new user here
  // (a Supplier still needs a real Eki vendor/store identity for payouts —
  // that's the existing schema, not something invented for this screen) —
  // read once so the copy below is honest about why they're here, and so
  // completion skips the retail-only onboarding steps (delivery zones,
  // first product) that a Community Buy supplier has no use for.

  // markets[0] is whichever market was picked first — that's the primary
  // market/currency, matching exactly what the backend does with the same
  // array (see vendorsService.createVendor).
  const primaryCountry = markets[0] ?? "";
  const cityOptions = useMemo(() => getCitiesForCountry(primaryCountry), [primaryCountry]);

  const toggleMarket = (name: string) => {
    setMarkets((current) => (current.includes(name) ? current.filter((m) => m !== name) : [...current, name]));
  };

  useEffect(() => {
    if (vendorUser?.storeName && !storeName) setStoreName(vendorUser.storeName);
    if (vendorUser?.storeDescription && !description) setDescription(vendorUser.storeDescription);
  }, [vendorUser?.storeName, vendorUser?.storeDescription, storeName, description]);

  // Every "start selling" link lands here, so this is where a new seller is
  // first asked what they want to sell. If the question can't be loaded, or
  // Home Cook isn't open, this screen works exactly as before.
  const newSeller = user?.hasVendor !== true;
  useEffect(() => {
    if (!newSeller) return;
    // Picked "Home cook meals" on the first screen: their set-up starts with the kitchen.
    if (sellingChoice === "HOME_COOK") {
      router.replace("/(vendor-onboarding)/kitchen" as any);
      return;
    }
    if (sellingChoice) return;
    let active = true;
    homeCookService.state().then(
      (state) => {
        if (active && state.enabled) router.replace("/(vendor-onboarding)/what-to-sell" as any);
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [newSeller, sellingChoice, router]);

  // When the primary market changes, ensure city stays consistent.
  useEffect(() => {
    if (cityOptions.length === 0) return;
    if (!cityOptions.includes(city)) {
      setCity(cityOptions[0]);
    }
  }, [primaryCountry, cityOptions, city]);

  const handleContinue = async () => {
    if (!storeName.trim()) {
      Alert.alert("Missing details", "Store name is required.");
      return;
    }
    if (markets.length === 0) {
      Alert.alert("Missing details", "Please select at least one market you serve.");
      return;
    }

    setSubmitting(true);
    updateStoreDetails({ storeName: storeName.trim(), description: description.trim() });

    try {
      const shouldCreateProfile =
        !isVendor ||
        !vendorUser?.storeName ||
        !vendorUser?.storeSlug;

      if (shouldCreateProfile) {
        await vendorService.createVendorProfile({
          storeName: storeName.trim(),
          description: description.trim() || undefined,
          markets,
          city: city || undefined,
        });
        await checkAuth();
      } else {
        try {
          // Editing an existing vendor's PRIMARY market here (secondary
          // markets are managed on the dedicated "Markets you serve" screen
          // in the vendor profile, via /vendors/me/markets) — country stays
          // a single value for this update path, matching the backend's
          // PATCH /vendors/me contract.
          await vendorService.updateMyProfile({
            storeName: storeName.trim(),
            description: description.trim() || undefined,
            country: primaryCountry || undefined,
            city: city || undefined,
          });
        } catch (err) {
          const message = err instanceof Error ? err.message.toLowerCase() : "";
          if (!message.includes("vendor profile")) {
            throw err;
          }

          await vendorService.createVendorProfile({
            storeName: storeName.trim(),
            description: description.trim() || undefined,
            markets,
            city: city || undefined,
          });
          await checkAuth();
        }
      }
      useAuthStore.getState().setLastDestination("sell");
      router.push("/(vendor-onboarding)/business-info" as any);
    } catch (err) {
      Alert.alert(
        "Could not save store",
        err instanceof Error ? err.message : "Could not save store details. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.container}>
      <StatusBar style="light" />
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.flex}
      >
        <OnboardingHeader
          activeSegments={1}
          subtitle="This is how buyers will identify your store"
          title="Set up your store"
        />

        <FormCard>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.scrollBody}
            showsVerticalScrollIndicator={false}
          >
            <Text style={styles.sectionTitle}>Store Setup</Text>
            <Text style={styles.sectionSubtitle}>This is how buyers will identify your store</Text>

            <View style={styles.fieldGroup}>
              <FieldLabel>Store name</FieldLabel>
              <TextInput
                onChangeText={setStoreName}
                placeholder="e.g. Mama's kitchen"
                placeholderTextColor="#858585"
                style={styles.input}
                value={storeName}
              />
            </View>

            <View style={styles.fieldGroup}>
              <FieldLabel>Markets you serve:</FieldLabel>
              <Text style={styles.marketsHint}>
                Select every approved market you sell in. The first one you pick is your primary market and currency.
              </Text>
              <CountrySelectField
                options={COUNTRIES}
                value={null}
                onSelect={() => {}}
                values={markets.map(countryCodeForName).filter((code): code is string => !!code)}
                onToggle={(code) => toggleMarket(countryDisplayName(code))}
                placeholder="Choose your markets"
                sheetTitle="Markets you serve"
                accessibilityLabel={markets.length > 0 ? `Markets: ${markets.join(", ")}` : "Choose your markets"}
              />
            </View>

            <View style={styles.fieldGroup}>
              <FieldLabel>City:</FieldLabel>
              <SelectBox
                value={city}
                options={cityOptions}
                onChange={setCity}
                title="Select city"
                placeholder={cityOptions.length ? "Select city" : "Pick a market first"}
                disabled={cityOptions.length === 0}
              />
            </View>

            <View style={styles.fieldGroup}>
              <FieldLabel>Store Description</FieldLabel>
              <TextInput
                multiline
                onChangeText={setDescription}
                placeholder="Tell buyers what you sell.."
                placeholderTextColor="#858585"
                style={styles.description}
                textAlignVertical="top"
                value={description}
              />
            </View>

            <View style={{ flex: 1, minHeight: 20 }} />
            <PrimaryButton
              disabled={submitting}
              onPress={handleContinue}
              title={submitting ? "Saving..." : "Continue"}
            />
            <View style={{ height: 12 }} />
          </ScrollView>
        </FormCard>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#076B51" },
  flex: { flex: 1 },
  scrollBody: { flexGrow: 1, paddingBottom: 16 },
  sectionTitle: { color: "#1A1A1A", fontFamily: "Manrope-Bold", fontSize: 18 },
  sectionSubtitle: {
    color: "#858585",
    fontFamily: "Outfit-Regular",
    fontSize: 13,
    marginTop: 6,
    marginBottom: 22,
  },
  fieldGroup: { marginBottom: 16 },
  input: {
    height: 50,
    borderRadius: 12,
    backgroundColor: "#F4F4F4",
    color: "#282828",
    fontFamily: "Outfit-Regular",
    fontSize: 14,
    paddingHorizontal: 18,
  },
  row: { flexDirection: "row", gap: 12, marginBottom: 16 },
  halfField: { flex: 1 },
  marketsHint: {
    color: "#858585",
    fontFamily: "Outfit-Regular",
    fontSize: 12,
    marginTop: 4,
    marginBottom: 10,
  },
  description: {
    minHeight: 160,
    borderRadius: 12,
    backgroundColor: "#F4F4F4",
    color: "#282828",
    fontFamily: "Outfit-Regular",
    fontSize: 14,
    paddingHorizontal: 18,
    paddingTop: 16,
  },
});

