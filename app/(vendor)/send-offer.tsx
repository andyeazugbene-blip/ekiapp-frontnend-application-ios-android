import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { buyerService, type VendorBuyerSummary } from "../../services/buyerService";
import { marketingService, OFFER_EXCLUSION_LABELS, type OfferAudience, type OfferAudienceBreakdown, type OfferExclusionReason } from "../../services/marketingService";
import { productService } from "../../services/productService";
import type { Product } from "../../types/product";
import { goBackOrReplace } from "../../utils/navigation";
import { FloatingCard, PremiumHeader, PrimaryButton, premiumStyles } from "../../components/shared/PremiumBlocks";

const AUDIENCES: { id: OfferAudience; label: string; helper: string }[] = [
  { id: "all_buyers", label: "All buyers", helper: "Every buyer with order history in your store." },
  { id: "last_30_days", label: "Last 30 days buyers", helper: "Buyers with recent paid orders from your store." },
  { id: "repeat_buyers", label: "Repeat Buyers", helper: "Buyers with two or more orders." },
  { id: "inactive_buyers", label: "Inactive Buyers", helper: "Buyers without an order in the last 30 days." },
  { id: "bought_specific_product", label: "Bought Specific Product", helper: "Buyers who ordered the selected product." },
  { id: "first_time_buyers", label: "First-Time Buyers", helper: "Buyers with exactly one order." },
  { id: "top_customers", label: "Top Customers", helper: "Highest-spending buyers from your real order history." },
  { id: "specific_buyer", label: "Specific buyer", helper: "Send to one selected buyer only." },
];

function exclusionText(excluded: OfferAudienceBreakdown["excluded"]): string {
  return (Object.entries(excluded) as [OfferExclusionReason, number][])
    .filter(([, count]) => count > 0)
    .map(([reason, count]) => `${count} ${OFFER_EXCLUSION_LABELS[reason] ?? reason}`)
    .join(", ");
}

export default function SendOfferScreen() {
  const router = useRouter();
  const { buyerId: paramBuyerId, audience: paramAudience } = useLocalSearchParams<{ buyerId?: string; audience?: string }>();
  // Screens that point at a group (e.g. "Inactive 30d" on Insights) open the offer aimed at that group.
  const initialAudience = AUDIENCES.find((option) => option.id === paramAudience)?.id;

  const [audience, setAudience] = useState<OfferAudience>(paramBuyerId ? "specific_buyer" : initialAudience ?? "all_buyers");
  const [buyers, setBuyers] = useState<VendorBuyerSummary[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loadingBuyers, setLoadingBuyers] = useState(true);
  const [buyersError, setBuyersError] = useState(false);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [selectedBuyerId, setSelectedBuyerId] = useState<string | undefined>(paramBuyerId);
  const [selectedProductId, setSelectedProductId] = useState<string | undefined>();
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  // Shown on the screen rather than in an Alert, which does nothing in the web build.
  const [sentSummary, setSentSummary] = useState<string[] | null>(null);
  const [preview, setPreview] = useState<OfferAudienceBreakdown | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const loadBuyers = useCallback(() => {
    setLoadingBuyers(true);
    setBuyersError(false);
    buyerService
      .listMyBuyers()
      .then((list) => setBuyers(list ?? []))
      .catch(() => setBuyersError(true))
      .finally(() => setLoadingBuyers(false));
  }, []);

  useEffect(() => {
    loadBuyers();
  }, [loadBuyers]);

  useEffect(() => {
    productService
      .getMyVendorProducts()
      .then((list) => setProducts((list ?? []).filter((product) => product.status !== "out_of_stock")))
      .catch(() => {})
      .finally(() => setLoadingProducts(false));
  }, []);

  useEffect(() => {
    if (audience === "specific_buyer" && !selectedBuyerId && buyers.length > 0) {
      setSelectedBuyerId(buyers[0].id);
    }
  }, [audience, buyers, selectedBuyerId]);

  const selectedBuyer = useMemo(
    () => buyers.find((b) => b.id === selectedBuyerId) ?? null,
    [buyers, selectedBuyerId]
  );

  const selectedAudience = useMemo(
    () => AUDIENCES.find((option) => option.id === audience) ?? AUDIENCES[0],
    [audience],
  );

  // Who the offer will reach, from the server: every buyer in the store,
  // the same 30-day rule as Buyer Insights, minus anyone who can't be sent
  // marketing (with the reason).
  useEffect(() => {
    if (audience === "specific_buyer" && !selectedBuyerId) { setPreview(null); return; }
    if (audience === "bought_specific_product" && !selectedProductId) { setPreview(null); return; }
    let cancelled = false;
    setPreviewLoading(true);
    marketingService
      .previewOfferAudience({
        audience,
        buyerId: audience === "specific_buyer" ? selectedBuyerId : undefined,
        productId: audience === "bought_specific_product" ? selectedProductId : undefined,
      })
      .then((result) => { if (!cancelled) setPreview(result); })
      .catch(() => { if (!cancelled) setPreview(null); })
      .finally(() => { if (!cancelled) setPreviewLoading(false); });
    return () => { cancelled = true; };
  }, [audience, selectedBuyerId, selectedProductId]);

  const handleSend = async () => {
    setError("");
    if (!message.trim()) {
      setError("Please write your offer message.");
      return;
    }
    if (audience === "specific_buyer" && !selectedBuyerId) {
      setError("Please pick a buyer for this offer.");
      return;
    }
    if (audience === "bought_specific_product" && !selectedProductId) {
      setError("Please pick the product these buyers purchased.");
      return;
    }

    setSubmitting(true);
    try {
      const offer = await marketingService.sendOffer({
        audience,
        buyerId: audience === "specific_buyer" ? selectedBuyerId : undefined,
        productId: audience === "bought_specific_product" ? selectedProductId : undefined,
        message: message.trim(),
      });
      const { sent = 0, alreadySent = 0, failed = 0, segmentTotal = 0, eligible = 0, excluded = {} } = offer.delivery ?? {};
      const leftOut = exclusionText(excluded);
      if (eligible === 0) {
        setError(
          segmentTotal === 0
            ? "No buyers match this audience yet."
            : `None of the ${segmentTotal} matching buyers can receive offers${leftOut ? ` (${leftOut})` : ""}.`,
        );
        return;
      }
      if (sent === 0 && alreadySent === 0) {
        setError("This offer couldn't be delivered. Please try again.");
        return;
      }
      if (failed > 0) {
        // Stay here so the vendor can retry: buyers already messaged are skipped.
        setError(`Sent to ${sent + alreadySent} of ${sent + alreadySent + failed} buyers. Tap send again to retry the rest.`);
        return;
      }
      setSentSummary([
        `${segmentTotal} buyer${segmentTotal === 1 ? "" : "s"} matched, ${eligible} could receive it.`,
        sent > 0 ? `Sent to ${sent}.` : "",
        alreadySent > 0 ? `${alreadySent} already had it today.` : "",
        leftOut ? `Not sent: ${leftOut}.` : "",
      ].filter(Boolean));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send offer.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={premiumStyles.page}>
      <PremiumHeader
        title="Send offer"
        subtitle="Select buyers and send a private offer message through chat."
        onBack={() => goBackOrReplace(router, "/(vendor)/buyers" as any)}
      />

      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }} keyboardVerticalOffset={Platform.OS === "ios" ? 0 : 24}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[premiumStyles.scrollContent, { paddingTop: 18 }]} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
          <View style={[premiumStyles.block, { gap: 14 }]}>
            {buyersError ? (
              <FloatingCard style={{ gap: 8 }}>
                <Text style={styles.sectionTitle}>Couldn't load your buyers</Text>
                <TouchableOpacity onPress={loadBuyers} activeOpacity={0.8} accessibilityRole="button" accessibilityLabel="Try loading buyers again">
                  <Text style={styles.retryLink}>Try again</Text>
                </TouchableOpacity>
              </FloatingCard>
            ) : null}
            <FloatingCard style={{ gap: 8 }}>
              <Text style={styles.sectionTitle}>Audience</Text>
              <View style={styles.chipRow}>
                {AUDIENCES.map((option) => (
                  <TouchableOpacity
                    key={option.id}
                    onPress={() => setAudience(option.id)}
                    style={[styles.chip, audience === option.id && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, audience === option.id && styles.chipTextActive]}>{option.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={styles.helperText}>{selectedAudience.helper}</Text>
              {previewLoading ? (
                <ActivityIndicator color="#076B51" style={{ alignSelf: "flex-start" }} />
              ) : preview ? (
                <View style={styles.breakdown} accessibilityLabel={`${preview.segmentTotal} match, ${preview.eligible} can receive this offer`}>
                  <View style={styles.breakdownRow}>
                    <Text style={styles.breakdownLabel}>Match this audience</Text>
                    <Text style={styles.breakdownValue}>{preview.segmentTotal}</Text>
                  </View>
                  <View style={styles.breakdownRow}>
                    <Text style={styles.breakdownLabel}>Will receive it</Text>
                    <Text style={[styles.breakdownValue, styles.breakdownStrong]}>{preview.eligible}</Text>
                  </View>
                  {(Object.entries(preview.excluded) as [OfferExclusionReason, number][]).filter(([, count]) => count > 0).map(([reason, count]) => (
                    <View key={reason} style={styles.breakdownRow}>
                      <Text style={styles.breakdownMuted}>Left out: {OFFER_EXCLUSION_LABELS[reason] ?? reason}</Text>
                      <Text style={styles.breakdownMuted}>{count}</Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </FloatingCard>

            {audience === "bought_specific_product" && (
              <FloatingCard style={{ gap: 8 }}>
                <Text style={styles.sectionTitle}>Pick a product</Text>
                {loadingProducts ? (
                  <ActivityIndicator color="#076B51" />
                ) : products.length === 0 ? (
                  <Text style={styles.helperText}>No products found yet. Add products before targeting product buyers.</Text>
                ) : (
                  products.map((product) => {
                    const selected = selectedProductId === product.id;
                    return (
                      <TouchableOpacity
                        key={product.id}
                        onPress={() => setSelectedProductId(product.id)}
                        style={[styles.buyerItem, selected && styles.buyerItemActive]}
                      >
                        <Text style={[styles.buyerName, selected && styles.buyerNameActive]} numberOfLines={1}>{product.name}</Text>
                        <Text style={[styles.buyerEmail, selected && styles.buyerEmailActive]} numberOfLines={1}>
                          {product.currency} {product.price.toLocaleString()} · {product.stock} in stock
                        </Text>
                      </TouchableOpacity>
                    );
                  })
                )}
                <Text style={styles.helperText}>Matching buyers are verified from live order history before messages are sent.</Text>
              </FloatingCard>
            )}

            {audience === "specific_buyer" && (
              <FloatingCard style={{ gap: 8 }}>
                <Text style={styles.sectionTitle}>Pick a buyer</Text>
                {loadingBuyers ? (
                  <ActivityIndicator color="#076B51" />
                ) : buyers.length === 0 ? (
                  <Text style={styles.helperText}>No buyers yet — once orders come in, your buyers will appear here.</Text>
                ) : (
                  buyers.map((buyer) => {
                    const selected = selectedBuyerId === buyer.id;
                    return (
                      <TouchableOpacity
                        key={buyer.id}
                        onPress={() => setSelectedBuyerId(buyer.id)}
                        style={[styles.buyerItem, selected && styles.buyerItemActive]}
                      >
                        <Text style={[styles.buyerName, selected && styles.buyerNameActive]} numberOfLines={1}>{buyer.name}</Text>
                        {buyer.email ? (
                          <Text style={[styles.buyerEmail, selected && styles.buyerEmailActive]} numberOfLines={1}>{buyer.email}</Text>
                        ) : null}
                      </TouchableOpacity>
                    );
                  })
                )}
                {selectedBuyer ? (
                  <Text style={styles.helperText}>This offer will go to {selectedBuyer.name} only.</Text>
                ) : null}
              </FloatingCard>
            )}

            <FloatingCard style={{ gap: 8 }}>
              <Text style={styles.sectionTitle}>Offer details</Text>
              <Text style={styles.fieldLabel}>Offer message</Text>
              <TextInput
                value={message}
                onChangeText={setMessage}
                multiline
                numberOfLines={5}
                placeholder="Share the offer details, foodstuff selection, and expiry."
                placeholderTextColor="#8AA194"
                textAlignVertical="top"
                style={styles.textArea}
              />
              {error ? <Text style={styles.errorText}>{error}</Text> : null}
            </FloatingCard>

            {sentSummary ? (
              <FloatingCard>
                <Text style={styles.sentTitle}>Offer sent</Text>
                {sentSummary.map((line) => (
                  <Text key={line} style={styles.sentLine}>{line}</Text>
                ))}
              </FloatingCard>
            ) : null}
            {sentSummary ? (
              <PrimaryButton label="Done" onPress={() => goBackOrReplace(router, "/(vendor)/buyers" as any)} />
            ) : (
              <PrimaryButton label="Send offer" onPress={() => void handleSend()} loading={submitting} />
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  retryLink: { fontSize: 13, fontFamily: "Manrope-SemiBold", color: "#076B51" },
  sectionTitle: { fontSize: 15, fontFamily: "Manrope-ExtraBold", color: "#12221A" },
  fieldLabel: { fontSize: 12, fontFamily: "Manrope-SemiBold", color: "#516A60" },
  helperText: { fontSize: 12, fontFamily: "Outfit-Regular", color: "#6A7B72", marginTop: 2 },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { borderRadius: 14, backgroundColor: "#F4F6F5", paddingHorizontal: 14, paddingVertical: 9 },
  chipActive: { backgroundColor: "#076B51" },
  chipText: { fontSize: 12, fontFamily: "Manrope-SemiBold", color: "#151E1B" },
  chipTextActive: { color: "#FFFFFF" },
  buyerItem: { backgroundColor: "#F4F6F5", borderRadius: 14, paddingHorizontal: 16, paddingVertical: 14 },
  buyerItemActive: { backgroundColor: "#076B51" },
  buyerName: { fontSize: 14, fontFamily: "Manrope-Bold", color: "#151E1B" },
  buyerNameActive: { color: "#FFFFFF" },
  buyerEmail: { fontSize: 12, fontFamily: "Outfit-Regular", color: "#6A7B72", marginTop: 4 },
  buyerEmailActive: { color: "rgba(255,255,255,0.75)" },
  textArea: { backgroundColor: "#F4F6F5", borderRadius: 14, minHeight: 120, paddingHorizontal: 15, paddingVertical: 14, fontSize: 14, fontFamily: "Outfit-Regular", color: "#151E1B" },
  breakdown: { backgroundColor: "#F4F6F5", borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, gap: 6, marginTop: 4 },
  breakdownRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 },
  breakdownLabel: { fontSize: 13, fontFamily: "Manrope-SemiBold", color: "#151E1B" },
  breakdownValue: { fontSize: 14, fontFamily: "Manrope-Bold", color: "#151E1B" },
  breakdownStrong: { color: "#076B51" },
  breakdownMuted: { fontSize: 12, fontFamily: "Outfit-Regular", color: "#6A7B72", flexShrink: 1 },
  sentTitle: { fontSize: 16, fontFamily: "Outfit-Medium", color: "#076B51", marginBottom: 6 },
  sentLine: { fontSize: 13, fontFamily: "Outfit-Regular", color: "#2B3A33", lineHeight: 19 },
  errorText: { fontSize: 12, fontFamily: "Outfit-Regular", color: "#D6552F", textAlign: "center" },
});
