import React, { useCallback, useState } from "react";
import { ActivityIndicator, Alert, ScrollView, Share, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { goBackOrReplace } from "../../utils/navigation";
import { productService } from "../../services/productService";
import { Product } from "../../types/product";
import {
  ErrorState,
  FloatingCard,
  LoadingBlock,
  OutlineButton,
  PremiumHeader,
  PrimaryButton,
  StatusPill,
  premiumStyles,
} from "../../components/shared/PremiumBlocks";
import { DatePickerField } from "../../components/shared/DatePickerField";
import { getPublicStoreUrl } from "../../utils/shareLinks";
import { vendorService } from "../../services/vendorService";
import {
  regularDeliveriesService,
  FREQUENCY_LABELS,
  FULFILMENT_METHOD_LABELS,
  SUBSTITUTION_MODE_LABELS,
  type OfferFulfilmentMethod,
  type OfferSubstitutionMode,
  type SubscriptionFrequency,
} from "../../services/regularDeliveriesService";

const ALL_FREQUENCIES: SubscriptionFrequency[] = ["WEEKLY", "BIWEEKLY", "EVERY_4_WEEKS", "MONTHLY"];
const ALL_FULFILMENT_METHODS: OfferFulfilmentMethod[] = ["DELIVERY", "COLLECTION"];
const ALL_SUBSTITUTION_MODES: OfferSubstitutionMode[] = ["NO_SUBSTITUTION", "ASK_BUYER", "ALLOW_SIMILAR"];

export default function VendorRegularDeliveryOfferEditScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  // A new offer starts with what the vendor is signing up for (S02), and publishes from a review (S08).
  const [step, setStep] = useState<"intro" | "form" | "review" | "published">(id ? "form" : "intro");

  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [selectedProductIds, setSelectedProductIds] = useState<Set<string>>(new Set());
  const [frequencies, setFrequencies] = useState<Set<SubscriptionFrequency>>(new Set(["MONTHLY"]));
  const [substitutionPolicy, setSubstitutionPolicy] = useState("");
  const [substitutionMode, setSubstitutionMode] = useState<OfferSubstitutionMode>("ASK_BUYER");
  const [renewalCutoffHours, setRenewalCutoffHours] = useState("");
  const [fulfilmentMethod, setFulfilmentMethod] = useState<OfferFulfilmentMethod>("DELIVERY");
  const [preparationHours, setPreparationHours] = useState("");
  const [useDiscount, setUseDiscount] = useState(false);
  const [discountPercent, setDiscountPercent] = useState("");
  const [maxPriceIncreasePercent, setMaxPriceIncreasePercent] = useState("");
  const [pausedProductIds, setPausedProductIds] = useState<Set<string>>(new Set());
  const [pausingProductId, setPausingProductId] = useState<string | null>(null);
  // RD-10 fix: backend/buyer-side display already fully support a pause
  // reason + expected-return date — this vendor-facing trigger previously
  // collected neither, via a plain Alert.alert confirm with no room for
  // input. Only PAUSE needs these; resuming stays a single tap.
  const [pauseSheetProduct, setPauseSheetProduct] = useState<{ id: string; name: string } | null>(null);
  const [pauseReason, setPauseReason] = useState("");
  const [pauseExpectedReturnAt, setPauseExpectedReturnAt] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [offerId, setOfferId] = useState<string | null>(id ?? null);
  // Drives off offerId (set locally right after creating, below), not the
  // URL param directly — this screen used to router.replace() itself onto
  // its own route to pick up the new id, which is a real expo-router crash
  // trigger (confirmed via a production Sentry stack trace on the
  // identical pattern in app/(auth)/welcome.tsx: "Cannot read property
  // 'ErrorBoundary' of undefined" from getQualifiedRouteComponent when a
  // route replace()s itself). offerId already updates locally on create,
  // so isEdit just needed to read from it instead.
  const isEdit = Boolean(offerId);
  const [isActive, setIsActive] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const myProducts = await productService.getMyVendorProducts();
      setProducts(myProducts);

      if (id) {
        const offers = await regularDeliveriesService.listMyOffers();
        const existing = offers.find((o) => o.id === id);
        if (!existing) throw new Error("Offer not found");
        setTitle(existing.title);
        setDescription(existing.description ?? "");
        setSelectedProductIds(new Set(existing.products.map((p) => p.productId)));
        setPausedProductIds(new Set(existing.products.filter((p) => p.pausedAt).map((p) => p.productId)));
        setFrequencies(new Set(existing.frequencies));
        setSubstitutionPolicy(existing.substitutionPolicy ?? "");
        setSubstitutionMode(existing.substitutionMode ?? "ASK_BUYER");
        setRenewalCutoffHours(existing.renewalCutoffHours != null ? String(existing.renewalCutoffHours / 24) : "");
        setFulfilmentMethod(existing.fulfilmentMethod ?? "DELIVERY");
        setPreparationHours(existing.preparationHours != null ? String(existing.preparationHours) : "");
        setUseDiscount(existing.discountPercent != null);
        setDiscountPercent(existing.discountPercent != null ? String(existing.discountPercent) : "");
        setMaxPriceIncreasePercent(existing.maxPriceIncreaseApprovalBps != null ? String(existing.maxPriceIncreaseApprovalBps / 100) : "");
        setIsActive(existing.isActive);
        setOfferId(existing.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load this offer.");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const toggleProduct = (productId: string) => {
    setSelectedProductIds((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) next.delete(productId); else next.add(productId);
      return next;
    });
  };

  const toggleFrequency = (f: SubscriptionFrequency) => {
    setFrequencies((prev) => {
      const next = new Set(prev);
      if (next.has(f)) next.delete(f); else next.add(f);
      return next;
    });
  };

  const handleSave = async (publishAfter: boolean) => {
    if (!title.trim()) {
      Alert.alert("Title required", "Give this offer a name.");
      return;
    }
    if (selectedProductIds.size === 0) {
      Alert.alert("Select products", "Choose at least one product for this offer.");
      return;
    }
    if (frequencies.size === 0) {
      Alert.alert("Select a frequency", "Choose at least one delivery frequency.");
      return;
    }
    const trimmedCutoff = renewalCutoffHours.trim();
    const parsedCutoff = trimmedCutoff ? Number(trimmedCutoff) * 24 : undefined;
    if (trimmedCutoff && (!Number.isFinite(parsedCutoff) || (parsedCutoff as number) <= 0)) {
      Alert.alert("Invalid cutoff", "Enter a valid number of days, or leave it blank.");
      return;
    }
    const trimmedPrep = preparationHours.trim();
    const parsedPrep = trimmedPrep ? Number(trimmedPrep) : undefined;
    if (trimmedPrep && (!Number.isFinite(parsedPrep) || (parsedPrep as number) < 0)) {
      Alert.alert("Invalid preparation time", "Enter a valid number of hours, or leave it blank.");
      return;
    }
    let parsedDiscount: number | undefined;
    if (useDiscount) {
      const trimmedDiscount = discountPercent.trim();
      parsedDiscount = trimmedDiscount ? Number(trimmedDiscount) : undefined;
      if (!trimmedDiscount || !Number.isFinite(parsedDiscount) || (parsedDiscount as number) <= 0 || (parsedDiscount as number) > 90) {
        Alert.alert("Invalid discount", "Enter a discount percentage between 1 and 90.");
        return;
      }
    }
    const trimmedMaxIncrease = maxPriceIncreasePercent.trim();
    let parsedMaxIncreaseBps: number | undefined;
    if (trimmedMaxIncrease) {
      const pct = Number(trimmedMaxIncrease);
      if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
        Alert.alert("Invalid limit", "Enter a maximum price increase between 0 and 100%, or leave it blank.");
        return;
      }
      parsedMaxIncreaseBps = Math.round(pct * 100);
    }
    setSaving(true);
    try {
      const input = {
        title: title.trim(),
        description: description.trim() || undefined,
        productIds: Array.from(selectedProductIds),
        frequencies: Array.from(frequencies),
        substitutionPolicy: substitutionPolicy.trim() || undefined,
        substitutionMode,
        renewalCutoffHours: parsedCutoff,
        fulfilmentMethod,
        preparationHours: parsedPrep ?? (isEdit ? null : undefined),
        discountPercent: useDiscount ? parsedDiscount : (isEdit ? null : undefined),
        maxPriceIncreaseApprovalBps: parsedMaxIncreaseBps ?? (isEdit ? null : undefined),
      };
      let offer = offerId
        ? await regularDeliveriesService.updateOffer(offerId, input)
        : await regularDeliveriesService.createOffer(input);
      if (publishAfter && !offer.isActive) {
        offer = await regularDeliveriesService.publishOffer(offer.id);
      }
      setOfferId(offer.id);
      setIsActive(offer.isActive);
      if (publishAfter && offer.isActive) setStep("published");
      else Alert.alert("Saved", offer.isActive ? "Your changes are saved." : "Offer saved as a draft. Publish it when ready.");
    } catch (err) {
      Alert.alert("Couldn't save offer", err instanceof Error ? err.message : "Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const goToReview = () => {
    if (!title.trim()) return Alert.alert("Title required", "Give this offer a name.");
    if (selectedProductIds.size === 0) return Alert.alert("Select products", "Choose at least one product for this offer.");
    if (frequencies.size === 0) return Alert.alert("Select a frequency", "Choose at least one delivery frequency.");
    setStep("review");
  };

  const shareOffer = async () => {
    const profile = await vendorService.getMyProfile().catch(() => null);
    const link = getPublicStoreUrl({ storeSlug: profile?.storeSlug });
    await Share.share({ message: `${title.trim()}: subscribe to repeat foodstuff deliveries from my store on Eki. ${link}` }).catch(() => undefined);
  };

  const handleTogglePauseProduct = (productId: string, productName: string) => {
    if (!offerId) return;
    const isPaused = pausedProductIds.has(productId);
    if (isPaused) {
      void runProductPauseToggle(productId, () => regularDeliveriesService.resumeOfferProduct(offerId, productId));
      return;
    }
    setPauseReason("");
    setPauseExpectedReturnAt(null);
    setPauseSheetProduct({ id: productId, name: productName });
  };

  const confirmPauseProduct = async () => {
    if (!offerId || !pauseSheetProduct) return;
    const { id: productId } = pauseSheetProduct;
    await runProductPauseToggle(productId, () =>
      regularDeliveriesService.pauseOfferProduct(offerId, productId, pauseReason.trim() || undefined, pauseExpectedReturnAt ?? undefined),
    );
    setPauseSheetProduct(null);
    setPauseReason("");
    setPauseExpectedReturnAt(null);
  };

  const runProductPauseToggle = async (productId: string, action: () => Promise<unknown>) => {
    setPausingProductId(productId);
    try {
      await action();
      setPausedProductIds((prev) => {
        const next = new Set(prev);
        if (next.has(productId)) next.delete(productId); else next.add(productId);
        return next;
      });
    } catch (err) {
      Alert.alert("Couldn't update this product", err instanceof Error ? err.message : "Please try again.");
    } finally {
      setPausingProductId(null);
    }
  };

  const handleUnpublish = async () => {
    if (!offerId) return;
    setPublishing(true);
    try {
      const offer = await regularDeliveriesService.unpublishOffer(offerId);
      setIsActive(offer.isActive);
    } catch (err) {
      Alert.alert("Couldn't update offer", err instanceof Error ? err.message : "Please try again.");
    } finally {
      setPublishing(false);
    }
  };

  return (
    <View style={premiumStyles.page}>
      <PremiumHeader title={isEdit ? "Edit offer" : "New offer"} onBack={() => goBackOrReplace(router, "/(vendor)/regular-deliveries" as any)} />

      {loading ? (
        <LoadingBlock />
      ) : error ? (
        <View style={premiumStyles.block}><ErrorState message={error} onRetry={() => void load()} /></View>
      ) : (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={[premiumStyles.scrollContent, { paddingTop: 18 }]} showsVerticalScrollIndicator={false}>
          <View style={[premiumStyles.block, { gap: 14 }]}>
            {step === "intro" ? (
              <FloatingCard style={{ gap: 12 }}>
                <Text style={styles.sectionTitle}>Create a Foodstuff Subscription offer</Text>
                <Text style={styles.fieldHint}>Buyers will choose eligible foodstuff, select a frequency and authorise repeat payments.</Text>
                <Text style={styles.fieldHint}>You remain responsible for confirming stock and preparing every paid renewal.</Text>
                <Text style={styles.label}>How it works</Text>
                <Text style={styles.fieldHint}>1. Choose eligible foodstuff</Text>
                <Text style={styles.fieldHint}>2. Select the frequencies you support</Text>
                <Text style={styles.fieldHint}>3. Set pricing and fulfilment rules</Text>
                <Text style={styles.fieldHint}>4. Review and publish your offer</Text>
                <Text style={styles.label}>You must not prepare a renewal until its payment is verified.</Text>
                <PrimaryButton label="Get started" onPress={() => setStep("form")} />
              </FloatingCard>
            ) : step === "review" ? (
              <FloatingCard style={{ gap: 10 }}>
                <Text style={styles.sectionTitle}>Review Foodstuff Subscription offer</Text>
                <Text style={styles.label}>Eligible foodstuff</Text><Text style={styles.fieldHint}>{selectedProductIds.size}</Text>
                <Text style={styles.label}>Frequencies</Text><Text style={styles.fieldHint}>{Array.from(frequencies).map((f) => FREQUENCY_LABELS[f]).join(", ")}</Text>
                <Text style={styles.label}>Applied subscription discount</Text><Text style={styles.fieldHint}>{useDiscount && discountPercent.trim() ? `${discountPercent.trim()}%` : "No discount"}</Text>
                <Text style={styles.label}>Fulfilment</Text><Text style={styles.fieldHint}>{FULFILMENT_METHOD_LABELS[fulfilmentMethod]}</Text>
                <Text style={styles.label}>Preparation time</Text><Text style={styles.fieldHint}>{preparationHours.trim() ? `${preparationHours.trim()} hours` : "Not set"}</Text>
                <Text style={styles.label}>Renewal cutoff</Text><Text style={styles.fieldHint}>{renewalCutoffHours.trim() ? `${renewalCutoffHours.trim()} days before renewal` : "Standard cutoff"}</Text>
                <Text style={styles.fieldHint}>Buyers can pause, skip or cancel according to your displayed terms.</Text>
                <PrimaryButton label="Publish offer" onPress={() => void handleSave(true)} loading={saving} />
                <OutlineButton label="Edit" onPress={() => setStep("form")} disabled={saving} />
              </FloatingCard>
            ) : step === "published" ? (
              <FloatingCard style={{ gap: 12 }}>
                <Text style={styles.sectionTitle}>Your Foodstuff Subscription offer is live</Text>
                <Text style={styles.fieldHint}>Buyers can now subscribe to repeat foodstuff deliveries from your store.</Text>
                <PrimaryButton label="Share offer" onPress={() => void shareOffer()} />
                <OutlineButton label="View offer" onPress={() => setStep("form")} />
                <OutlineButton label="Return to dashboard" onPress={() => router.replace("/(vendor)/regular-deliveries" as any)} />
              </FloatingCard>
            ) : (
              <>
            <FloatingCard style={{ gap: 14 }}>
              <View>
                <Text style={styles.label}>Title</Text>
                <TextInput style={styles.input} placeholder="e.g. Monthly Staples Box" placeholderTextColor="#8AA194" value={title} onChangeText={setTitle} />
              </View>
              <View>
                <Text style={styles.label}>Description (optional)</Text>
                <TextInput style={[styles.input, styles.inputMultiline]} placeholder="Tell buyers what's included" placeholderTextColor="#8AA194" value={description} onChangeText={setDescription} multiline />
              </View>
              <View>
                <Text style={styles.label}>Choose delivery frequencies</Text>
                <Text style={styles.fieldHint}>Select every frequency your store can support.</Text>
                <View style={styles.chipRow}>
                  {ALL_FREQUENCIES.map((f) => (
                    <TouchableOpacity key={f} onPress={() => toggleFrequency(f)} activeOpacity={0.85} style={[styles.chip, frequencies.has(f) && styles.chipActive]}>
                      <Text style={[styles.chipText, frequencies.has(f) && styles.chipTextActive]}>{FREQUENCY_LABELS[f]}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            </FloatingCard>

            <View>
              <Text style={styles.sectionTitle}>Set pricing rules</Text>
              <FloatingCard style={{ gap: 14 }}>
                <TouchableOpacity onPress={() => setUseDiscount((v) => !v)} activeOpacity={0.85} style={styles.checkRow}>
                  <Ionicons name={useDiscount ? "checkbox" : "square-outline"} size={20} color={useDiscount ? "#076B51" : "#C7D2CB"} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.checkRowLabel}>Offer a Foodstuff Subscription discount</Text>
                    <Text style={styles.fieldHint}>Off will use current product prices at each renewal.</Text>
                  </View>
                </TouchableOpacity>
                {useDiscount ? (
                  <View>
                    <Text style={styles.label}>Discount percentage</Text>
                    <TextInput style={styles.input} placeholder="e.g. 10" placeholderTextColor="#8AA194" value={discountPercent} onChangeText={setDiscountPercent} keyboardType="number-pad" />
                  </View>
                ) : null}
                <View>
                  <Text style={styles.label}>Maximum price increase without buyer approval (optional)</Text>
                  <TextInput style={styles.input} placeholder="e.g. 5" placeholderTextColor="#8AA194" value={maxPriceIncreasePercent} onChangeText={setMaxPriceIncreasePercent} keyboardType="number-pad" />
                  <Text style={styles.fieldHint}>Buyers must approve changes above this limit before payment. Leave blank to use Eki's default.</Text>
                </View>
              </FloatingCard>
            </View>

            <View>
              <Text style={styles.sectionTitle}>Set fulfilment rules</Text>
              <FloatingCard style={{ gap: 14 }}>
                <View>
                  <Text style={styles.label}>Fulfilment method</Text>
                  <View style={styles.chipRow}>
                    {ALL_FULFILMENT_METHODS.map((m) => (
                      <TouchableOpacity key={m} onPress={() => setFulfilmentMethod(m)} activeOpacity={0.85} style={[styles.chip, fulfilmentMethod === m && styles.chipActive]}>
                        <Text style={[styles.chipText, fulfilmentMethod === m && styles.chipTextActive]}>{FULFILMENT_METHOD_LABELS[m]}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
                <View>
                  <Text style={styles.label}>Order preparation time, in hours (optional)</Text>
                  <TextInput style={styles.input} placeholder="e.g. 24" placeholderTextColor="#8AA194" value={preparationHours} onChangeText={setPreparationHours} keyboardType="number-pad" />
                </View>
                <View>
                  <Text style={styles.label}>Cancellation cutoff, days before renewal (optional)</Text>
                  <TextInput style={styles.input} placeholder="e.g. 2" placeholderTextColor="#8AA194" value={renewalCutoffHours} onChangeText={setRenewalCutoffHours} keyboardType="number-pad" accessibilityLabel="Cancellation cutoff in days before renewal" />
                  <Text style={styles.fieldHint}>Buyers can edit their basket before the displayed cutoff, skip a future unpaid renewal, pause future deliveries and cancel future unpaid renewals.</Text>
                  <Text style={styles.fieldHint}>Changes made after the cutoff may apply to the following renewal.</Text>
                  <Text style={styles.fieldHint}>A cancellation does not cancel an order that has already been paid or dispatched.</Text>
                </View>
                <View>
                  <Text style={styles.label}>Substitution policy</Text>
                  <View style={styles.chipRowWrap}>
                    {ALL_SUBSTITUTION_MODES.map((mode) => (
                      <TouchableOpacity key={mode} onPress={() => setSubstitutionMode(mode)} activeOpacity={0.85} style={[styles.chip, substitutionMode === mode && styles.chipActive]}>
                        <Text style={[styles.chipText, substitutionMode === mode && styles.chipTextActive]}>{SUBSTITUTION_MODE_LABELS[mode]}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
                {substitutionMode === "ALLOW_SIMILAR" ? (
                  <View>
                    <Text style={styles.label}>Substitution details (optional)</Text>
                    <TextInput style={[styles.input, styles.inputMultiline]} placeholder="What happens if an item is out of stock?" placeholderTextColor="#8AA194" value={substitutionPolicy} onChangeText={setSubstitutionPolicy} multiline />
                  </View>
                ) : null}
              </FloatingCard>
            </View>

            <View>
              <Text style={styles.sectionTitle}>Eligible foodstuff</Text>
              <Text style={styles.fieldHint}>Select the products buyers can add to a Foodstuff Subscription.</Text>
              {products.length === 0 ? (
                <FloatingCard>
                  <Text style={styles.emptyProductsText}>No eligible foodstuff. Add available foodstuff before creating a Foodstuff Subscription offer.</Text>
                </FloatingCard>
              ) : (
                <FloatingCard style={{ padding: 0, overflow: "hidden" }}>
                  {products.map((p, index) => {
                    const selected = selectedProductIds.has(p.id);
                    const isPaused = pausedProductIds.has(p.id);
                    return (
                      <View key={p.id} style={[styles.productRow, index > 0 && styles.productRowBorder]}>
                        <TouchableOpacity onPress={() => toggleProduct(p.id)} activeOpacity={0.85} style={styles.productRowTouchable}>
                          <Ionicons name={selected ? "checkbox" : "square-outline"} size={20} color={selected ? "#076B51" : "#C7D2CB"} />
                          <Text style={styles.productLabel} numberOfLines={1}>{p.name}</Text>
                          {isPaused ? <StatusPill label="Paused" tone="warning" /> : null}
                        </TouchableOpacity>
                        {offerId && selected ? (
                          <TouchableOpacity accessibilityRole="button" accessibilityLabel={isPaused ? "Resume" : "Pause"}
                            onPress={() => handleTogglePauseProduct(p.id, p.name)}
                            disabled={pausingProductId === p.id}
                            activeOpacity={0.85}
                            style={styles.pauseProductBtn}
                          >
                            {pausingProductId === p.id ? (
                              <ActivityIndicator size="small" color="#076B51" />
                            ) : (
                              <Ionicons name={isPaused ? "play-outline" : "pause-outline"} size={16} color="#076B51" />
                            )}
                          </TouchableOpacity>
                        ) : null}
                      </View>
                    );
                  })}
                </FloatingCard>
              )}
            </View>

            {pauseSheetProduct ? (
              <FloatingCard style={{ gap: 14 }}>
                <Text style={styles.sectionTitle}>Pause &ldquo;{pauseSheetProduct.name}&rdquo;?</Text>
                <Text style={styles.fieldHint}>New subscriptions will be stopped and affected buyers will be notified. It won&apos;t be included in any subscriber&apos;s next renewal until you resume it.</Text>
                <View>
                  <Text style={styles.label}>Reason (optional, shown to buyers)</Text>
                  <TextInput
                    style={[styles.input, styles.inputMultiline]}
                    value={pauseReason}
                    onChangeText={setPauseReason}
                    placeholder="e.g. Temporarily out of stock"
                    placeholderTextColor="#8AA194"
                    multiline
                  />
                </View>
                <DatePickerField
                  label="Expected return date (optional)"
                  value={pauseExpectedReturnAt}
                  onChange={setPauseExpectedReturnAt}
                  minimumDate={new Date()}
                  placeholder="Choose a date, or leave blank"
                />
                <OutlineButton label="Cancel" onPress={() => setPauseSheetProduct(null)} disabled={pausingProductId === pauseSheetProduct.id} />
                <PrimaryButton
                  label="Pause this product"
                  onPress={() => void confirmPauseProduct()}
                  loading={pausingProductId === pauseSheetProduct.id}
                  disabled={pausingProductId === pauseSheetProduct.id}
                />
              </FloatingCard>
            ) : null}

            {isActive ? (
              <>
                <Text style={styles.fieldHint}>Changes to pricing, availability or fulfilment cannot silently rewrite already-paid orders.</Text>
                <PrimaryButton label="Save permitted changes" onPress={() => void handleSave(false)} loading={saving} />
                <OutlineButton label="Unpublish" onPress={() => void handleUnpublish()} loading={publishing} />
              </>
            ) : (
              <>
                <PrimaryButton label="Review offer" onPress={goToReview} />
                <OutlineButton label="Save as draft" onPress={() => void handleSave(false)} loading={saving} />
              </>
            )}
              </>
            )}
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 12, fontFamily: "Manrope-SemiBold", color: "#516A60", marginBottom: 8 },
  fieldHint: { fontSize: 11, fontFamily: "Outfit-Regular", color: "#8AA194", marginTop: 6 },
  input: { backgroundColor: "#F4F6F5", borderRadius: 16, paddingHorizontal: 14, paddingVertical: 13, fontSize: 14, fontFamily: "Outfit-Regular", color: "#151E1B" },
  inputMultiline: { minHeight: 70, textAlignVertical: "top" },
  sectionTitle: { fontSize: 15, fontFamily: "Manrope-ExtraBold", color: "#12221A", marginBottom: 10 },
  emptyProductsText: { fontSize: 13, fontFamily: "Outfit-Regular", color: "#6A7B72", lineHeight: 19 },
  productRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, paddingHorizontal: 16, paddingVertical: 13 },
  productRowTouchable: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12 },
  productRowBorder: { borderTopWidth: 1, borderTopColor: "#F0F0F0" },
  productLabel: { flex: 1, fontSize: 13, fontFamily: "Manrope-SemiBold", color: "#151E1B" },
  pauseProductBtn: { width: 34, height: 34, borderRadius: 12, backgroundColor: "#F4F6F5", alignItems: "center", justifyContent: "center" },
  checkRow: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  checkRowLabel: { fontSize: 13, fontFamily: "Manrope-SemiBold", color: "#151E1B" },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chipRowWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 14, backgroundColor: "#F4F6F5" },
  chipActive: { backgroundColor: "#076B51" },
  chipText: { fontSize: 12, fontFamily: "Manrope-Bold", color: "#516A60" },
  chipTextActive: { color: "#FFFFFF" },
});
