import React, { useCallback, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { RemoteImage } from "../../components/ui/RemoteImage";
import { followService, type FollowedStore } from "../../services/followService";
import { countryDisplayName } from "../../utils/countries";
import { TAB_BAR_RESERVED_SPACE } from "../../components/layout/tabBarConstants";
import { useFeatureStore } from "../../stores/featureStore";
import { goBackOrReplace } from "../../utils/navigation";

export default function FollowingScreen() {
  const router = useRouter();
  // In the bottom bar once Home Cook is open, so there is nothing to go back to.
  const tab = useFeatureStore((state) => state.homeCook);
  const suggestions = useFeatureStore((state) => state.sellerSuggestions);
  const [stores, setStores] = useState<FollowedStore[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    setError("");
    followService
      .list()
      .then(setStores)
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load the stores you follow."))
      .finally(() => setLoading(false));
  }, []);
  useFocusEffect(load);

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <View style={styles.header}>
        {tab ? null : (
          <TouchableOpacity onPress={() => goBackOrReplace(router, "/(buyer)/profile" as any)} activeOpacity={0.86} accessibilityLabel="Go back" accessibilityRole="button" style={styles.backButton}>
            <Ionicons name="arrow-back" size={20} color="#FFFFFF" />
          </TouchableOpacity>
        )}
        <Text style={styles.headerTitle}>Following</Text>
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={[styles.scrollContent, tab && { paddingBottom: TAB_BAR_RESERVED_SPACE + 40 }]} showsVerticalScrollIndicator={false}>
        {loading ? (
          <View style={styles.stateBlock}>
            <ActivityIndicator color="#076B51" />
          </View>
        ) : error ? (
          <View style={styles.stateBlock}>
            <Text style={styles.errorText}>{error}</Text>
            <TouchableOpacity onPress={load} activeOpacity={0.85} accessibilityRole="button" style={styles.actionButton}>
              <Text style={styles.actionButtonText}>Try again</Text>
            </TouchableOpacity>
          </View>
        ) : stores.length === 0 ? (
          <View style={styles.stateBlock}>
            <Ionicons name="storefront-outline" size={48} color="#858585" />
            <Text style={styles.emptyTitle}>You don't follow any stores yet</Text>
            <Text style={styles.emptyBody}>Tap Follow on a store to find it here.</Text>
            {tab && !suggestions ? null : <TouchableOpacity onPress={() => router.push("/(buyer)/explore" as any)} activeOpacity={0.85} accessibilityRole="button" style={styles.actionButton}>
              <Text style={styles.actionButtonText}>Browse stores</Text>
            </TouchableOpacity>}
          </View>
        ) : (
          <View style={styles.card}>
            {stores.map((store, index) => (
              <TouchableOpacity
                key={store.vendorId}
                onPress={() => router.push({ pathname: "/(buyer)/vendor-detail", params: { id: store.vendorId } } as any)}
                activeOpacity={0.85}
                accessibilityRole="button"
                style={[styles.row, index < stores.length - 1 && styles.rowBorder]}
              >
                <RemoteImage uri={store.avatar ?? store.coverImage ?? undefined} style={styles.image} borderRadius={14} fallbackIcon="storefront-outline" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.storeName} numberOfLines={1}>{store.storeName}</Text>
                  <Text style={styles.storePlace} numberOfLines={1}>
                    {[store.city, store.country ? countryDisplayName(store.country) : null].filter(Boolean).join(", ")}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color="#858585" />
              </TouchableOpacity>
            ))}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F4F4F4" },
  header: { backgroundColor: "#076B51", flexDirection: "row", alignItems: "center", paddingHorizontal: 20, paddingTop: 16, paddingBottom: 30, borderBottomLeftRadius: 35, borderBottomRightRadius: 35, gap: 12 },
  backButton: { width: 44, height: 44, borderRadius: 22, backgroundColor: "rgba(255,255,255,0.14)", alignItems: "center", justifyContent: "center" },
  headerTitle: { flex: 1, fontSize: 30, lineHeight: 36, fontFamily: "Manrope-Bold", color: "#FFFFFF" },
  scrollContent: { paddingHorizontal: 16, paddingTop: 20, paddingBottom: 40 },
  stateBlock: { paddingVertical: 60, alignItems: "center" },
  errorText: { fontSize: 14, fontFamily: "Outfit-Regular", color: "#B42318", textAlign: "center" },
  emptyTitle: { fontSize: 16, fontFamily: "Manrope-Bold", color: "#282828", marginTop: 16, textAlign: "center" },
  emptyBody: { fontSize: 14, fontFamily: "Outfit-Regular", color: "#6B7280", marginTop: 6, textAlign: "center" },
  actionButton: { marginTop: 20, height: 44, borderRadius: 12, backgroundColor: "#076B51", paddingHorizontal: 24, alignItems: "center", justifyContent: "center" },
  actionButtonText: { fontSize: 14, fontFamily: "Manrope-SemiBold", color: "#FFFFFF" },
  card: { backgroundColor: "#FFFFFF", borderRadius: 24, paddingHorizontal: 16 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 14 },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: "#F4F4F4" },
  image: { width: 52, height: 52, backgroundColor: "#F0E6D4" },
  storeName: { fontSize: 16, fontFamily: "Manrope-Bold", color: "#282828" },
  storePlace: { fontSize: 13, fontFamily: "Outfit-Regular", color: "#6B7280", marginTop: 2 },
});
