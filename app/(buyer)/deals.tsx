import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import * as Clipboard from "expo-clipboard";
import { marketingService, type PublicBundleDeal, type PublicFlashDeal } from "../../services/marketingService";
import { cartService } from "../../services/cartService";
import { useCartStore } from "../../stores/cartStore";
import { formatMoney } from "../../utils/currency";
import { goBackOrReplace } from "../../utils/navigation";
import { SmallImage } from "../../components/ui/SmallImage";

const money = (minor: number, currency?: string) => formatMoney(minor / 100, currency);

function discountLabel(type: string, value: number, currency?: string): string {
  return type === "PERCENTAGE" ? `${value}% off` : `${money(value, currency)} off`;
}

/** "Ends in 1d 4h" — the server only lists sales that are running now. */
function timeLeft(endsAt: string | null, now: number): string {
  if (!endsAt) return "No end date";
  const diff = Date.parse(endsAt) - now;
  if (diff <= 0) return "Ended";
  const minutes = Math.floor(diff / 60000);
  if (minutes < 60) return `Ends in ${Math.max(1, minutes)}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Ends in ${hours}h ${minutes % 60}m`;
  return `Ends in ${Math.floor(hours / 24)}d ${hours % 24}h`;
}

export default function DealsScreen() {
  const router = useRouter();
  const setPendingPromoCode = useCartStore((s) => s.setPendingPromoCode);
  const syncCart = useCartStore((s) => s.syncWithServer);
  const [bundles, setBundles] = useState<PublicBundleDeal[]>([]);
  const [flashSales, setFlashSales] = useState<PublicFlashDeal[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  // Keep the countdowns moving while the screen is open.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const copyCode = async (code: string) => {
    await Clipboard.setStringAsync(code);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 2000);
  };

  const load = useCallback(async () => {
    setError("");
    try {
      const deals = await marketingService.getPublicDeals();
      setBundles(deals.bundles);
      setFlashSales(deals.flashSales);
      setNow(Date.now());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load deals.");
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      load();
    }, [load]),
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  /** Puts the deal's products in the cart and carries its code to checkout,
   * where the server checks it like any code the buyer types in. */
  const addDealToCart = async (dealId: string, productIds: string[], code: string) => {
    if (adding) return;
    setAdding(dealId);
    try {
      for (const productId of productIds) await cartService.addItem(productId, 1);
      await syncCart();
      setPendingPromoCode(code);
      router.push("/(buyer)/cart" as any);
    } catch (err) {
      Alert.alert("Couldn't add to cart", err instanceof Error ? err.message : "Please try again.");
    } finally {
      setAdding(null);
    }
  };

  const openStore = (vendorId: string) => router.push({ pathname: "/(buyer)/vendor-detail", params: { id: vendorId } } as any);

  const codeRow = (code: string, meta: string) => (
    <View style={styles.codeRow}>
      <Text style={styles.dealMeta} numberOfLines={1}>Code {code} · {meta}</Text>
      <TouchableOpacity onPress={() => copyCode(code)} activeOpacity={0.7} style={styles.copyButton} accessibilityRole="button" accessibilityLabel={`Copy code ${code}`}>
        <Text style={styles.copyButtonText}>{copiedCode === code ? "Copied!" : "Copy"}</Text>
      </TouchableOpacity>
    </View>
  );

  const addButton = (dealId: string, label: string, onPress: () => void) => (
    <TouchableOpacity onPress={onPress} activeOpacity={0.85} style={styles.addButton} disabled={adding !== null} accessibilityRole="button" accessibilityLabel={label}>
      {adding === dealId ? <ActivityIndicator color="#076B51" size="small" /> : <Text style={styles.addButtonText}>{label}</Text>}
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <View style={styles.header}>
        <View style={styles.headerRow}>
          <TouchableOpacity onPress={() => goBackOrReplace(router, "/(buyer)/" as any)} activeOpacity={0.85} accessibilityLabel="Go back" accessibilityRole="button" style={styles.backButton}>
            <Ionicons name="arrow-back" size={20} color="#FFFFFF" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Deals & Offers</Text>
        </View>
        <Text style={styles.headerSubtitle}>Bundles and flash sales from vendors, running now.</Text>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#076B51" colors={["#076B51"]} />}
      >
        {loading ? (
          <View style={styles.placeholder}><ActivityIndicator color="#076B51" size="large" /></View>
        ) : error ? (
          <View style={styles.emptyState}>
            <Ionicons name="alert-circle-outline" size={28} color="#D6552F" />
            <Text style={styles.emptyTitle}>Couldn't load deals</Text>
            <Text style={styles.emptyText}>{error}</Text>
          </View>
        ) : bundles.length === 0 && flashSales.length === 0 ? (
          <View style={styles.emptyState}>
            <Ionicons name="pricetags-outline" size={32} color="#858585" />
            <Text style={styles.emptyTitle}>No deals right now</Text>
            <Text style={styles.emptyText}>Vendors haven't got a bundle or flash sale running. Check back soon!</Text>
          </View>
        ) : (
          <>
            {flashSales.length > 0 ? (
              <>
                <Text style={styles.sectionTitle}>Flash Sales</Text>
                {flashSales.map((sale) => (
                  <TouchableOpacity key={sale.id} activeOpacity={0.9} onPress={() => openStore(sale.vendorId)} accessibilityRole="button" accessibilityLabel={`${sale.productTitle ?? "Flash sale"} at ${sale.storeName}`}>
                    <LinearGradient colors={["#E14B4B", "#B3211F"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.dealCard}>
                      <View style={styles.dealTop}>
                        {sale.image ? <SmallImage uri={sale.image} style={styles.thumb} /> : <View style={styles.iconBubble}><Ionicons name="flash" size={22} color="#FFFFFF" /></View>}
                        <View style={{ flex: 1 }}>
                          <Text style={styles.dealTitle} numberOfLines={2}>{sale.productTitle ?? discountLabel(sale.type, sale.value, sale.currency)}</Text>
                          <Text style={styles.dealSub}>{sale.storeName}</Text>
                          {sale.salePriceMinor !== undefined && sale.regularPriceMinor !== undefined ? (
                            <View style={styles.priceRow}>
                              <Text style={styles.price}>{money(sale.salePriceMinor, sale.currency)}</Text>
                              <Text style={styles.wasPrice}>{money(sale.regularPriceMinor, sale.currency)}</Text>
                            </View>
                          ) : null}
                          <View style={styles.timerRow}>
                            <Ionicons name="time-outline" size={13} color="#FFFFFF" />
                            <Text style={styles.timerText}>{timeLeft(sale.endsAt, now)}</Text>
                          </View>
                        </View>
                      </View>
                      {codeRow(sale.code, discountLabel(sale.type, sale.value, sale.currency) + (sale.salePriceMinor !== undefined ? " each" : ""))}
                      {sale.productId ? addButton(sale.id, "Add to cart", () => void addDealToCart(sale.id, [sale.productId], sale.code)) : null}
                    </LinearGradient>
                  </TouchableOpacity>
                ))}
              </>
            ) : null}

            {bundles.length > 0 ? (
              <>
                <Text style={[styles.sectionTitle, flashSales.length > 0 && { marginTop: 20 }]}>Bundles</Text>
                {bundles.map((bundle) => (
                  <TouchableOpacity key={bundle.id} activeOpacity={0.9} onPress={() => openStore(bundle.vendorId)} accessibilityRole="button" accessibilityLabel={`${bundle.name ?? "Bundle"} at ${bundle.storeName}`}>
                    <LinearGradient colors={["#076B51", "#0B8A5F"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.dealCard}>
                      <View style={styles.dealTop}>
                        <View style={styles.iconBubble}><Ionicons name="cube-outline" size={22} color="#FFFFFF" /></View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.dealTitle} numberOfLines={2}>{bundle.name ?? discountLabel(bundle.type, bundle.value, bundle.currency)}</Text>
                          <Text style={styles.dealSub}>{bundle.storeName}</Text>
                          {bundle.bundlePriceMinor !== undefined && bundle.regularPriceMinor !== undefined ? (
                            <View style={styles.priceRow}>
                              <Text style={styles.price}>{money(bundle.bundlePriceMinor, bundle.currency)}</Text>
                              <Text style={styles.wasPrice}>{money(bundle.regularPriceMinor, bundle.currency)}</Text>
                            </View>
                          ) : null}
                        </View>
                      </View>
                      {bundle.items && bundle.items.length > 0 ? (
                        <View style={styles.itemList}>
                          {bundle.items.map((item) => (
                            <Text key={item.productId} style={styles.itemText} numberOfLines={1}>• {item.title}</Text>
                          ))}
                        </View>
                      ) : null}
                      {codeRow(bundle.code, bundle.items ? `buy all ${bundle.productIds.length} together` : `${bundle.productIds.length} products`)}
                      {bundle.productIds.length > 0 ? addButton(bundle.id, "Add bundle to cart", () => void addDealToCart(bundle.id, bundle.productIds, bundle.code)) : null}
                    </LinearGradient>
                  </TouchableOpacity>
                ))}
              </>
            ) : null}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F4F4F4" },
  header: { backgroundColor: "#076B51", paddingHorizontal: 20, paddingTop: 20, paddingBottom: 28, borderBottomLeftRadius: 30, borderBottomRightRadius: 30 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 4 },
  backButton: { width: 44, height: 44, borderRadius: 22, backgroundColor: "rgba(255,255,255,0.15)", alignItems: "center", justifyContent: "center" },
  headerTitle: { fontSize: 26, fontFamily: "Manrope-Bold", color: "#FFFFFF" },
  headerSubtitle: { fontSize: 13, fontFamily: "Outfit-Light", color: "rgba(255,255,255,0.8)", marginTop: 6, lineHeight: 18 },
  scrollContent: { paddingHorizontal: 16, paddingTop: 20, paddingBottom: 100 },
  sectionTitle: { fontSize: 18, fontFamily: "Manrope-Bold", color: "#282828", marginBottom: 12 },
  placeholder: { paddingVertical: 40, alignItems: "center" },
  emptyState: { alignItems: "center", paddingVertical: 40, gap: 8 },
  emptyTitle: { fontSize: 16, fontFamily: "Manrope-Bold", color: "#282828" },
  emptyText: { fontSize: 13, fontFamily: "Outfit-Regular", color: "#858585", textAlign: "center", maxWidth: 260 },
  dealCard: { borderRadius: 16, padding: 16, marginBottom: 12, gap: 10, shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.08, shadowRadius: 6, elevation: 3 },
  dealTop: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  iconBubble: { width: 44, height: 44, borderRadius: 12, backgroundColor: "rgba(255,255,255,0.18)", alignItems: "center", justifyContent: "center" },
  thumb: { width: 56, height: 56, borderRadius: 12, backgroundColor: "rgba(255,255,255,0.18)" },
  dealTitle: { fontSize: 16, fontFamily: "Manrope-Bold", color: "#FFFFFF" },
  dealSub: { fontSize: 13, fontFamily: "Outfit-Regular", color: "rgba(255,255,255,0.85)", marginTop: 2 },
  priceRow: { flexDirection: "row", alignItems: "baseline", gap: 8, marginTop: 6 },
  price: { fontSize: 18, fontFamily: "Manrope-ExtraBold", color: "#FFFFFF" },
  wasPrice: { fontSize: 13, fontFamily: "Outfit-Regular", color: "rgba(255,255,255,0.7)", textDecorationLine: "line-through" },
  timerRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 6 },
  timerText: { fontSize: 12, fontFamily: "Manrope-SemiBold", color: "#FFFFFF" },
  itemList: { gap: 2 },
  itemText: { fontSize: 13, fontFamily: "Outfit-Regular", color: "rgba(255,255,255,0.9)" },
  dealMeta: { fontSize: 11, fontFamily: "Outfit-Light", color: "rgba(255,255,255,0.8)", flex: 1 },
  codeRow: { flexDirection: "row", alignItems: "center" },
  copyButton: { backgroundColor: "rgba(255,255,255,0.25)", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4, marginLeft: 8 },
  copyButtonText: { fontSize: 11, fontFamily: "Manrope-Bold", color: "#FFFFFF" },
  addButton: { backgroundColor: "#FFFFFF", borderRadius: 12, paddingVertical: 11, alignItems: "center", justifyContent: "center", minHeight: 42 },
  addButtonText: { fontSize: 14, fontFamily: "Manrope-Bold", color: "#076B51" },
});
