import React, { useCallback, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { deriveEscrowStatus, foodStatusText, getEscrowStatusColor, getEscrowStatusLabel } from "../../services/escrowStatus";
import { WebOrdersCard } from "../../components/buyer/WebOrdersCard";
import { orderService } from "../../services/orderService";
import { Order } from "../../types/order";
import { TAB_BAR_RESERVED_SPACE } from "../../components/layout/tabBarConstants";
import { formatMoney } from "../../utils/currency";
import { BackButton } from "../../components/shared/BackButton";
import { GREEN, LINE, SheetHeader } from "../../components/buyer/SheetHeader";

const STATUS_COLOR: Record<string, string> = {
  pending: "#5F6B66",
  confirmed: "#076B51",
  processing: "#8A5A00",
  dispatched: "#8A5A00",
  in_transit: "#8A5A00",
  delivered: "#076B51",
  disputed: "#B42318",
  cancelled: "#B42318",
  refunded: "#B42318",
};

function formatDate(value: string): string {
  try {
    const d = new Date(value);
    const now = new Date();
    const diff = now.getTime() - d.getTime();
    if (diff < 86400000) return "Today";
    if (diff < 172800000) return "Yesterday";
    if (diff < 604800000) return `${Math.floor(diff / 86400000)} days ago`;
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  } catch {
    return value;
  }
}

function statusLabel(status: string): string {
  return status.replace(/_/g, " ").replace(/\b\w/g, (char) => char.toUpperCase());
}

/** `kitchens`: the same screen on the bottom bar of "Your kitchens", so without a back button. */
export default function OrdersScreen({ kitchens = false }: { kitchens?: boolean }) {
  const router = useRouter();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    setLoading(true);
    setError("");
    orderService
      .getBuyerOrders()
      .then((data) => setOrders((data ?? []).filter((order) => !kitchens || (order.side ?? "FOODSTUFF") !== "FOODSTUFF")))
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load orders."))
      .finally(() => setLoading(false));
  }, [kitchens]);
  useFocusEffect(load);

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <SheetHeader title="My orders" left={kitchens ? null : <BackButton fallback="/(buyer)" />} />

      <ScrollView style={styles.page} contentContainerStyle={[styles.scrollContent, kitchens && { paddingBottom: TAB_BAR_RESERVED_SPACE + 40 }]} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <WebOrdersCard onLinked={load} />
        {loading ? (
          <View style={styles.stateBlock}>
            <ActivityIndicator color="#076B51" />
          </View>
        ) : error ? (
          <Text style={styles.errorText}>{error}</Text>
        ) : orders.length === 0 ? (
          <View style={styles.stateBlock}>
            <Ionicons name="receipt-outline" size={48} color="#5F6B66" />
            <Text style={styles.emptyTitle}>No orders yet</Text>
            <Text style={styles.emptyBody}>{kitchens ? "Meals, party food and tickets you order show here." : "Your order history will appear here."}</Text>
            {kitchens ? null : <TouchableOpacity
              onPress={() => router.push({ pathname: "/(buyer)/explore", params: { view: "products" } } as any)}
              activeOpacity={0.85}
              style={styles.browseButton}
            >
              <Text style={styles.browseButtonText}>Browse Foodstuff</Text>
            </TouchableOpacity>}
            <TouchableOpacity onPress={() => router.push("/web-order" as any)} activeOpacity={0.85} accessibilityRole="link">
              <Text style={styles.emptyBody}>Ordered on the web? Find your order</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.card}>
            {orders.map((order) => {
              const escrowStatus = deriveEscrowStatus(order);
              const isEscrowOrder = (order.escrowType ?? "").toLowerCase() === "domestic_africa";
              const color = isEscrowOrder ? getEscrowStatusColor(escrowStatus) : STATUS_COLOR[order.status] ?? "#5F6B66";
              const label = isEscrowOrder ? getEscrowStatusLabel(escrowStatus) : foodStatusText(order, true) ?? statusLabel(order.status);

              return (
                <TouchableOpacity
                  key={order.id}
                  onPress={() => router.push({ pathname: "/(buyer)/track-order", params: { orderId: order.id } } as any)}
                  activeOpacity={0.85}
                  style={styles.orderItem}
                >
                  <View style={styles.orderTop}>
                    <Text style={styles.orderId}>{order.orderNumber}</Text>
                    <Text style={[styles.orderStatus, { color }]}>{label}</Text>
                  </View>
                  {order.vendorName ? <Text style={styles.orderStore}>{order.vendorName}</Text> : null}
                  <View style={styles.orderBottom}>
                    <Text style={styles.orderMeta}>
                      {order.items.length} item{order.items.length !== 1 ? "s" : ""} • {formatDate(order.createdAt)}
                    </Text>
                    <Text style={styles.orderAmount}>{formatMoney(order.paidAmount ?? order.total, order.currency)}</Text>
                  </View>
                  {isEscrowOrder ? <Text style={styles.escrowHint}>Vendor paid after delivery</Text> : null}
                  {order.status === "disputed" || order.dispute ? (
                    <TouchableOpacity
                      onPress={(event) => {
                        event.stopPropagation?.();
                        router.push({ pathname: "/(buyer)/dispute-detail", params: { orderId: order.id } } as any);
                      }}
                      activeOpacity={0.85}
                      style={[styles.reviewBtn, styles.disputeBtn]}
                      accessibilityRole="button"
                    >
                      <Ionicons name="alert-circle-outline" size={14} color="#B42318" />
                      <Text style={[styles.reviewBtnText, { color: "#B42318" }]}>View dispute</Text>
                    </TouchableOpacity>
                  ) : null}
                  {(order.status === "delivered" || order.status === "completed") && (
                    <TouchableOpacity
                      onPress={(event) => {
                        event.stopPropagation?.();
                        router.push({ pathname: "/(buyer)/leave-review", params: { orderId: order.id, vendorId: order.vendorId } } as any);
                      }}
                      activeOpacity={0.85}
                      style={styles.reviewBtn}
                    >
                      <Ionicons name="star-outline" size={14} color="#076B51" />
                      <Text style={styles.reviewBtnText}>Leave Review</Text>
                    </TouchableOpacity>
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: GREEN },
  page: { flex: 1, backgroundColor: "#FFFFFF" },
  scrollContent: { paddingHorizontal: 20, paddingBottom: 40 },
  card: { gap: 12 },
  stateBlock: { paddingVertical: 60, alignItems: "center" },
  errorText: { fontSize: 13, fontFamily: "Outfit-Regular", color: "#B42318", textAlign: "center", paddingVertical: 30 },
  emptyTitle: { fontSize: 16, fontFamily: "Manrope-Bold", color: "#1F2A26", marginTop: 16 },
  emptyBody: { fontSize: 13, fontFamily: "Outfit-Regular", color: "#5F6B66", marginTop: 6 },
  browseButton: { marginTop: 20, height: 44, borderRadius: 12, backgroundColor: "#076B51", paddingHorizontal: 24, alignItems: "center", justifyContent: "center" },
  browseButtonText: { fontSize: 14, fontFamily: "Manrope-SemiBold", color: "#FFFFFF" },
  orderItem: { padding: 16, borderRadius: 14, borderWidth: 1, borderColor: LINE },
  orderTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 4 },
  orderId: { flex: 1, fontSize: 16, fontFamily: "Manrope-Bold", color: "#1F2A26" },
  orderStatus: { fontSize: 12, fontFamily: "Manrope-SemiBold" },
  orderStore: { fontSize: 14, fontFamily: "Outfit-Regular", color: "#5F6B66", marginBottom: 8 },
  orderBottom: { flexDirection: "row", justifyContent: "space-between" },
  orderMeta: { fontSize: 12, fontFamily: "Outfit-Regular", color: "#5F6B66" },
  orderAmount: { fontSize: 16, fontFamily: "Manrope-Bold", color: "#1F2A26" },
  escrowHint: { fontSize: 12, fontFamily: "Outfit-Medium", color: "#076B51", marginTop: 8 },
  reviewBtn: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 10, alignSelf: "flex-start", backgroundColor: "rgba(7,107,81,0.08)", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6 },
  disputeBtn: { backgroundColor: "rgba(251,99,99,0.08)" },
  reviewBtnText: { fontSize: 12, fontFamily: "Manrope-SemiBold", color: "#076B51" },
});
