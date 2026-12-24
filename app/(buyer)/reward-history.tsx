import React, { useCallback, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { walletService, type Wallet, type WalletTransaction } from "../../services/walletService";
import { useCurrencyStore } from "../../stores/currencyStore";
import { CurrencySelector } from "../../components/ui/CurrencySelector";
import { formatDisplayMoney } from "../../utils/currency";
import { EmptyState } from "../../components/shared/PremiumBlocks";
import { HeaderPill, PageHeader } from "../../components/shared/PageHeader";

export default function RewardHistoryScreen() {
  const router = useRouter();
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const selectedCurrency = useCurrencyStore((state) => state.selectedCurrency);
  const ensureCurrency = useCurrencyStore((state) => state.ensureCurrency);
  const setSelectedCurrency = useCurrencyStore((state) => state.setSelectedCurrency);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      setLoading(true);
      Promise.all([
        walletService.getWallet(),
        walletService.getTransactions(),
      ]).then(([w, txs]) => {
        if (cancelled) return;
        setWallet(w);
        setTransactions(txs);
      }).catch(() => {
        if (cancelled) return;
        setWallet(null);
        setTransactions([]);
      }).finally(() => {
        if (!cancelled) setLoading(false);
      });
      return () => { cancelled = true; };
    }, [])
  );

  const formatDate = (iso: string) => {
    try {
      return new Date(iso).toLocaleDateString("en-GB", { month: "short", day: "numeric", year: "numeric" });
    } catch { return iso; }
  };

  React.useEffect(() => {
    ensureCurrency(wallet?.currency).catch(() => undefined);
  }, [ensureCurrency, wallet?.currency]);

  return (
    <SafeAreaView style={styles.container} edges={[]}>
      <PageHeader title="Reward History" subtitle="Your earnings and spending" back="/(buyer)/wallet" right={<HeaderPill text={selectedCurrency} label="Change currency" onPress={() => setCurrencyOpen(true)} />} />

      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Balance summary */}
        <View style={styles.balanceCard}>
          <Text style={styles.balanceLabel}>Total Balance</Text>
          <Text style={styles.balanceValue}>{formatDisplayMoney(wallet?.balance ?? 0, wallet?.currency, selectedCurrency)}</Text>
        </View>

        {loading ? (
          <View style={{ paddingVertical: 30, alignItems: "center" }}>
            <ActivityIndicator color="#076B51" />
          </View>
        ) : transactions.length === 0 ? (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Transaction History</Text>
            <EmptyState icon="receipt-outline" title="No transactions yet" body="Rewards you earn and spend show here." />
          </View>
        ) : (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Transaction History</Text>
            {transactions.map((tx, index) => {
              const isCredit = tx.type === "credit" || tx.amount > 0;
              return (
                <View key={tx.id} style={[styles.rewardItem, index < transactions.length - 1 && styles.rewardBorder]}>
                  <View style={[styles.rewardIcon, !isCredit && styles.rewardIconDebit]}>
                    <Ionicons name={isCredit ? "arrow-down" : "arrow-up"} size={16} color={isCredit ? "#076B51" : "#B42318"} />
                  </View>
                  <View style={styles.rewardInfo}>
                    <Text style={styles.rewardLabel}>{tx.description || tx.type}</Text>
                    <Text style={styles.rewardDate}>{formatDate(tx.createdAt)}</Text>
                  </View>
                  <Text style={[styles.rewardAmount, !isCredit && { color: "#B42318" }]}>
                    {isCredit ? "+" : "-"}{formatDisplayMoney(Math.abs(tx.amount), tx.currency ?? wallet?.currency, selectedCurrency)}
                  </Text>
                </View>
              );
            })}
          </View>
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
  scrollContent: { paddingHorizontal: 16, paddingTop: 20, paddingBottom: 40 },
  balanceCard: { backgroundColor: "#076B51", borderRadius: 20, padding: 20, alignItems: "center", marginBottom: 16 },
  balanceLabel: { fontSize: 13, fontFamily: "Outfit-Regular", color: "rgba(255,255,255,0.7)" },
  balanceValue: { fontSize: 32, fontFamily: "Manrope-Bold", color: "#FFFFFF", marginTop: 4 },
  card: { backgroundColor: "#FFFFFF", borderRadius: 20, padding: 20 },
  sectionTitle: { fontSize: 18, fontFamily: "Manrope-Bold", color: "#1F2A26", marginBottom: 16 },
  rewardItem: { flexDirection: "row", alignItems: "center", paddingVertical: 14 },
  rewardBorder: { borderBottomWidth: 1, borderBottomColor: "#E2E9E5" },
  rewardIcon: { width: 36, height: 36, borderRadius: 12, backgroundColor: "rgba(7,107,81,0.1)", alignItems: "center", justifyContent: "center", marginRight: 12 },
  rewardIconDebit: { backgroundColor: "rgba(251,99,99,0.1)" },
  rewardInfo: { flex: 1 },
  rewardLabel: { fontSize: 14, fontFamily: "Manrope-Bold", color: "#1F2A26" },
  rewardDate: { fontSize: 11, fontFamily: "Outfit-Regular", color: "#5F6B66", marginTop: 2 },
  rewardAmount: { fontSize: 16, fontFamily: "Manrope-Bold", color: "#076B51" },
});
