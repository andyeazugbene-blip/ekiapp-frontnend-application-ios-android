import React, { useCallback, useEffect, useState } from "react";
import { Share, StyleSheet, Text, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { useLocalSearchParams, useRouter } from "expo-router";

import { Card } from "../../components/home-cook/KitchenInputs";
import { LinkButton, Notice, SetupScreen } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { money } from "../../services/kitchenService";
import { supplierService, type BusinessReceipt } from "../../services/supplierService";
import { classifyFailure } from "../../utils/disputeHelpers";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

/** The business receipt for an order from a supplier. It stays in the app; the cook decides who gets a copy. */
export default function KitchenReceiptScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [data, setData] = useState<BusinessReceipt | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [copied, setCopied] = useState(false);
  const load = useCallback(() => { setFailure(null); supplierService.receipt(id).then(setData).catch(setFailure); }, [id]);
  useEffect(load, [load]);

  const back = () => (router.canGoBack() ? router.back() : router.replace("/(kitchen)/kitchen-suppliers" as never));
  if (failure) return <SetupScreen title="Business receipt" onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={load} /></SetupScreen>;
  if (!data) return <SetupScreen title="Business receipt" onBack={back}><LoadingState label="Loading..." /></SetupScreen>;

  const cash = (minor: number) => money(minor, data.currency);
  const sums: [string, string][] = [["Items", cash(data.subtotalMinor)], ["Delivery", cash(data.deliveryMinor)], ...(data.discountMinor > 0 ? [["Discount", `-${cash(data.discountMinor)}`] as [string, string]] : []), ...(data.ekiDiscountMinor > 0 ? [["Eki offer", `-${cash(data.ekiDiscountMinor)}`] as [string, string]] : []), ["Total paid", cash(data.totalMinor)], ...(data.refundedMinor > 0 ? [["Refunded", `-${cash(data.refundedMinor)}`] as [string, string]] : [])];
  const share = () => {
    const message = [`Receipt ${data.number}`, day(data.on), `From: ${data.seller.name}${data.seller.place ? `, ${data.seller.place}` : ""}`, `To: ${data.buyer}`, "", ...data.lines.map((line) => `${line.quantity} × ${line.title} at ${cash(line.unitMinor)}: ${cash(line.totalMinor)}`), "", ...sums.map(([label, value]) => `${label}: ${value}`)].join("\n");
    Share.share({ message }).catch(() => Clipboard.setStringAsync(message).then(() => setCopied(true), () => undefined));
  };

  return (
    <SetupScreen title="Business receipt" subtitle={data.number} onBack={back} action="Share a copy" onAction={share}>
      {copied ? <Notice tone="good" title="Receipt copied" /> : null}
      <Card>
        <Pair label="Date" value={day(data.on)} />
        <Pair label="Seller" value={[data.seller.name, data.seller.place].filter(Boolean).join(", ")} />
        <Pair label="Buyer" value={data.buyer} />
      </Card>
      <Card>
        {data.lines.map((line, index) => <Pair key={index} label={`${line.quantity} × ${line.title}`} note={`${cash(line.unitMinor)} each${line.atTrade ? ", trade price" : ""}`} value={cash(line.totalMinor)} />)}
      </Card>
      <Card>{sums.map(([label, value]) => <Pair key={label} label={label} value={value} strong={label === "Total paid"} />)}</Card>
      <LinkButton title="Follow this order" onPress={() => router.push(`/(buyer)/track-order?id=${encodeURIComponent(id)}` as never)} />
    </SetupScreen>
  );
}

function Pair({ label, value, note, strong }: { label: string; value: string; note?: string; strong?: boolean }) {
  return (
    <View style={styles.pair}>
      <View style={styles.flex}><Text style={[styles.label, strong && styles.strong]}>{label}</Text>{note ? <Text style={styles.note}>{note}</Text> : null}</View>
      <Text style={[styles.value, strong && styles.strong]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pair: { flexDirection: "row", justifyContent: "space-between", gap: 16 },
  flex: { flex: 1 },
  label: { color: "#4B5157", fontFamily: "Outfit-Medium", fontSize: 14 },
  note: { color: "#687076", fontFamily: "Outfit-Regular", fontSize: 13 },
  value: { flexShrink: 1, color: "#282828", fontFamily: "Manrope-SemiBold", fontSize: 14, textAlign: "right" },
  strong: { color: "#076B51", fontFamily: "Manrope-Bold", fontSize: 16 },
});
