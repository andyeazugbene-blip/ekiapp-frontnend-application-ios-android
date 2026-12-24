import React, { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { giftCardService, type GiftCard } from "../../services/giftCardService";
import { RemoteImage } from "../../components/ui/RemoteImage";
import { EmptyState } from "../../components/shared/PremiumBlocks";
import { PageHeader } from "../../components/shared/PageHeader";

export default function GiftCardDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [card, setCard] = useState<GiftCard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!id) {
      setLoading(false);
      setError("Gift card not found.");
      return;
    }

    let cancelled = false;
    setLoading(true);
    giftCardService
      .getActive()
      .then((cards) => {
        if (cancelled) return;
        const match = cards.find((item) => item.id === id) ?? null;
        setCard(match);
        if (!match) setError("This gift card is no longer available.");
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Could not load gift card.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [id]);

  return (
    <View style={styles.container}>
      <PageHeader title="Gift Card" back="/(buyer)" />

      {loading ? (
        <View style={styles.centerFill}>
          <ActivityIndicator color="#076B51" />
        </View>
      ) : !card ? (
        <EmptyState icon="gift-outline" title="We can't show this gift card" body={error || "It may have been removed."} actionLabel="See gift cards" onAction={() => router.replace("/(buyer)/gift-cards" as any)} />
      ) : (
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          <View style={styles.imageWrap}>
            <RemoteImage uri={card.imageUrl} size="full" style={styles.image} borderRadius={22} fallbackIcon="gift-outline" />
          </View>

          <Text style={styles.title}>{card.title}</Text>
          <Text style={styles.price}>{card.currency} {card.priceFormatted}</Text>

          {card.description ? <Text style={styles.description}>{card.description}</Text> : null}

          {error ? <Text style={styles.inlineError}>{error}</Text> : null}

          <View style={styles.rewardBanner}>
            <Ionicons name="gift-outline" size={22} color="#076B51" />
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={styles.rewardBannerTitle}>Reward Gift Card</Text>
              <Text style={styles.rewardBannerText}>
                Earn this gift card by completing orders, referring friends, or meeting campaign requirements.
              </Text>
            </View>
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F7F8F7" },
  centerFill: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingHorizontal: 24,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingBottom: 60,
  },
  imageWrap: {
    width: "100%",
    height: 200,
    marginTop: 6,
    marginBottom: 20,
  },
  image: {
    width: "100%",
    height: "100%",
  },
  title: {
    color: "#1F2A26",
    fontSize: 22,
    fontFamily: "Manrope-Bold",
  },
  price: {
    color: "#076B51",
    fontSize: 26,
    fontFamily: "Manrope-Bold",
    marginTop: 6,
  },
  description: {
    color: "#5F6B66",
    fontSize: 15,
    lineHeight: 22,
    fontFamily: "Outfit-Regular",
    marginTop: 14,
  },
  inlineError: {
    color: "#B42318",
    fontSize: 13,
    lineHeight: 18,
    fontFamily: "Outfit-Regular",
    marginTop: 14,
  },
  rewardBanner: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#E7F4EE",
    borderRadius: 16,
    padding: 16,
    marginTop: 20,
    borderWidth: 1,
    borderColor: "#E2E9E5",
  },
  rewardBannerTitle: {
    fontSize: 15,
    fontFamily: "Manrope-Bold",
    color: "#076B51",
  },
  rewardBannerText: {
    fontSize: 13,
    fontFamily: "Outfit-Regular",
    color: "#5F6B66",
    marginTop: 4,
    lineHeight: 18,
  },
});
