import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "expo-router";
import { CurrencySelector } from "../../components/ui/CurrencySelector";
import { EmptyState } from "../../components/shared/PremiumBlocks";
import { adminService, type AdminInsights } from "../../services/adminService";
import { useCurrencyStore } from "../../stores/currencyStore";
import { formatDisplayMoney } from "../../utils/currency";

const percentOf = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

export default function AdminAnalyticsScreen() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [insights, setInsights] = useState<AdminInsights | null>(null);
  const [currencyModalVisible, setCurrencyModalVisible] = useState(false);
  const selectedCurrency = useCurrencyStore((s) => s.selectedCurrency);
  const hydrateCurrency = useCurrencyStore((s) => s.hydrate);
  const setSelectedCurrency = useCurrencyStore((s) => s.setSelectedCurrency);
  const ensureCurrency = useCurrencyStore((s) => s.ensureCurrency);

  useEffect(() => {
    void hydrateCurrency();
  }, [hydrateCurrency]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const next = await adminService.getInsights();
      setInsights(next);
      await ensureCurrency(next.currency);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load analytics.");
    } finally {
      setLoading(false);
    }
  }, [ensureCurrency]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.headerRow}>
          <Text style={styles.headerTitle}>Marketplace analytics</Text>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Change currency" onPress={() => setCurrencyModalVisible(true)} activeOpacity={0.85} style={styles.currencyButton}>
            <Text style={styles.currencyButtonText}>{selectedCurrency}</Text>
          </TouchableOpacity>
        </View>

        {loading && !insights ? (
          <View style={styles.stateCard}>
            <ActivityIndicator color="#076B51" />
          </View>
        ) : insights ? (
          <Insights insights={insights} currency={selectedCurrency} />
        ) : (
          <EmptyState icon="cloud-offline-outline" title="We can't show this right now" body={error} actionLabel="Try again" onAction={() => void load()} />
        )}
      </ScrollView>
      <CurrencySelector
        selectedCurrency={selectedCurrency}
        onChange={setSelectedCurrency}
        visible={currencyModalVisible}
        onClose={() => setCurrencyModalVisible(false)}
      />
    </SafeAreaView>
  );
}

function Insights({ insights, currency }: { insights: AdminInsights; currency: string }) {
  const money = (amount: number) => formatDisplayMoney(amount, insights.currency, currency);
  const sellingRate = percentOf(insights.activeVendors30d, insights.totalVendors);
  const allOrders = insights.countries.reduce((sum, country) => sum + country.orders, 0);

  return (
    <>
      <View style={styles.heroCard}>
        <Text style={styles.heroLabel}>Sellers with a sale in the last 30 days</Text>
        <Text style={styles.heroValue}>{sellingRate}%</Text>
        <View style={styles.heroRail}>
          <View style={[styles.heroRailFill, { width: `${sellingRate}%` }]} />
        </View>
        <Text style={styles.heroNote}>{`${insights.activeVendors30d.toLocaleString()} of ${insights.totalVendors.toLocaleString()} sellers`}</Text>
      </View>

      <Metric icon="cash-outline" label="Paid orders, all time" value={money(insights.paidValue)} />
      <Metric icon="receipt-outline" label="Average paid order" value={money(insights.averageOrder)} />
      <Metric icon="repeat-outline" label="Buyers who came back" value={`${Math.round(insights.buyersWhoReturn)}%`} />
      <Metric icon="person-add-outline" label="New in the last 30 days" value={`${insights.newBuyers30d.toLocaleString()} buyers, ${insights.newVendors30d.toLocaleString()} sellers`} />

      {insights.categories.length > 0 ? (
        <View style={styles.panelCard}>
          <Text style={styles.panelTitle}>Best selling categories, 90 days</Text>
          <View style={styles.countryList}>
            {insights.categories.slice(0, 5).map((category) => (
              <Bar key={category.name} label={category.name} value={money(category.revenue)} share={percentOf(category.revenue, insights.categories[0].revenue)} />
            ))}
          </View>
        </View>
      ) : null}

      {allOrders > 0 ? (
        <View style={styles.panelCard}>
          <Text style={styles.panelTitle}>Orders by country, 90 days</Text>
          <View style={styles.countryList}>
            {insights.countries.slice(0, 5).map((country) => (
              <Bar key={country.name} label={country.name} value={`${percentOf(country.orders, allOrders)}%`} share={percentOf(country.orders, allOrders)} />
            ))}
          </View>
        </View>
      ) : null}
    </>
  );
}

function Metric({ icon, label, value }: { icon: React.ComponentProps<typeof Ionicons>["name"]; label: string; value: string }) {
  return (
    <View style={styles.metricCard}>
      <View style={styles.metricIcon}>
        <Ionicons name={icon} size={22} color="#076B51" />
      </View>
      <View style={styles.metricCopy}>
        <Text style={styles.metricLabel}>{label}</Text>
        <Text style={styles.metricValue}>{value}</Text>
      </View>
    </View>
  );
}

function Bar({ label, value, share }: { label: string; value: string; share: number }) {
  return (
    <View>
      <View style={styles.countryRowHead}>
        <Text style={styles.countryLabel} numberOfLines={1}>{label}</Text>
        <Text style={styles.countryPercent}>{value}</Text>
      </View>
      <View style={styles.countryRail}>
        <View style={[styles.countryRailFill, { width: `${share}%` }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F7F8F7" },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 118,
  },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 18 },
  headerTitle: {
    fontSize: 30,
    lineHeight: 36,
    fontFamily: "Manrope-Bold",
    color: "#1F2A26",
    flex: 1,
  },
  currencyButton: { minWidth: 66, height: 36, borderRadius: 18, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center", paddingHorizontal: 12, borderWidth: 1, borderColor: "#E2E9E5" },
  currencyButtonText: { color: "#076B51", fontSize: 12, fontFamily: "Manrope-Bold" },
  stateCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 28,
    paddingVertical: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  heroCard: {
    borderRadius: 30,
    backgroundColor: "#171717",
    paddingHorizontal: 18,
    paddingTop: 20,
    paddingBottom: 18,
    overflow: "hidden",
  },
  heroLabel: {
    color: "#FFFFFF",
    fontSize: 18,
    lineHeight: 22,
    fontFamily: "Outfit-Medium",
  },
  heroValue: {
    color: "#FFFFFF",
    fontSize: 48,
    lineHeight: 54,
    fontFamily: "Manrope-Bold",
    marginTop: 10,
  },
  heroRail: {
    height: 18,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.12)",
    marginTop: 18,
    overflow: "hidden",
    justifyContent: "center",
  },
  heroRailFill: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    borderRadius: 999,
    backgroundColor: "#FFFFFF",
  },
  heroNote: { color: "rgba(255,255,255,0.72)", fontSize: 14, lineHeight: 20, fontFamily: "Outfit-Regular", marginTop: 10 },
  metricCard: {
    marginTop: 16,
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 18,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  metricIcon: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: "#ECF7F0",
    alignItems: "center",
    justifyContent: "center",
  },
  metricCopy: { flex: 1 },
  metricLabel: {
    color: "#7A8085",
    fontSize: 15,
    lineHeight: 20,
    fontFamily: "Outfit-Regular",
  },
  metricValue: {
    color: "#1F2A26",
    fontSize: 22,
    lineHeight: 28,
    fontFamily: "Manrope-Bold",
    marginTop: 4,
  },
  panelCard: {
    marginTop: 18,
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 20,
  },
  panelTitle: {
    color: "#1F2A26",
    fontSize: 20,
    lineHeight: 24,
    fontFamily: "Manrope-Bold",
    marginBottom: 18,
  },
  countryList: { gap: 18 },
  countryRowHead: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  countryLabel: {
    flex: 1,
    marginRight: 12,
    color: "#1F2A26",
    fontSize: 16,
    fontFamily: "Outfit-Regular",
  },
  countryPercent: {
    color: "#076B51",
    fontSize: 16,
    fontFamily: "Manrope-Bold",
  },
  countryRail: {
    height: 18,
    borderRadius: 999,
    backgroundColor: "#E3EFEB",
    overflow: "hidden",
    justifyContent: "center",
  },
  countryRailFill: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    borderRadius: 999,
    backgroundColor: "#076B51",
  },
});
