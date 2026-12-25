import React, { useCallback, useState } from "react";
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { Ionicons } from "@expo/vector-icons";
import { giftCardService, type GiftCard, type PurchasedGiftCard } from "../../services/giftCardService";
import { RemoteImage } from "../../components/ui/RemoteImage";
import { useFeatureStore } from "../../stores/featureStore";
import { PageHeader } from "../../components/shared/PageHeader";

const STATE_WORDS: Record<string, string> = { REDEEMED: "Used up", EXPIRED: "Expired", PAUSED: "Paused by Eki", CANCELLED: "Cancelled" };

function cardState(item: PurchasedGiftCard): string {
  const state = item.status ?? (item.isRedeemed ? "REDEEMED" : "ACTIVE");
  return STATE_WORDS[state] ?? `${item.currency} ${((item.remainingBalance ?? item.amount) / 100).toFixed(2)} left`;
}

export default function GiftCardsScreen() {
  const router = useRouter();
  const [active, setActive] = useState<GiftCard[]>([]);
  const [link, setShopUrl] = useState<string | null>(null);
  const selling = useFeatureStore((s) => s.giftCards);
  const shopUrl = selling ? link : null;
  const [purchased, setPurchased] = useState<PurchasedGiftCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [redeemCode, setRedeemCode] = useState("");
  const [redeeming, setRedeeming] = useState(false);

  const redeem = async () => {
    if (!redeemCode.trim() || redeeming) return;
    setRedeeming(true);
    try {
      const res = await giftCardService.redeem(redeemCode.trim());
      Alert.alert("Gift card redeemed", `${res.currency.toUpperCase()} ${(res.amountMinor / 100).toFixed(2)} was added to your wallet.`);
      setRedeemCode("");
    } catch (e: any) {
      Alert.alert("Could not redeem", e?.message ?? "Please check the code and try again.");
    } finally {
      setRedeeming(false);
    }
  };

  const load = useCallback(() => {
    setLoading(true);
    Promise.all([
      giftCardService.getShop().catch(() => ({ cards: [] as GiftCard[], shopUrl: null })),
      giftCardService.getPurchased().catch(() => [] as PurchasedGiftCard[]),
    ])
      .then(([shop, nextPurchased]) => {
        setActive(shop.cards);
        setShopUrl(shop.shopUrl);
        setPurchased(nextPurchased);
      })
      .finally(() => setLoading(false));
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  return (
    <View style={styles.container}>
      <PageHeader title="Gift Cards" back="/(buyer)" />

      {loading ? (
        <View style={styles.centerFill}>
          <ActivityIndicator color="#076B51" />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          {shopUrl ? (
            <View style={styles.giveCard}>
              <Text style={styles.giveTitle}>Give a taste of home</Text>
              <Text style={styles.giveText}>Send an Eki gift card by email. They choose the kitchen and the food.</Text>
              <TouchableOpacity onPress={() => void WebBrowser.openBrowserAsync(shopUrl).then(load)} activeOpacity={0.86} accessibilityRole="button" style={styles.giveButton}>
                <Text style={styles.giveButtonText}>Buy a gift card</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          <Text style={styles.sectionTitle}>Got a gift card?</Text>
          {shopUrl ? <Text style={styles.giveHint}>Type the code when you pay for a meal or a booking, or add the money to your wallet here.</Text> : null}
          <View style={styles.redeemRow}>
            <TextInput
              value={redeemCode}
              onChangeText={setRedeemCode}
              placeholder="XXXX-XXXX-XXXX-XXXX"
              autoCapitalize="characters"
              autoCorrect={false}
              style={styles.redeemInput}
              accessibilityLabel="Gift card code"
            />
            <TouchableOpacity onPress={() => void redeem()} disabled={redeeming || !redeemCode.trim()} activeOpacity={0.86} style={[styles.redeemButton, (redeeming || !redeemCode.trim()) && { opacity: 0.5 }]}>
              <Text style={styles.redeemButtonText}>{redeeming ? "Adding..." : "Add to wallet"}</Text>
            </TouchableOpacity>
          </View>

          {shopUrl || !selling ? null : <Text style={[styles.sectionTitle, { marginTop: 28 }]}>Available Gift Cards</Text>}
          {shopUrl || !selling ? null : active.length === 0 ? (
            <Text style={styles.emptyText}>No gift cards available right now.</Text>
          ) : (
            <View style={styles.grid}>
              {active.map((card) => (
                <TouchableOpacity
                  key={card.id}
                  onPress={() => router.push({ pathname: "/(buyer)/gift-card-detail", params: { id: card.id } } as any)}
                  activeOpacity={0.86}
                  style={styles.gridCard}
                >
                  <RemoteImage uri={card.imageUrl} style={styles.gridImage} borderRadius={16} fallbackIcon="gift-outline" />
                  <Text style={styles.gridTitle} numberOfLines={1}>{card.title}</Text>
                  <Text style={styles.gridPrice}>{card.currency} {card.priceFormatted}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          <Text style={[styles.sectionTitle, { marginTop: 28 }]}>My Gift Cards</Text>
          {purchased.length === 0 ? (
            <Text style={styles.emptyText}>You haven't bought any gift cards yet.</Text>
          ) : (
            purchased.map((item) => (
              <View key={item.id} style={styles.purchasedRow}>
                <View style={styles.purchasedIconWrap}>
                  <Ionicons name="gift" size={22} color="#076B51" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.purchasedTitle}>{item.title}</Text>
                  <Text style={styles.purchasedMeta}>
                    {cardState(item)}{item.code ? ` · ${item.code}` : ""}
                  </Text>
                </View>
              </View>
            ))
          )}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  giveCard: { backgroundColor: "#076B51", borderRadius: 20, padding: 20, marginBottom: 26 },
  giveTitle: { color: "#FFFFFF", fontFamily: "Manrope-Bold", fontSize: 22 },
  giveText: { color: "#FFFFFF", fontFamily: "Manrope-Bold", fontSize: 16, lineHeight: 22, marginTop: 6 },
  giveButton: { minHeight: 52, borderRadius: 14, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center", marginTop: 16 },
  giveButtonText: { color: "#076B51", fontFamily: "Manrope-Bold", fontSize: 16 },
  giveHint: { color: "#5F6B66", fontFamily: "Outfit-Regular", fontSize: 14, lineHeight: 20, marginTop: 4 },
  redeemRow: { flexDirection: "row", gap: 10, alignItems: "center", marginTop: 8 },
  redeemInput: { flex: 1, minWidth: 0, height: 48, borderRadius: 14, backgroundColor: "#FFFFFF", paddingHorizontal: 14, fontFamily: "Manrope-Bold", color: "#1F2A26", borderWidth: 1, borderColor: "#E2E9E5" },
  redeemButton: { height: 52, paddingHorizontal: 20, borderRadius: 14, backgroundColor: "#076B51", alignItems: "center", justifyContent: "center" },
  redeemButtonText: { color: "#FFFFFF", fontFamily: "Manrope-Bold", fontSize: 16 },
  container: { flex: 1, backgroundColor: "#F7F8F7" },
  centerFill: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingBottom: 60,
  },
  sectionTitle: {
    color: "#1F2A26",
    fontSize: 18,
    fontFamily: "Manrope-Bold",
    marginBottom: 14,
  },
  emptyText: {
    color: "#5F6B66",
    fontSize: 14,
    lineHeight: 20,
    fontFamily: "Outfit-Regular",
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 14,
  },
  gridCard: {
    width: "47%",
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 14,
    alignItems: "center",
  },
  gridImage: {
    width: 72,
    height: 72,
    marginBottom: 10,
  },
  gridTitle: {
    color: "#1F2A26",
    fontSize: 14,
    fontFamily: "Manrope-Bold",
    textAlign: "center",
  },
  gridPrice: {
    color: "#076B51",
    fontSize: 13,
    fontFamily: "Outfit-Medium",
    marginTop: 4,
  },
  purchasedRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: 12,
  },
  purchasedIconWrap: {
    width: 50,
    height: 50,
    borderRadius: 16,
    backgroundColor: "#E7F4EE",
    alignItems: "center",
    justifyContent: "center",
  },
  purchasedTitle: {
    color: "#1F2A26",
    fontSize: 15,
    fontFamily: "Manrope-Bold",
  },
  purchasedMeta: {
    color: "#5F6B66",
    fontSize: 13,
    fontFamily: "Outfit-Regular",
    marginTop: 2,
  },
});
