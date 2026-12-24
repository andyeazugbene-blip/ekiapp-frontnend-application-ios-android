import React, { useCallback, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useFocusEffect } from "expo-router";

import { publicStoreService, type ShareResults } from "../../services/publicStoreService";

const PERIODS = [7, 30, 90] as const;

const count = (value: number, one: string): string => `${value} ${value === 1 ? one : `${one}s`}`;

function sales(cents: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-GB", { style: "currency", currency: currency.toUpperCase() }).format(cents / 100);
  } catch {
    return `${currency.toUpperCase()} ${(cents / 100).toFixed(2)}`;
  }
}

/** Which shares bring orders. Hidden while Eki has it switched off. */
export function ShareResultsCard() {
  const [days, setDays] = useState<(typeof PERIODS)[number]>(30);
  const [results, setResults] = useState<ShareResults | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    let current = true;
    setFailed(false);
    publicStoreService.getShareResults(days)
      .then((next) => { if (current) setResults(next); })
      .catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [days]);
  useFocusEffect(load);

  if (results && !results.on) return null;
  const most = Math.max(1, ...(results?.places ?? []).map((row) => row.visits));

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Which shares bring orders</Text>
      <View style={styles.periods}>
        {PERIODS.map((value) => (
          <TouchableOpacity key={value} onPress={() => setDays(value)} accessibilityRole="button" accessibilityState={{ selected: value === days }} style={[styles.period, value === days && styles.periodOn]}>
            <Text style={[styles.periodText, value === days && styles.periodTextOn]}>{value} days</Text>
          </TouchableOpacity>
        ))}
      </View>
      {failed ? (
        <TouchableOpacity onPress={load} accessibilityRole="button" style={styles.retry}>
          <Text style={styles.note}>We couldn't load this. <Text style={styles.link}>Try again</Text></Text>
        </TouchableOpacity>
      ) : !results ? (
        <ActivityIndicator color="#076B51" style={styles.wait} />
      ) : results.places.length === 0 ? (
        <Text style={styles.note}>Nothing yet. Share your link with a button above, and visits and orders from it show here.</Text>
      ) : (
        results.places.map((row) => (
          <View key={row.place} style={styles.row} accessible accessibilityLabel={`${row.label}: ${count(row.visits, "visit")}, ${count(row.orders, "order")}, ${sales(row.salesInCents, results.currency)}`}>
            <View style={styles.rowTop}>
              <Text style={styles.place}>{row.label}</Text>
              <Text style={styles.money}>{sales(row.salesInCents, results.currency)}</Text>
            </View>
            <View style={styles.track}><View style={[styles.bar, { width: `${Math.round((row.visits / most) * 100)}%` }]} /></View>
            <Text style={styles.note}>{count(row.visits, "visit")} · {count(row.orders, "order")}</Text>
          </View>
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: "#FFFFFF", borderRadius: 18, borderWidth: 1, borderColor: "#E2E9E5", padding: 16, marginBottom: 12 },
  title: { fontFamily: "Manrope-Bold", fontSize: 17, color: "#1F2A26" },
  periods: { flexDirection: "row", gap: 8, marginTop: 12, marginBottom: 6 },
  period: { minHeight: 44, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1, borderColor: "#E2E9E5", justifyContent: "center" },
  periodOn: { backgroundColor: "#E7F4EE", borderColor: "#076B51" },
  periodText: { fontFamily: "Outfit-Regular", fontSize: 14, color: "#5F6B66" },
  periodTextOn: { fontFamily: "Manrope-Bold", color: "#076B51" },
  row: { paddingVertical: 12, borderTopWidth: 1, borderTopColor: "#E2E9E5" },
  rowTop: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  place: { flex: 1, fontFamily: "Manrope-Bold", fontSize: 15, color: "#1F2A26" },
  money: { fontFamily: "Manrope-Bold", fontSize: 15, color: "#1F2A26" },
  track: { height: 6, borderRadius: 3, backgroundColor: "#EEF1F0", marginVertical: 8, overflow: "hidden" },
  bar: { height: 6, borderRadius: 3, backgroundColor: "#076B51" },
  note: { fontFamily: "Outfit-Regular", fontSize: 14, lineHeight: 20, color: "#5F6B66" },
  link: { fontFamily: "Manrope-Bold", color: "#076B51" },
  retry: { minHeight: 44, justifyContent: "center" },
  wait: { marginVertical: 20 },
});
