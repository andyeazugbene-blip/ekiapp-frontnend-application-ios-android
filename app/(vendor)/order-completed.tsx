import React, { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { orderService } from "../../services/orderService";
import { Order } from "../../types/order";
import { goBackOrReplace } from "../../utils/navigation";
import { formatMoney } from "../../utils/currency";
import { PageHeader } from "../../components/shared/PageHeader";
import { EmptyState } from "../../components/shared/PremiumBlocks";


export default function OrderCompletedScreen() {
  const router = useRouter();
  const { id, deliveryCode, expiresAt } = useLocalSearchParams<{ id?: string; deliveryCode?: string; expiresAt?: string }>();

  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(Boolean(id));

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    (async () => {
      try {
        const o = await orderService.getVendorOrderById(id);
        if (!cancelled) setOrder(o);
      } catch {
        // Silent: fall back to generic copy
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [id]);

  const itemsCount = order?.items?.length ?? 0;
  const total = order?.total ?? 0;
  const earnings = order?.vendorEarnings || total;
  const isDelivered = order?.status === "delivered" || order?.status === "completed";
  const isSent = order?.status === "dispatched" || order?.status === "in_transit";

  // Opened from an old link, or the order couldn't be read: never claim it was sent.
  if (!loading && !isDelivered && !isSent) {
    return (
      <SafeAreaView style={styles.container} edges={[]}>
        <PageHeader title="Order" back="/(vendor)/orders" />
        <EmptyState
          icon="cube-outline"
          title={order ? "This order hasn't been sent" : "We can't show this order"}
          body={order ? "Open it to see where it stands." : "Open it again from your orders."}
          actionLabel={order ? "Open the order" : "Back to orders"}
          onAction={() => router.replace((order ? { pathname: "/(vendor)/order-detail", params: { id: order.id } } : "/(vendor)/orders") as any)}
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={[]}>
      <PageHeader title={loading ? "Order" : isDelivered ? "Order Complete" : "Shipment Confirmed"} subtitle={loading ? undefined : isDelivered ? "This order has been fulfilled" : "Buyer has been notified"} />

      {loading ? (
        <View style={styles.placeholder}>
          <ActivityIndicator color="#076B51" />
        </View>
      ) : (
        <View style={styles.content}>
          <View style={styles.card}>
            <View style={styles.iconWrap}>
              <View style={styles.iconCircle}>
                <Ionicons name={isDelivered ? "checkmark-done" : "airplane-outline"} size={36} color="#FFFFFF" />
              </View>
            </View>
            <Text style={styles.title}>{isDelivered ? "Order Delivered!" : "Shipment Confirmed"}</Text>
            <Text style={styles.subtitle}>
              {order
                ? `Order ${order.orderNumber || `#${order.id}`} ${isDelivered ? "has been successfully delivered to the buyer" : "is on its way to the buyer"}.`
                : "The order has been updated."}
            </Text>

            {typeof deliveryCode === "string" && deliveryCode.length > 0 ? (
              <View style={styles.codeCard}>
                <Text style={styles.codeCardLabel}>Delivery confirmation code</Text>
                <Text style={styles.codeCardValue}>{deliveryCode}</Text>
                <Text style={styles.codeCardHint}>
                  Share this code with the rider or buyer. It expires {typeof expiresAt === "string" && expiresAt ? new Date(expiresAt).toLocaleString() : "after the protection window"}.
                </Text>
              </View>
            ) : null}

            {order ? (
              <View style={styles.summaryBox}>
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>Items</Text>
                  <Text style={styles.summaryValue}>{itemsCount} {itemsCount === 1 ? "product" : "products"}</Text>
                </View>
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>Total</Text>
                  <Text style={styles.summaryValue}>{formatMoney(total, order.currency)}</Text>
                </View>
                <View style={styles.summaryRow}>
                  <Text style={styles.summaryLabel}>Your earnings</Text>
                  <Text style={[styles.summaryValue, { color: "#076B51" }]}>{formatMoney(earnings, order.currency)}</Text>
                </View>
              </View>
            ) : null}

            <View style={styles.noteRow}>
              <Ionicons name="wallet-outline" size={16} color="#076B51" />
              <Text style={styles.noteText}>{isDelivered ? "Your earnings from this order are in your wallet." : "Earnings will be available for withdrawal after delivery is confirmed."}</Text>
            </View>
          </View>

          <View style={styles.buttons}>
            <TouchableOpacity onPress={() => router.push("/(vendor)/orders" as any)} activeOpacity={0.85} style={styles.primaryButton}>
              <Text style={styles.primaryButtonText}>View Orders</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() =>
                order?.id
                  ? goBackOrReplace(router, { pathname: "/(vendor)/order-detail", params: { id: order.id } } as any)
                  : goBackOrReplace(router, "/(vendor)/orders" as any)
              }
              activeOpacity={0.85}
              style={styles.secondaryButton}
            >
              <Text style={styles.secondaryButtonText}>View Order Details</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F7F8F7" },
  placeholder: { flex: 1, alignItems: "center", justifyContent: "center" },
  content: { flex: 1, paddingHorizontal: 16, paddingTop: 24, justifyContent: "space-between", paddingBottom: 40 },
  card: { backgroundColor: "#FFFFFF", borderRadius: 20, padding: 24, alignItems: "center" },
  iconWrap: { width: 88, height: 88, borderRadius: 32, backgroundColor: "#E7F4EE", alignItems: "center", justifyContent: "center", marginBottom: 20 },
  iconCircle: { width: 64, height: 64, borderRadius: 22, backgroundColor: "#076B51", alignItems: "center", justifyContent: "center" },
  title: { fontSize: 22, fontFamily: "Manrope-Bold", color: "#1F2A26", textAlign: "center" },
  subtitle: { fontSize: 14, fontFamily: "Outfit-Regular", color: "#5F6B66", textAlign: "center", marginTop: 8, lineHeight: 21 },
  summaryBox: { width: "100%", marginTop: 20, backgroundColor: "#F1F4F2", borderRadius: 16, padding: 16 },
  summaryRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 6 },
  summaryLabel: { fontSize: 14, fontFamily: "Outfit-Regular", color: "#5F6B66" },
  summaryValue: { fontSize: 14, fontFamily: "Manrope-Bold", color: "#1F2A26" },
  noteRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 16 },
  noteText: { flex: 1, fontSize: 12, fontFamily: "Outfit-Regular", color: "#076B51", lineHeight: 18 },
  codeCard: { width: "100%", marginTop: 18, backgroundColor: "#FFF6E0", borderRadius: 16, padding: 16 },
  codeCardLabel: { fontSize: 12, fontFamily: "Outfit-Medium", color: "#8A5A00" },
  codeCardValue: { fontSize: 28, fontFamily: "Manrope-Bold", color: "#1F2A26", marginTop: 6, letterSpacing: 1.2 },
  codeCardHint: { fontSize: 12, fontFamily: "Outfit-Regular", color: "#8A5A00", lineHeight: 18, marginTop: 8 },
  buttons: { gap: 12 },
  primaryButton: { height: 52, borderRadius: 14, backgroundColor: "#076B51", alignItems: "center", justifyContent: "center" },
  primaryButtonText: { fontSize: 16, fontFamily: "Manrope-Bold", color: "#FFFFFF" },
  secondaryButton: { height: 52, borderRadius: 14, borderWidth: 1, borderColor: "#076B51", alignItems: "center", justifyContent: "center" },
  secondaryButtonText: { fontSize: 16, fontFamily: "Manrope-Bold", color: "#076B51" },
});
