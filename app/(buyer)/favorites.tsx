import React, { useCallback } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useFavoritesStore } from "../../stores/favoritesStore";
import { useAuthStore } from "../../stores/authStore";
import { useCurrencyStore } from "../../stores/currencyStore";
import { formatDisplayMoney } from "../../utils/currency";
import { RemoteImage } from "../../components/ui/RemoteImage";
import { EmptyState } from "../../components/shared/PremiumBlocks";
import { PageHeader } from "../../components/shared/PageHeader";

export default function FavoritesScreen() {
  const router = useRouter();
  const products = useFavoritesStore((s) => s.products);
  const load = useFavoritesStore((s) => s.load);
  const removeFavorite = useFavoritesStore((s) => s.removeFavorite);
  const selectedCurrency = useCurrencyStore((s) => s.selectedCurrency);
  const userId = useAuthStore((s) => s.user?.id);

  useFocusEffect(
    useCallback(() => {
      load(userId);
    }, [load, userId])
  );

  const handleOpen = (productId: string) => {
    router.push({ pathname: "/(buyer)/product-detail", params: { id: productId } } as any);
  };

  return (
    <SafeAreaView style={styles.container} edges={[]}>
      <PageHeader title="Favorites" subtitle="Products you've saved" back="/(buyer)/profile" />

      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {products.length === 0 ? (
          <EmptyState icon="heart-outline" title="No favorites yet" body="Tap the heart on any product to save it here." actionLabel="Browse foodstuff" onAction={() => router.push({ pathname: "/(buyer)/explore", params: { view: "products" } } as any)} />
        ) : (
          products.map((product) => (
            <TouchableOpacity key={product.id} onPress={() => handleOpen(product.id)} activeOpacity={0.85} style={styles.productCard}>
              <View style={styles.productImage}>
                <RemoteImage uri={product.images?.[0]} style={styles.productImageInner} />
              </View>
              <View style={styles.productInfo}>
                <Text style={styles.productName} numberOfLines={1}>{product.name}</Text>
                <Text style={styles.productMeta} numberOfLines={1}>{product.vendorName}</Text>
                <Text style={styles.productPrice}>{formatDisplayMoney(product.price, product.currency, selectedCurrency)}</Text>
              </View>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Remove from favorites" onPress={() => removeFavorite(product.id, userId)} activeOpacity={0.85} style={styles.removeButton}>
                <Ionicons name="heart" size={18} color="#B42318" />
              </TouchableOpacity>
            </TouchableOpacity>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F7F8F7" },
  scrollContent: { paddingHorizontal: 16, paddingTop: 20, paddingBottom: 40 },
  productCard: { flexDirection: "row", alignItems: "center", backgroundColor: "#FFFFFF", borderRadius: 18, padding: 14, marginBottom: 12, shadowColor: "#000", shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.04, shadowRadius: 6, elevation: 2 },
  productImage: { width: 64, height: 64, borderRadius: 14, backgroundColor: "#F1F4F2", marginRight: 14, overflow: "hidden" },
  productImageInner: { flex: 1, width: "100%", height: "100%", borderRadius: 14, backgroundColor: "#E2E9E5" },
  productInfo: { flex: 1 },
  productName: { fontSize: 15, fontFamily: "Manrope-Bold", color: "#1F2A26" },
  productMeta: { fontSize: 12, fontFamily: "Outfit-Regular", color: "#5F6B66", marginTop: 2 },
  productPrice: { fontSize: 14, fontFamily: "Manrope-Bold", color: "#076B51", marginTop: 4 },
  removeButton: { width: 36, height: 36, borderRadius: 18, backgroundColor: "rgba(251,99,99,0.1)", alignItems: "center", justifyContent: "center", marginLeft: 8 },
});
