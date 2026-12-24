import React, { useCallback, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { payoutService, type PayoutRequest } from "../../services/payoutService";
import { useCurrencyStore } from "../../stores/currencyStore";
import { CurrencySelector } from "../../components/ui/CurrencySelector";
import { formatDisplayMoney } from "../../utils/currency";
import { EmptyState } from "../../components/shared/PremiumBlocks";
import { HeaderPill, PageHeader } from "../../components/shared/PageHeader";

function formatPayoutDate(value: string): string {
  try {
    return new Date(value).toLocaleDateString("en-GB", { month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" });
  } catch {
    return value;
  }
}

const STATUS_COLORS: Record<string, string> = {
  pending: "#F4A100",
  approved: "#0076D6",
  processing: "#6B5BFF",
  paid: "#076B51",
  rejected: "#B42318",
};

export default function PayoutHistoryScreen() {
  const router = useRouter();
  const [payouts, setPayouts] = useState<PayoutRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const selectedCurrency = useCurrencyStore((state) => state.selectedCurrency);
  const setSelectedCurrency = useCurrencyStore((state) => state.setSelectedCurrency);
  const ensureCurrency = useCurrencyStore((state) => state.ensureCurrency);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      setLoading(true);
      setError("");
      payoutService.getPayoutHistory()
        .then((data) => {
          if (cancelled) return;
          setPayouts(data);
          void ensureCurrency(data[0]?.currency);
        })
        .catch((err) => {
          if (!cancelled) setError(err instanceof Error ? err.message : "Could not load payout history.");
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
      return () => { cancelled = true; };
    }, []),
  );

  return (
    <SafeAreaView style={styles.container} edges={[]}>
      <PageHeader title="Payout history" subtitle="All your past and pending payout requests" back="/(vendor)/earnings" right={<HeaderPill text={selectedCurrency} label="Change currency" onPress={() => setCurrencyOpen(true)} />} />

      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {loading ? (
          <View style={styles.placeholder}>
            <ActivityIndicator color="#076B51" size="large" />
          </View>
        ) : error ? (
          <Text style={styles.errorText}>{error}</Text>
        ) : payouts.length === 0 ? (
          <EmptyState icon="receipt-outline" title="No payouts yet" body="Your payout requests show here after your first withdrawal." actionLabel="Go to earnings" onAction={() => router.push("/(vendor)/earnings" as any)} />
        ) : (
          payouts.map((payout) => {
            const statusColor = STATUS_COLORS[payout.status] ?? "#5F6B66";
            return (
              <View key={payout.id} style={styles.payoutCard}>
                <View style={styles.payoutHeader}>
                  <Text style={styles.payoutAmount}>
                    {formatDisplayMoney(payout.amount, payout.currency, selectedCurrency)}
                  </Text>
                  <View style={[styles.statusBadge, { backgroundColor: `${statusColor}18` }]}>
                    <Text style={[styles.statusText, { color: statusColor }]}>
                      {payout.status === "pending" ? "Payout pending" : payout.status.charAt(0).toUpperCase() + payout.status.slice(1)}
                    </Text>
                  </View>
                </View>
                <Text style={styles.payoutDate}>{formatPayoutDate(payout.createdAt)}</Text>
                {payout.method ? (
                  <Text style={styles.payoutMethod}>Via {payout.method}</Text>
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
  container: { flex: 1, backgroundColor: "#F7F8F7" },
  scrollContent: { paddingHorizontal: 16, paddingTop: 20, paddingBottom: 60 },
  placeholder: { paddingVertical: 80, alignItems: "center" },
  errorText: { fontSize: 13, fontFamily: "Outfit-Regular", color: "#B42318", textAlign: "center", marginBottom: 16 },
  payoutCard: { backgroundColor: "#FFFFFF", borderRadius: 20, padding: 16, marginBottom: 12, borderWidth: 1, borderColor: "#E2E9E5" },
  payoutHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  payoutAmount: { fontSize: 20, fontFamily: "Manrope-Bold", color: "#1F2A26" },
  statusBadge: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 },
  statusText: { fontSize: 12, fontFamily: "Manrope-Bold" },
  payoutDate: { fontSize: 13, fontFamily: "Outfit-Regular", color: "#5F6B66", marginTop: 8 },
  payoutMethod: { fontSize: 12, fontFamily: "Outfit-Regular", color: "#5F6B66", marginTop: 4 },
});
