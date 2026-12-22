import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { deriveEscrowStatus, foodStatusText, getEscrowStatusColor, getEscrowStatusLabel } from "../../services/escrowStatus";
import { shortDay } from "../../services/kitchenService";
import { orderService } from "../../services/orderService";
import { useAuthStore } from "../../stores/authStore";
import { useFeatureStore } from "../../stores/featureStore";
import { useVendorProfile } from "../../hooks/useVendorProfile";
import { Order } from "../../types/order";
import { useCurrencyStore } from "../../stores/currencyStore";
import { CurrencySelector } from "../../components/ui/CurrencySelector";
import { formatDisplayMoney } from "../../utils/currency";
type TabKey = "New" | "Accepted" | "Shipped" | "Completed" | "Disputed" | "Cancelled";

const SIDES = [["FOODSTUFF", "Foodstuffs"], ["MEAL", "Meals"], ["BOOKING", "Party and chef"], ["EVENT", "Experiences"]] as const;
type Side = (typeof SIDES)[number][0];
const TABS: TabKey[] = ["New", "Accepted", "Shipped", "Completed", "Disputed", "Cancelled"];

// "completed" (buyer confirmed receipt, or the escrow auto-release timeout —
// see normalizers.ts's STATUS_MAP: both COMPLETED and AUTO_RELEASED land here)
// previously matched no tab at all, making every order a buyer finished
// permanently invisible on this screen the moment it finished — exactly the
// orders a vendor most needs to see to confirm they got paid.
const TAB_TO_STATUSES: Record<TabKey, string[]> = {
  New: ["pending", "paid"],
  Accepted: ["confirmed", "processing"],
  Shipped: ["dispatched", "in_transit", "delivered"],
  Completed: ["completed"],
  Disputed: ["disputed", "refunded"],
  Cancelled: ["cancelled"],
};

const STANDARD_STATUS_COLOR: Record<string, string> = {
  pending: "#8A8F94",
  paid: "#076B51",
  confirmed: "#D97706",
  processing: "#D97706",
  dispatched: "#076B51",
  in_transit: "#076B51",
  delivered: "#1D7A57",
  completed: "#096B4A",
  disputed: "#FB6363",
  refunded: "#B42318",
  cancelled: "#8A8F94",
};

function formatStandardStatus(status: string): string {
  return status.replace(/_/g, " ").replace(/\b\w/g, (char) => char.toUpperCase());
}

export default function OrdersScreen() {
  const router = useRouter();
  // Gate on hasVendor (capability), not role — a buyer+seller dual-capability
  // account (e.g. an admin demo account) stays role="buyer".
  const { vendor } = useVendorProfile();

  const [activeTab, setActiveTab] = useState<TabKey>("New");
  const [side, setSide] = useState<Side | null>(null);
  const cooks = useFeatureStore((state) => state.cookFor !== null && state.cookFor === useAuthStore.getState().user?.id);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const selectedCurrency = useCurrencyStore((state) => state.selectedCurrency);
  const ensureCurrency = useCurrencyStore((state) => state.ensureCurrency);
  const setSelectedCurrency = useCurrencyStore((state) => state.setSelectedCurrency);

  const hasLoaded = useRef(false);
  const load = useCallback(async (silent = false) => {
    if (!vendor) {
      setLoading(false);
      return;
    }
    if (!silent) setLoading(true);
    setError("");
    try {
      const list = await orderService.getVendorOrders(vendor.id);
      setOrders(list ?? []);
      hasLoaded.current = true;
    } catch (err) {
      if (!silent) setError(err instanceof Error ? err.message : "Could not load orders.");
    } finally {
      if (!silent) setLoading(false);
    }
  }, [vendor]);

  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  useFocusEffect(
    useCallback(() => {
      load();
      intervalRef.current = setInterval(() => { load(true); }, 30000);
      return () => { if (intervalRef.current) clearInterval(intervalRef.current); };
    }, [load]),
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  // Only what this seller has orders for, and only when there is a choice.
  const sides = useMemo(() => SIDES.filter(([key]) => orders.some((order) => (order.side ?? "FOODSTUFF") === key)), [orders]);
  const chosen = sides.length > 1 && sides.some(([key]) => key === side) ? side : null;
  const filtered = useMemo(
    // A food order is finished once it's handed over; there's no parcel to wait for.
    () => (orders ?? []).filter((order) => !chosen || (order.side ?? "FOODSTUFF") === chosen).filter((order) => TAB_TO_STATUSES[activeTab].includes(order.food && order.status === "delivered" ? "completed" : order.status)),
    [activeTab, chosen, orders],
  );

  React.useEffect(() => {
    ensureCurrency(orders[0]?.currency).catch(() => undefined);
  }, [ensureCurrency, orders]);

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>{cooks ? "Orders & bookings" : "Orders"}</Text>
        <TouchableOpacity onPress={() => setCurrencyOpen(true)} activeOpacity={0.85} style={styles.currencyButton}>
          <Text style={styles.currencyButtonText}>{selectedCurrency}</Text>
        </TouchableOpacity>
        <Text style={styles.headerSubtitle}>{cooks ? "Accept orders, hand them over and answer requests." : "Manage paid orders, shipment, and buyer updates."}</Text>
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#076B51" colors={["#076B51"]} />}>
        {cooks ? (
          <TouchableOpacity accessibilityRole="button" activeOpacity={0.85} onPress={() => router.push("/(kitchen)/kitchen-bookings" as any)} style={styles.bookings}>
            <Ionicons name="calendar-outline" size={20} color="#076B51" />
            <Text style={styles.bookingsText}>Requests, quotes and bookings</Text>
            <Ionicons name="chevron-forward" size={18} color="#858585" />
          </TouchableOpacity>
        ) : null}
        {sides.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabRow}>
            {([[null, "All"], ...sides] as const).map(([key, label]) => (
              <TouchableOpacity key={label} accessibilityRole="button" accessibilityState={{ selected: chosen === key }} activeOpacity={0.85} onPress={() => setSide(key)} style={[styles.side, chosen === key && styles.sideOn]}>
                <Text style={[styles.sideText, chosen === key && styles.sideTextOn]}>{label}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        ) : null}
        <View style={styles.tabContainer}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabRow}>
            {TABS.map((tab) => (
              <TouchableOpacity
                key={tab}
                onPress={() => setActiveTab(tab)}
                activeOpacity={0.85}
                style={[styles.tab, activeTab === tab && styles.tabActive]}
              >
                <Text style={[styles.tabText, activeTab === tab && styles.tabTextActive]}>{tab === "Shipped" && orders.some((order) => order.food) ? "Ready or sent" : tab}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>

        {loading ? (
          <View style={styles.placeholder}>
            <ActivityIndicator color="#076B51" size="large" />
          </View>
        ) : error ? (
          <Text style={styles.errorText}>{error}</Text>
        ) : filtered.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>No {activeTab.toLowerCase()} orders right now.</Text>
          </View>
        ) : (
          filtered.map((order) => {
            const escrowStatus = deriveEscrowStatus(order);
            const escrowColor = getEscrowStatusColor(escrowStatus);
            const isEscrowOrder = (order.escrowType ?? "").toLowerCase() === "domestic_africa";
            const statusColor = isEscrowOrder ? escrowColor : STANDARD_STATUS_COLOR[order.status] ?? "#8A8F94";
            const statusLabel = isEscrowOrder ? getEscrowStatusLabel(escrowStatus) : foodStatusText(order) ?? formatStandardStatus(order.status);
            const canAccept = order.status === "pending" || order.status === "paid";

            return (
              <View key={order.id} style={styles.orderCard}>
                <View style={styles.orderCardHeader}>
                  <Text style={styles.orderCardTitle}>Order Summary</Text>
                  <View style={[styles.statusBadge, { backgroundColor: `${statusColor}15` }]}>
                    <Text style={[styles.statusBadgeText, { color: statusColor }]}>{statusLabel}</Text>
                  </View>
                </View>

                <View style={styles.orderRow}>
                  <Text style={styles.orderLabel}>Order</Text>
                  <Text style={styles.orderValue} numberOfLines={1}>{order.orderNumber || `#${order.id}`}</Text>
                </View>
                <View style={styles.orderRow}>
                  <Text style={styles.orderLabel}>Buyer</Text>
                  <Text style={styles.orderValue} numberOfLines={1}>{order.buyerName || "Buyer"}</Text>
                </View>
                <View style={styles.orderRow}>
                  <Text style={styles.orderLabel}>{order.food ? (order.food.kind === "COLLECTION" ? "Collection" : "Delivery") : "Country"}</Text>
                  <Text style={styles.orderValue} numberOfLines={1}>{order.food?.day ? `${shortDay(order.food.day)}, ${order.food.from}` : order.deliveryDetails?.country ?? "-"}</Text>
                </View>
                <View style={styles.orderRow}>
                  <Text style={styles.orderLabel}>Total</Text>
                  <Text style={styles.orderValue}>{formatDisplayMoney(order.total, order.currency, selectedCurrency)}</Text>
                </View>

                {isEscrowOrder ? (
                  <Text style={styles.escrowNote}>You're paid after delivery is confirmed or support resolves a case.</Text>
                ) : null}

                <TouchableOpacity
                  onPress={() => router.push({ pathname: "/(vendor)/order-detail", params: { id: order.id } } as any)}
                  activeOpacity={0.85}
                  style={styles.openButton}
                >
                  <Text style={styles.openButtonText}>{canAccept ? "Review Order" : "View Details"}</Text>
                </TouchableOpacity>
                {order.status === "disputed" || order.dispute ? (
                  <TouchableOpacity
                    onPress={() => router.push({ pathname: "/(vendor)/dispute-detail", params: { orderId: order.id } } as any)}
                    activeOpacity={0.85}
                    style={styles.disputeButton}
                    accessibilityRole="button"
                  >
                    <Text style={styles.disputeButtonText}>View Dispute</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            );
          })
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
  container: { flex: 1, backgroundColor: "#F4F4F4" },
  header: { backgroundColor: "#076B51", paddingHorizontal: 20, paddingTop: 20, paddingBottom: 24, borderBottomLeftRadius: 30, borderBottomRightRadius: 30 },
  headerTitle: { fontSize: 26, fontFamily: "Manrope-Bold", color: "#FFFFFF" },
  currencyButton: { position: "absolute", right: 20, top: 18, minWidth: 58, height: 36, borderRadius: 18, backgroundColor: "rgba(255,255,255,0.16)", alignItems: "center", justifyContent: "center", paddingHorizontal: 12 },
  currencyButtonText: { fontSize: 12, fontFamily: "Manrope-Bold", color: "#FFFFFF" },
  headerSubtitle: { fontSize: 14, fontFamily: "Outfit-Light", color: "rgba(255,255,255,0.8)", marginTop: 4 },
  scrollContent: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 100 },
  bookings: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 52, paddingHorizontal: 16, borderRadius: 16, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#ECECEC", marginBottom: 12 },
  bookingsText: { flex: 1, fontSize: 15, fontFamily: "Manrope-SemiBold", color: "#282828" },
  side: { minHeight: 36, justifyContent: "center", paddingHorizontal: 14, borderRadius: 18, backgroundColor: "#EFEFEF" },
  sideOn: { backgroundColor: "#D7EFE6" },
  sideText: { fontSize: 13, fontFamily: "Outfit-Medium", color: "#4B5157" },
  sideTextOn: { color: "#076B51", fontFamily: "Manrope-SemiBold" },
  tabContainer: { marginBottom: 16 },
  tabRow: { flexDirection: "row", gap: 8, paddingVertical: 4 },
  tab: { paddingHorizontal: 18, paddingVertical: 10, borderRadius: 20, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E8E8E8" },
  tabActive: { backgroundColor: "#076B51", borderColor: "#076B51" },
  tabText: { fontSize: 14, fontFamily: "Outfit-Medium", color: "#858585" },
  tabTextActive: { color: "#FFFFFF", fontFamily: "Manrope-SemiBold" },
  placeholder: { paddingVertical: 50, alignItems: "center" },
  emptyCard: { backgroundColor: "#FFFFFF", borderRadius: 24, padding: 24, alignItems: "center", marginVertical: 8 },
  emptyText: { fontSize: 14, fontFamily: "Outfit-Regular", color: "#858585", textAlign: "center" },
  errorText: { fontSize: 13, fontFamily: "Outfit-Regular", color: "#FB6363", textAlign: "center", marginBottom: 16 },
  orderCard: { backgroundColor: "#FFFFFF", borderRadius: 24, padding: 18, marginBottom: 16, shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.04, shadowRadius: 8, elevation: 2 },
  orderCardHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 14, borderBottomWidth: 1, borderBottomColor: "#F4F4F4", paddingBottom: 10 },
  orderCardTitle: { fontSize: 17, fontFamily: "Manrope-Bold", color: "#282828" },
  statusBadge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  statusBadgeText: { fontSize: 12, fontFamily: "Outfit-Medium" },
  orderRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 5, gap: 12 },
  orderLabel: { fontSize: 14, fontFamily: "Outfit-Regular", color: "#858585" },
  orderValue: { fontSize: 14, fontFamily: "Manrope-Bold", color: "#282828", maxWidth: "65%", textAlign: "right" },
  escrowNote: { fontSize: 12, lineHeight: 18, fontFamily: "Outfit-Regular", color: "#24564A", marginTop: 10 },
  openButton: { marginTop: 16, height: 50, borderRadius: 14, backgroundColor: "#076B51", alignItems: "center", justifyContent: "center" },
  disputeButton: { marginTop: 10, height: 46, borderRadius: 14, borderWidth: 1.5, borderColor: "#FB6363", alignItems: "center", justifyContent: "center" },
  disputeButtonText: { fontSize: 14, fontFamily: "Manrope-Bold", color: "#FB6363" },
  openButtonText: { fontSize: 15, fontFamily: "Manrope-Bold", color: "#FFFFFF" },
});
