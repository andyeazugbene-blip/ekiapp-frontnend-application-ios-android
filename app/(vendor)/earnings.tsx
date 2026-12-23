import React, { useCallback, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { goBackOrReplace } from "../../utils/navigation";
import { Ionicons } from "@expo/vector-icons";
import * as WebBrowser from "expo-web-browser";
import { KitchenButton, Row, type PillTone } from "../../components/home-cook/KitchenRows";
import { Chips } from "../../components/home-cook/SetupUI";
import { money } from "../../services/kitchenService";
import { payoutService, type EarningOrder, type EarningOrders, type EarningType } from "../../services/payoutService";
import { VendorEarnings } from "../../types/order";
import { useCurrencyStore } from "../../stores/currencyStore";
import { CurrencySelector } from "../../components/ui/CurrencySelector";
import { formatDisplayMoney } from "../../utils/currency";

const TYPES = [
  { value: "ALL", label: "All" }, { value: "FOODSTUFF", label: "Foodstuffs" }, { value: "MEALS", label: "Meals" }, { value: "PARTY", label: "Party" },
  { value: "CHEF", label: "Chef" }, { value: "EXPERIENCES", label: "Experiences" }, { value: "MEAL_BOXES", label: "Meal boxes" },
];
const STATES: Record<EarningOrder["state"], { text: string; tone: PillTone }> = {
  PENDING: { text: "Pending", tone: "wait" },
  RELEASED: { text: "In your balance", tone: "good" },
  ON_HOLD: { text: "On hold: a problem was reported", tone: "bad" },
  REFUNDED: { text: "Refunded to the buyer", tone: "plain" },
};
const dayOf = (value: string) => new Date(value).toLocaleDateString(undefined, { day: "numeric", month: "short" });
const kindOf = (order: EarningOrder) => `${order.typeName}${order.part === "DEPOSIT" ? " deposit" : order.part === "BALANCE" ? " balance" : order.part === "TIP" ? " tip" : ""}`;

export default function EarningsScreen() {
  const router = useRouter();
  const [earnings, setEarnings] = useState<VendorEarnings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [type, setType] = useState<EarningType | null>(null);
  const [orders, setOrders] = useState<EarningOrders | null>(null);
  const [ordersError, setOrdersError] = useState("");
  const [loadingMore, setLoadingMore] = useState(false);
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const selectedCurrency = useCurrencyStore((state) => state.selectedCurrency);
  const ensureCurrency = useCurrencyStore((state) => state.ensureCurrency);
  const setSelectedCurrency = useCurrencyStore((state) => state.setSelectedCurrency);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await payoutService.getEarnings();
      setEarnings(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load earnings.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadOrders = useCallback(async () => {
    setOrdersError("");
    try {
      setOrders(await payoutService.getEarningOrders(type));
    } catch {
      setOrdersError("We couldn't load your orders.");
    }
  }, [type]);
  const loadMore = async () => {
    if (!orders?.nextPage) return;
    setLoadingMore(true);
    try {
      const next = await payoutService.getEarningOrders(type, orders.nextPage);
      setOrders({ ...next, items: [...orders.items, ...next.items] });
    } catch {
      setOrdersError("We couldn't load more orders.");
    } finally {
      setLoadingMore(false);
    }
  };

  useFocusEffect(useCallback(() => void load(), [load]));
  useFocusEffect(useCallback(() => void loadOrders(), [loadOrders]));

  const available = earnings?.availableBalance ?? 0;
  const pending = earnings?.pendingPayout ?? 0;
  const payoutEligible = available > 0;
  const shown = (major: number) => formatDisplayMoney(major, earnings?.currency, selectedCurrency);
  const tiles = [
    { label: "Pending", value: shown(pending) },
    { label: "Ready to pay out", value: shown(available) },
    { label: "On its way", value: orders ? shown(orders.onItsWayInCents / 100) : "–" },
    { label: "Paid", value: orders ? shown(orders.paidInCents / 100) : "–" },
  ];

  React.useEffect(() => {
    ensureCurrency(earnings?.currency).catch(() => undefined);
  }, [earnings?.currency, ensureCurrency]);

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <View style={styles.header}>
        <View style={styles.headerTop}>
          <TouchableOpacity onPress={() => goBackOrReplace(router, "/(vendor)" as any)} activeOpacity={0.85} style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: "#F0F0F0", alignItems: "center", justifyContent: "center", marginRight: 8 }}>
            <Ionicons name="arrow-back" size={18} color="#202124" />
          </TouchableOpacity>
          <View style={styles.earningsLabel}>
            <Text style={styles.earningsLabelText}>Your earnings</Text>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <TouchableOpacity activeOpacity={0.85} style={styles.walletButton} onPress={() => setCurrencyOpen(true)}>
              <Text style={styles.walletButtonText}>{selectedCurrency}</Text>
            </TouchableOpacity>
            <TouchableOpacity activeOpacity={0.85} onPress={() => router.push("/(vendor)/settings" as any)} style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: "#F0F0F0", alignItems: "center", justifyContent: "center" }}>
              <Ionicons name="settings-outline" size={18} color="#202124" />
            </TouchableOpacity>
          </View>
        </View>
        <Text style={styles.balanceLabel}>Ready to pay out</Text>
        <Text style={styles.balanceValue}>{shown(available)}</Text>
        <View style={styles.readyBadge}>
          <Text style={styles.readyBadgeText}>{payoutEligible ? "You can request a payout" : "Nothing to pay out yet"}</Text>
        </View>
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {loading && !earnings ? (
          <View style={styles.placeholder}>
            <ActivityIndicator color="#076B51" size="large" />
          </View>
        ) : (
          <>
            {error ? <Text style={styles.errorText}>{error}</Text> : null}

            <View style={styles.tiles}>
              {tiles.map((tile) => (
                <View key={tile.label} style={styles.tile} accessible accessibilityLabel={`${tile.label}: ${tile.value}`}>
                  <Text style={styles.tileValue}>{tile.value}</Text>
                  <Text style={styles.tileLabel}>{tile.label}</Text>
                </View>
              ))}
            </View>
            <KitchenButton title="Request payout" disabled={!payoutEligible} onPress={() => router.push("/(vendor)/withdraw-payout" as any)} />
            <Text style={styles.note}>Earnings from an order are released after it&apos;s completed. Deposits are released as set out in your terms.</Text>

            <Text style={styles.sectionTitle}>Orders</Text>
            <Chips label="Show" options={TYPES} selected={[type ?? "ALL"]} onToggle={(value) => { setOrders(null); setType(value === "ALL" ? null : (value as EarningType)); }} />
            {ordersError ? <><Text style={styles.errorText}>{ordersError}</Text><KitchenButton title="Try again" line onPress={() => void loadOrders()} /></> : null}
            {!orders && !ordersError ? <ActivityIndicator color="#076B51" style={styles.listLoading} /> : null}
            {orders?.items.length === 0 ? <Text style={styles.emptyText}>{type ? "No orders of this kind yet." : "No orders yet. Each paid order shows here with what you get."}</Text> : null}
            <View style={styles.list}>
            {orders?.items.map((order) => (
              <Row
                key={order.orderId}
                title={`${kindOf(order)} · ${money(order.totalInCents, order.currency)}`}
                lines={[`${order.orderNumber} · ${dayOf(order.paidAt)}`, order.state === "REFUNDED" ? null : `Eki fee ${money(order.feeInCents, order.currency)} · You get ${money(order.earnedInCents, order.currency)}`]}
                pill={STATES[order.state]}
              />
            ))}
            </View>
            {orders?.nextPage ? <KitchenButton title="Show more" line busy={loadingMore} onPress={() => void loadMore()} /> : null}

            <Text style={styles.sectionTitle}>Payouts</Text>
            <Row icon="time-outline" title="Payout history" lines={["Every payout you've asked for"]} onPress={() => router.push("/(vendor)/payout-history" as any)} />
            {orders ? <Row icon="download-outline" title="Download statement" lines={["A month of orders, fees and payouts for your records"]} onPress={() => void WebBrowser.openBrowserAsync(orders.statementUrl).catch(() => setOrdersError("We couldn't open your statement."))} /> : null}
            <Row icon="card-outline" title="Verification and payout account" lines={["Confirm your identity and connect your bank with Stripe"]} onPress={() => router.push("/(vendor)/payout-account" as any)} />
            <Row icon="settings-outline" title="Where payouts go" lines={["Your payout methods"]} onPress={() => router.push("/(vendor)/payout-mode" as any)} />
          </>
        )}
      </ScrollView>

      <CurrencySelector
        selectedCurrency={selectedCurrency}
        onChange={setSelectedCurrency}
        visible={currencyOpen}
        onClose={() => setCurrencyOpen(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F9F9F9" },
  header: { backgroundColor: "#121212", paddingHorizontal: 20, paddingTop: 20, paddingBottom: 26, borderBottomLeftRadius: 30, borderBottomRightRadius: 30 },
  headerTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 16 },
  earningsLabel: { backgroundColor: "rgba(255,255,255,0.08)", borderRadius: 20, paddingHorizontal: 14, paddingVertical: 6 },
  earningsLabelText: { fontSize: 12, fontFamily: "Outfit-Medium", color: "#FFFFFF" },
  walletButton: { width: 38, height: 38, borderRadius: 19, backgroundColor: "rgba(255,255,255,0.08)", alignItems: "center", justifyContent: "center" },
  walletButtonText: { fontSize: 11, fontFamily: "Manrope-Bold", color: "#FFFFFF" },
  balanceLabel: { fontSize: 13, fontFamily: "Outfit-Regular", color: "rgba(255,255,255,0.55)" },
  balanceValue: { fontSize: 34, fontFamily: "Manrope-Bold", color: "#FFFFFF", marginTop: 4 },
  readyBadge: { backgroundColor: "rgba(7,107,81,0.18)", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 5, alignSelf: "flex-start", marginTop: 10 },
  readyBadgeText: { fontSize: 11, fontFamily: "Outfit-Medium", color: "#00E6A6" },
  scrollContent: { paddingHorizontal: 16, paddingTop: 20, paddingBottom: 130 },
  placeholder: { paddingVertical: 80, alignItems: "center" },
  errorText: { fontSize: 13, fontFamily: "Outfit-Regular", color: "#FB6363", textAlign: "center", marginBottom: 16 },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginBottom: 6 },
  tile: { flexGrow: 1, flexBasis: "46%", backgroundColor: "#FFFFFF", borderRadius: 16, borderWidth: 1, borderColor: "#EAEAEA", padding: 14 },
  tileValue: { fontSize: 20, fontFamily: "Manrope-Bold", color: "#282828" },
  tileLabel: { fontSize: 13, fontFamily: "Outfit-Regular", color: "#4B5157", marginTop: 2 },
  note: { fontSize: 13, fontFamily: "Outfit-Regular", color: "#687076", marginTop: 8, lineHeight: 19 },
  list: { gap: 8, marginTop: 10 },
  listLoading: { marginVertical: 24 },
  sectionTitle: { fontSize: 18, fontFamily: "Manrope-Bold", color: "#282828", marginTop: 24, marginBottom: 10 },
  emptyText: { fontSize: 13, fontFamily: "Outfit-Regular", color: "#858585", textAlign: "center", paddingVertical: 12 },
});
