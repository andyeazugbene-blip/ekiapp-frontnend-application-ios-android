import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { RestockCard } from "../../components/buyer/RestockCard";
import { BuyerHandover } from "../../components/home-cook/BuyerHandover";
import { PayerGiftCard } from "../../components/home-cook/GiftCard";
import { HandoverCard, MealLineNotes } from "../../components/home-cook/HandoverCard";
import { Ionicons } from "@expo/vector-icons";
import { ApiRequestError } from "../../services/api";
import {
  canBuyerConfirmDelivery,
  canBuyerOpenDispute,
  deriveEscrowStatus,
  foodStatusText,
  getEscrowStatusColor,
  getEscrowStatusLabel,
  getEscrowTimeline,
} from "../../services/escrowStatus";
import { orderService, type Shipment } from "../../services/orderService";
import type { Order } from "../../types/order";
import { disputeService, type DeliveryProofItem, type DisputeType } from "../../services/disputeService";
import { classifyFailure } from "../../utils/disputeHelpers";
import { DeliveryProofList } from "../../components/shared/DeliveryProofList";
import { openConversationThread } from "../../utils/messaging";
import { vendorService } from "../../services/vendorService";
import { goBackOrReplace } from "../../utils/navigation";

const DISPUTE_OPTIONS: { id: string; label: string; type: DisputeType }[] = [
  { id: "not_received", label: "Order not received", type: "NOT_RECEIVED" },
  { id: "wrong_item", label: "Wrong item", type: "WRONG_ITEM" },
  { id: "damaged", label: "Damaged item", type: "DAMAGED" },
  { id: "other", label: "Other", type: "OTHER" },
];

import { formatMoney } from "../../utils/currency";
import { BackButton } from "../../components/shared/BackButton";

function paymentProviderLabel(order?: Order | null): string {
  const provider = (order?.paymentProvider ?? "").toLowerCase();
  if (provider === "paystack") return "Paystack";
  if (provider === "stripe") return "Stripe";
  if (provider === "wallet") return "Wallet";
  if (provider === "gift_card") return "Gift card";
  if ((order?.escrowType ?? "").toLowerCase() === "domestic_africa") return "Paystack";
  return "Provider unavailable";
}

function supportCopy(order?: Order | null): string {
  if ((order?.escrowType ?? "").toLowerCase() !== "domestic_africa") {
    return "We pay the vendor after delivery is confirmed.";
  }
  return "We pay the vendor after delivery is confirmed, or when the confirmation period ends.";
}

export default function TrackOrderScreen() {

  const orderMoney = (orderOrCurrency: any, amount?: number): string => {
    const sourceCurrency = typeof orderOrCurrency === "string"
      ? orderOrCurrency
      : (orderOrCurrency?.currency ?? "GBP");
    return formatMoney(amount ?? 0, sourceCurrency);
  };

  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string; orderId?: string }>();
  const resolvedOrderId = typeof params.orderId === "string" && params.orderId.length > 0 ? params.orderId : params.id;

  const [order, setOrder] = useState<Order | null>(null);
  const [shipment, setShipment] = useState<Shipment | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [confirmModalVisible, setConfirmModalVisible] = useState(false);
  const [confirmCode, setConfirmCode] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [resendingOtp, setResendingOtp] = useState(false);
  const [otpDeliveryHint, setOtpDeliveryHint] = useState("");
  const [disputeModalVisible, setDisputeModalVisible] = useState(false);
  const [disputeReason, setDisputeReason] = useState<string>(DISPUTE_OPTIONS[0].id);
  const [disputeSubmitting, setDisputeSubmitting] = useState(false);
  const [proofItems, setProofItems] = useState<DeliveryProofItem[]>([]);
  const [proofError, setProofError] = useState("");

  /** `quiet` keeps the screen up while it refreshes, so a message just shown stays readable. */
  const load = useCallback(async (quiet = false) => {
    if (!resolvedOrderId) {
      setError("Missing order id.");
      setLoading(false);
      return;
    }

    if (!quiet) setLoading(true);
    setError("");

    try {
      const [nextOrder, nextShipment] = await Promise.all([
        orderService.getBuyerOrderById(resolvedOrderId),
        orderService.getShipmentByOrder(resolvedOrderId).catch(() => null),
      ]);
      setOrder(nextOrder);
      setShipment(nextShipment);
      // Delivery proof is supplementary: a failure here must not hide the order itself.
      disputeService
        .listDeliveryProofAsBuyer(resolvedOrderId)
        .then((items) => {
          setProofItems(items);
          setProofError("");
        })
        .catch((proofErr) => setProofError(classifyFailure(proofErr).message));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load order details.");
    } finally {
      setLoading(false);
    }
  }, [resolvedOrderId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const escrowStatus = useMemo(() => deriveEscrowStatus(order), [order]);
  const ekiOffer = order ? order.total - (order.paidAmount ?? order.total) : 0;
  const timeline = useMemo(() => getEscrowTimeline(order), [order]);
  const confirmDeliveryEnabled = canBuyerConfirmDelivery(order);
  const disputeEnabled = canBuyerOpenDispute(order);
  const hasDispute = Boolean(order?.dispute) || order?.status === "disputed";
  const isEscrowOrder = (order?.escrowType ?? "").toLowerCase() === "domestic_africa";
  // Orders paid by card abroad go through the report form; the server takes them from dispatch on.
  const reportEnabled = !isEscrowOrder && ["dispatched", "in_transit", "delivered"].includes(order?.status ?? "");

  const handleConfirmDelivery = async () => {
    if (!order) return;
    if (!confirmCode.trim()) {
      Alert.alert("Enter delivery code", "Ask the rider for the 6-digit delivery code and enter it here.");
      return;
    }

    setConfirming(true);
    try {
      await orderService.confirmBuyerDelivery(order.id, confirmCode.trim());
      setConfirmModalVisible(false);
      setConfirmCode("");
      await load();
      Alert.alert("Delivery confirmed", "Thank you. We'll now pay the vendor.");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not confirm delivery.";
      Alert.alert("Confirmation failed", message);
    } finally {
      setConfirming(false);
    }
  };

  const handleResendOtp = async () => {
    if (!order) return;
    setResendingOtp(true);
    try {
      const result = await orderService.resendBuyerDeliveryOtp(order.id);
      const hint = result.otpSentTo ? `A new OTP was sent to ${result.otpSentTo}.` : "A new OTP was sent.";
      setOtpDeliveryHint(hint);
      Alert.alert("OTP sent", hint);
    } catch (err) {
      Alert.alert("Could not resend OTP", err instanceof Error ? err.message : "Please try again.");
    } finally {
      setResendingOtp(false);
    }
  };

  const handleDisputePress = () => {
    if (!order) return;

    if (hasDispute) {
      router.push({ pathname: "/(buyer)/dispute-detail", params: { orderId: order.id } } as any);
      return;
    }

    if (reportEnabled) {
      router.push({ pathname: "/(buyer)/report-issue", params: { orderId: order.id } } as any);
      return;
    }

    if (!disputeEnabled) {
      Alert.alert(
        "You can't report this yet",
        isEscrowOrder
          ? "You can report an issue after the order is shipped and before payment is released or refunded."
          : "You can report an issue once the order is on its way. Until then, message the vendor.",
      );
      return;
    }

    setDisputeModalVisible(true);
  };

  const handleMessageVendor = () => {
    if (!order) return;
    const start = async () => {
      const vendor = await vendorService.getVendorById(order.vendorId);
      return openConversationThread({
        participantId: vendor.userId ?? order.vendorId,
        participantName: vendor.storeName || order.vendorName,
        participantAvatar: vendor.avatar ?? vendor.coverImage,
        participantRole: "vendor",
        orderId: order.id,
      });
    };
    start()
      .then(() => router.push("/(buyer)/message-chat" as any))
      .catch((err) => {
        Alert.alert("Message unavailable", err instanceof Error ? err.message : "Could not open the conversation.");
      });
  };

  const handleSubmitDispute = async () => {
    if (!order) return;
    const selectedIssue = DISPUTE_OPTIONS.find((item) => item.id === disputeReason);
    if (!selectedIssue) return;

    setDisputeSubmitting(true);
    try {
      await orderService.openBuyerDispute(order.id, selectedIssue.label, { type: selectedIssue.type });
      setDisputeModalVisible(false);
      await load();
      Alert.alert("Dispute opened", "The issue is now recorded and the vendor is not paid while support reviews it.");
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 409) {
        Alert.alert("Dispute already exists", err.message);
      } else {
        Alert.alert("Could not open dispute", err instanceof Error ? err.message : "Please try again.");
      }
    } finally {
      setDisputeSubmitting(false);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.container} edges={["top"]}>
        <Header onBack={() => goBackOrReplace(router, "/(buyer)/orders" as any)} />
        <View style={styles.stateScreen}>
          <ActivityIndicator color="#076B51" />
        </View>
      </SafeAreaView>
    );
  }

  if (!order) {
    return (
      <SafeAreaView style={styles.container} edges={["top"]}>
        <Header onBack={() => goBackOrReplace(router, "/(buyer)/orders" as any)} />
        <View style={styles.stateScreen}>
          <Text style={styles.errorText}>{error || "Order not found."}</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <Header onBack={() => goBackOrReplace(router, "/(buyer)/orders" as any)} />

      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.summaryCard}>
          <View style={styles.summaryTop}>
            <View>
              <Text style={styles.summaryTitle}>Order summary</Text>
              <Text style={styles.orderNumber}>{order.orderNumber}</Text>
            </View>
            <View style={[styles.statusBadge, { backgroundColor: `${getEscrowStatusColor(escrowStatus)}18` }]}>
              <Text style={[styles.statusBadgeText, { color: getEscrowStatusColor(escrowStatus) }]}>
                {foodStatusText(order, true) ?? getEscrowStatusLabel(escrowStatus)}
              </Text>
            </View>
          </View>

          <View style={styles.summaryGrid}>
            <InfoTile label="Payment provider" value={paymentProviderLabel(order)} />
            <InfoTile label={ekiOffer > 0 ? "You paid" : "Total"} value={orderMoney(order, order.paidAmount ?? order.total)} />
            {ekiOffer > 0 ? <InfoTile label="Eki offer" value={`−${orderMoney(order, ekiOffer)} off ${orderMoney(order, order.total)}`} /> : null}
            {order.giftCardPaid ? <InfoTile label="Paid with a gift card" value={orderMoney(order, order.giftCardPaid)} /> : null}
            <InfoTile label="Payment status" value={(order.food && order.status === "cancelled" && order.paymentStatus === "paid" ? "refunded" : order.paymentStatus).replace(/\b\w/g, (char) => char.toUpperCase())} />
            <InfoTile label={order.handover ? order.handover.label : "Delivery country"} value={order.handover ? order.handover.when : order.deliveryDetails.country || "Unavailable"} />
          </View>

          {isEscrowOrder ? (
            <View style={styles.protectionCard}>
              <Ionicons name="shield-checkmark-outline" size={18} color="#076B51" />
              <Text style={styles.protectionText}>{supportCopy(order)}</Text>
            </View>
          ) : null}

          {shipment?.trackingNumber ? (
            <Text style={styles.shipmentMeta}>
              {shipment.carrier ? `${shipment.carrier} • ` : ""}
              {shipment.trackingNumber}
            </Text>
          ) : null}
        </View>

        {order.gift && order.status !== "cancelled" && order.status !== "refunded" && order.status !== "delivered" && order.status !== "completed" ? <PayerGiftCard gift={order.gift} /> : null}
        {order.handover && order.status !== "cancelled" && order.status !== "refunded" ? <BuyerHandover order={order} onChanged={() => load(true)} /> : null}

        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>{order.handover ? "Your order" : "Payment timeline"}</Text>
          {timeline.map((step, index) => (
            <View key={step.key} style={styles.timelineRow}>
              <View style={styles.timelineRail}>
                <View
                  style={[
                    styles.timelineDot,
                    step.done && styles.timelineDotDone,
                    step.current && styles.timelineDotCurrent,
                  ]}
                />
                {index < timeline.length - 1 ? (
                  <View
                    style={[
                      styles.timelineLine,
                      (step.done || step.current) && styles.timelineLineActive,
                    ]}
                  />
                ) : null}
              </View>
              <View style={styles.timelineCopy}>
                <Text style={styles.timelineLabel}>{step.label}</Text>
                <Text style={styles.timelineCaption}>{step.caption}</Text>
              </View>
            </View>
          ))}
        </View>

        {isEscrowOrder ? (
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Delivery OTP</Text>
            <Text style={styles.deliveryText}>
              When the vendor dispatches this order, Eki sends a 6-digit delivery OTP to your phone. Enter it here after
              you receive the goods. Then Eki confirms delivery and pays the vendor.
            </Text>
            {otpDeliveryHint ? <Text style={styles.otpHintText}>{otpDeliveryHint}</Text> : null}
            <TouchableOpacity
              activeOpacity={0.86}
              onPress={() => setConfirmModalVisible(true)}
              disabled={!confirmDeliveryEnabled}
              style={[styles.otpActionButton, !confirmDeliveryEnabled && styles.buttonDisabled]}
            >
              <Ionicons name="keypad-outline" size={18} color="#FFFFFF" />
              <Text style={styles.otpActionButtonText}>
                {confirmDeliveryEnabled ? "Enter delivery OTP" : "Waiting for dispatch OTP"}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              activeOpacity={0.86}
              onPress={handleResendOtp}
              disabled={!confirmDeliveryEnabled || resendingOtp}
              style={[styles.otpResendButton, (!confirmDeliveryEnabled || resendingOtp) && styles.buttonDisabled]}
            >
              <Text style={styles.otpResendText}>{resendingOtp ? "Sending OTP..." : "Resend OTP to phone"}</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {!isEscrowOrder && order && !order.handover && (order.status === "dispatched" || order.status === "in_transit") ? (
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Confirm delivery</Text>
            <Text style={styles.deliveryText}>
              Have you received your order? Tap below to confirm delivery. This lets the vendor know you received your items.
            </Text>
            <TouchableOpacity
              activeOpacity={0.86}
              onPress={() => {
                Alert.alert(
                  "Confirm delivery?",
                  "This confirms you have received your order from the vendor.",
                  [
                    { text: "Cancel", style: "cancel" },
                    {
                      text: "Confirm",
                      onPress: async () => {
                        setConfirming(true);
                        try {
                          await orderService.confirmBuyerDelivery(order.id, "");
                          await load();
                          Alert.alert("Delivery confirmed", "Thank you! The vendor will be notified.");
                        } catch (err) {
                          Alert.alert("Error", err instanceof Error ? err.message : "Could not confirm delivery");
                        } finally {
                          setConfirming(false);
                        }
                      },
                    },
                  ]
                );
              }}
              disabled={confirming}
              style={[styles.otpActionButton, confirming && styles.buttonDisabled]}
            >
              <Ionicons name="checkmark-circle-outline" size={18} color="#FFFFFF" />
              <Text style={styles.otpActionButtonText}>{confirming ? "Confirming..." : "Mark as Received"}</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {order && (order.status === "delivered" || order.status === "completed") && order.items.length > 0 && !order.handover ? <RestockCard order={order} /> : null}

        {proofItems.length > 0 ? (
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Delivery proof</Text>
            <DeliveryProofList items={proofItems} byLabel="Seller" />
          </View>
        ) : proofError ? (
          <View style={styles.sectionCard}>
            <Text style={styles.sectionTitle}>Delivery proof</Text>
            <Text style={styles.helperText}>{proofError}</Text>
            <TouchableOpacity onPress={() => void load()} activeOpacity={0.86} accessibilityRole="button">
              <Text style={styles.modalLinkButtonText}>Try again</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        <View style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>{order.handover ? "Your meals" : "Delivery details"}</Text>
          {order.handover ? (
            <>
              <HandoverCard handover={order.handover} />
              {order.items.map((item, index) => (
                <View key={`${item.product.id}-${index}`} style={{ marginTop: 14 }}>
                  <Text style={styles.deliveryText}>{`${item.quantity} x ${item.product.name}`}</Text>
                  {item.meal ? <MealLineNotes meal={item.meal} /> : null}
                </View>
              ))}
            </>
          ) : (
            <Text style={styles.deliveryText}>
              {order.deliveryAddress || order.deliveryDetails.address || "Delivery address unavailable."}
            </Text>
          )}
          {order.escrowExpiresAt ? (
            <Text style={styles.helperText}>
              Protection window ends {new Date(order.escrowExpiresAt).toLocaleString()}
            </Text>
          ) : null}
        </View>
      </ScrollView>

      <View style={styles.bottomActions}>
        {isEscrowOrder && confirmDeliveryEnabled ? (
          <TouchableOpacity
            activeOpacity={0.86}
            onPress={() => setConfirmModalVisible(true)}
            disabled={!confirmDeliveryEnabled}
            style={[styles.primaryButton, !confirmDeliveryEnabled && styles.buttonDisabled]}
          >
            <Text style={styles.primaryButtonText}>Confirm Delivery (OTP)</Text>
          </TouchableOpacity>
        ) : null}

        {!isEscrowOrder && !order.handover && (order?.status === "dispatched" || order?.status === "in_transit") ? (
          <TouchableOpacity
            activeOpacity={0.86}
            onPress={() => {
              Alert.alert("Confirm delivery?", "This confirms you have received your order.", [
                { text: "Cancel", style: "cancel" },
                { text: "Confirm", onPress: async () => {
                  setConfirming(true);
                  try {
                    await orderService.confirmBuyerDelivery(order.id, "");
                    await load();
                    Alert.alert("Delivery confirmed", "Thank you!");
                  } catch (err) {
                    Alert.alert("Error", err instanceof Error ? err.message : "Could not confirm delivery");
                  } finally {
                    setConfirming(false);
                  }
                }},
              ]);
            }}
            disabled={confirming}
            style={[styles.primaryButton, confirming && styles.buttonDisabled]}
          >
            <Text style={styles.primaryButtonText}>{confirming ? "Processing..." : "Mark as Received"}</Text>
          </TouchableOpacity>
        ) : null}

        <TouchableOpacity activeOpacity={0.86} onPress={handleMessageVendor} style={styles.secondaryButton}>
          <Text style={styles.secondaryButtonText}>{order.handover ? "Message the cook" : "Message Vendor"}</Text>
        </TouchableOpacity>

        {order.handover && !hasDispute ? null : <TouchableOpacity accessibilityRole="button" activeOpacity={0.86} onPress={handleDisputePress} style={{ minHeight: 44, justifyContent: "center" }}>
          <Text style={[styles.disputeText, !disputeEnabled && !reportEnabled && styles.disputeTextMuted]}>
            {hasDispute ? "View dispute" : "Report an issue"}
          </Text>
        </TouchableOpacity>}
      </View>

      <Modal visible={confirmModalVisible} transparent animationType="fade" onRequestClose={() => setConfirmModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Confirm delivery</Text>
            <Text style={styles.modalBody}>
              Enter the 6-digit OTP sent to your phone when the vendor dispatched the order. The vendor is paid only after this code is confirmed.
            </Text>
            {otpDeliveryHint ? <Text style={styles.otpHintText}>{otpDeliveryHint}</Text> : null}

            <View style={styles.codeInputWrap}>
              <TextInput
                value={confirmCode}
                onChangeText={(value) => setConfirmCode(value.replace(/\D/g, "").slice(0, 6))}
                keyboardType="number-pad"
                placeholder="123456"
                placeholderTextColor="#8A8F94"
                maxLength={6}
                style={styles.codeInput}
              />
            </View>

            <TouchableOpacity
              activeOpacity={0.86}
              onPress={handleConfirmDelivery}
              disabled={confirming}
              style={[styles.modalPrimaryButton, confirming && styles.buttonDisabled]}
            >
              <Text style={styles.modalPrimaryButtonText}>{confirming ? "Confirming..." : "Confirm Delivery"}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.86}
              onPress={handleResendOtp}
              disabled={resendingOtp}
              style={styles.modalLinkButton}
            >
              <Text style={styles.modalLinkButtonText}>{resendingOtp ? "Sending OTP..." : "Resend OTP to phone"}</Text>
            </TouchableOpacity>

            <TouchableOpacity activeOpacity={0.86} onPress={() => setConfirmModalVisible(false)} style={styles.modalSecondaryButton}>
              <Text style={styles.modalSecondaryButtonText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <Modal visible={disputeModalVisible} transparent animationType="fade" onRequestClose={() => setDisputeModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Report an issue</Text>
            <Text style={styles.modalBody}>Tell us what went wrong with your order.</Text>

            <View style={styles.disputeOptionList}>
              {DISPUTE_OPTIONS.map((option) => {
                const selected = disputeReason === option.id;
                return (
                  <TouchableOpacity
                    key={option.id}
                    onPress={() => setDisputeReason(option.id)}
                    activeOpacity={0.86}
                    style={[styles.disputeOption, selected && styles.disputeOptionActive]}
                  >
                    <Text style={[styles.disputeOptionText, selected && styles.disputeOptionTextActive]}>{option.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <TouchableOpacity
              activeOpacity={0.86}
              onPress={handleSubmitDispute}
              disabled={disputeSubmitting}
              style={[styles.disputeSubmitButton, disputeSubmitting && styles.buttonDisabled]}
            >
              <Ionicons name="warning-outline" size={16} color="#FFFFFF" />
              <Text style={styles.disputeSubmitButtonText}>{disputeSubmitting ? "Submitting..." : "Submit Issue"}</Text>
            </TouchableOpacity>

            <TouchableOpacity activeOpacity={0.86} onPress={() => setDisputeModalVisible(false)} style={styles.modalSecondaryButton}>
              <Text style={styles.modalSecondaryButtonText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function Header({ onBack }: { onBack: () => void }) {
  return (
    <View style={styles.header}>
      <BackButton onPress={onBack} />
      <Text style={styles.headerTitle}>Track your order</Text>
    </View>
  );
}

function InfoTile({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoTile}>
      <Text style={styles.infoTileLabel}>{label}</Text>
      <Text style={styles.infoTileValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#FAF9F5" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  backButton: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#182722",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.06,
    shadowRadius: 18,
    elevation: 3,
  },
  headerTitle: {
    color: "#2B2B2B",
    fontSize: 24,
    lineHeight: 30,
    fontFamily: "Manrope-ExtraBold",
  },
  stateScreen: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  errorText: {
    color: "#FB6363",
    fontSize: 14,
    lineHeight: 20,
    fontFamily: "Outfit-Regular",
    textAlign: "center",
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 24,
    gap: 18,
  },
  summaryCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 28,
    padding: 20,
    shadowColor: "#182722",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.05,
    shadowRadius: 20,
    elevation: 2,
  },
  summaryTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 12,
  },
  summaryTitle: {
    color: "#8A8F94",
    fontSize: 13,
    lineHeight: 18,
    fontFamily: "Outfit-Regular",
  },
  orderNumber: {
    color: "#2B2B2B",
    fontSize: 20,
    lineHeight: 28,
    fontFamily: "Manrope-Bold",
    marginTop: 4,
  },
  statusBadge: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  statusBadgeText: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: "Manrope-SemiBold",
  },
  summaryGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    marginTop: 18,
  },
  infoTile: {
    width: "47%",
    backgroundColor: "#F6F7F7",
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  infoTileLabel: {
    color: "#8A8F94",
    fontSize: 12,
    lineHeight: 16,
    fontFamily: "Outfit-Regular",
  },
  infoTileValue: {
    color: "#2B2B2B",
    fontSize: 15,
    lineHeight: 22,
    fontFamily: "Manrope-Bold",
    marginTop: 6,
  },
  protectionCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    backgroundColor: "rgba(7,107,81,0.08)",
    borderRadius: 18,
    padding: 14,
    marginTop: 16,
  },
  protectionText: {
    flex: 1,
    color: "#24564A",
    fontSize: 13,
    lineHeight: 19,
    fontFamily: "Outfit-Regular",
  },
  shipmentMeta: {
    color: "#076B51",
    fontSize: 12,
    lineHeight: 18,
    fontFamily: "Outfit-Medium",
    marginTop: 14,
  },
  sectionCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 28,
    padding: 20,
    shadowColor: "#182722",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.04,
    shadowRadius: 20,
    elevation: 2,
  },
  sectionTitle: {
    color: "#2B2B2B",
    fontSize: 18,
    lineHeight: 24,
    fontFamily: "Manrope-Bold",
    marginBottom: 18,
  },
  timelineRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    minHeight: 74,
  },
  timelineRail: {
    width: 30,
    alignItems: "center",
  },
  timelineDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: "#D6E3DD",
    marginTop: 4,
  },
  timelineDotDone: {
    backgroundColor: "#076B51",
  },
  timelineDotCurrent: {
    backgroundColor: "#D97706",
  },
  timelineLine: {
    width: 2,
    flex: 1,
    marginTop: 4,
    backgroundColor: "#D6E3DD",
  },
  timelineLineActive: {
    backgroundColor: "#076B51",
  },
  timelineCopy: {
    flex: 1,
    paddingLeft: 12,
    paddingBottom: 16,
  },
  timelineLabel: {
    color: "#2B2B2B",
    fontSize: 16,
    lineHeight: 22,
    fontFamily: "Manrope-Bold",
  },
  timelineCaption: {
    color: "#8A8F94",
    fontSize: 13,
    lineHeight: 19,
    fontFamily: "Outfit-Regular",
    marginTop: 4,
  },
  deliveryText: {
    color: "#2B2B2B",
    fontSize: 14,
    lineHeight: 21,
    fontFamily: "Outfit-Regular",
  },
  helperText: {
    color: "#8A8F94",
    fontSize: 12,
    lineHeight: 18,
    fontFamily: "Outfit-Regular",
    marginTop: 10,
  },
  otpActionButton: {
    height: 54,
    borderRadius: 16,
    backgroundColor: "#076B51",
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
    marginTop: 16,
  },
  otpActionButtonText: {
    color: "#FFFFFF",
    fontSize: 15,
    lineHeight: 21,
    fontFamily: "Manrope-Bold",
  },
  otpResendButton: {
    alignSelf: "center",
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 6,
  },
  otpResendText: {
    color: "#076B51",
    fontSize: 14,
    lineHeight: 20,
    fontFamily: "Manrope-SemiBold",
  },
  bottomActions: {
    paddingHorizontal: 20,
    paddingBottom: 24,
    gap: 12,
    alignItems: "center",
  },
  primaryButton: {
    width: "100%",
    height: 56,
    borderRadius: 18,
    backgroundColor: "#076B51",
    alignItems: "center",
    justifyContent: "center",
  },
  primaryButtonText: {
    color: "#FFFFFF",
    fontSize: 16,
    lineHeight: 22,
    fontFamily: "Manrope-Bold",
  },
  secondaryButton: {
    width: "100%",
    height: 56,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: "#0A6C52",
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryButtonText: {
    color: "#0A6C52",
    fontSize: 16,
    lineHeight: 22,
    fontFamily: "Manrope-Bold",
  },
  disputeText: {
    color: "#FB6363",
    fontSize: 15,
    lineHeight: 21,
    fontFamily: "Manrope-Bold",
  },
  disputeTextMuted: {
    color: "#C79595",
  },
  buttonDisabled: {
    opacity: 0.55,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(17,24,39,0.4)",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 20,
  },
  modalCard: {
    width: "100%",
    backgroundColor: "#FFFFFF",
    borderRadius: 24,
    padding: 22,
  },
  modalTitle: {
    color: "#2B2B2B",
    fontSize: 20,
    lineHeight: 28,
    fontFamily: "Manrope-Bold",
  },
  modalBody: {
    color: "#687076",
    fontSize: 14,
    lineHeight: 21,
    fontFamily: "Outfit-Regular",
    marginTop: 8,
  },
  otpHintText: {
    color: "#076B51",
    fontSize: 12,
    lineHeight: 18,
    fontFamily: "Outfit-Medium",
    marginTop: 10,
  },
  codeInputWrap: {
    marginTop: 18,
    backgroundColor: "#F6F7F7",
    borderRadius: 16,
    paddingHorizontal: 16,
  },
  codeInput: {
    height: 54,
    color: "#2B2B2B",
    fontSize: 18,
    lineHeight: 24,
    fontFamily: "Manrope-Bold",
    letterSpacing: 1.2,
  },
  modalPrimaryButton: {
    height: 54,
    borderRadius: 16,
    backgroundColor: "#076B51",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 18,
  },
  modalPrimaryButtonText: {
    color: "#FFFFFF",
    fontSize: 15,
    lineHeight: 21,
    fontFamily: "Manrope-Bold",
  },
  modalLinkButton: {
    alignSelf: "center",
    paddingVertical: 10,
    marginTop: 6,
  },
  modalLinkButtonText: {
    color: "#076B51",
    fontSize: 14,
    lineHeight: 20,
    fontFamily: "Manrope-SemiBold",
  },
  modalSecondaryButton: {
    height: 52,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 10,
  },
  modalSecondaryButtonText: {
    color: "#8A8F94",
    fontSize: 15,
    lineHeight: 21,
    fontFamily: "Manrope-Bold",
  },
  disputeOptionList: {
    marginTop: 18,
    gap: 10,
  },
  disputeOption: {
    borderRadius: 16,
    backgroundColor: "#F6F7F7",
    paddingHorizontal: 16,
    paddingVertical: 18,
  },
  disputeOptionActive: {
    backgroundColor: "#2B2B2B",
  },
  disputeOptionText: {
    color: "#2B2B2B",
    fontSize: 15,
    fontFamily: "Manrope-SemiBold",
  },
  disputeOptionTextActive: {
    color: "#FFFFFF",
  },
  disputeSubmitButton: {
    height: 54,
    borderRadius: 16,
    backgroundColor: "#FB6363",
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
    marginTop: 18,
  },
  disputeSubmitButtonText: {
    color: "#FFFFFF",
    fontSize: 15,
    lineHeight: 21,
    fontFamily: "Manrope-Bold",
  },
});
