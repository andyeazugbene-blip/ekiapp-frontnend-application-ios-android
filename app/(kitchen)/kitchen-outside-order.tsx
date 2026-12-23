import React, { useCallback, useState } from "react";
import { Platform, Share, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import * as Clipboard from "expo-clipboard";

import { Card } from "../../components/home-cook/KitchenInputs";
import { AskFirst, KitchenButton, Pill, Row, type PillTone } from "../../components/home-cook/KitchenRows";
import { Chips, ErrorText, Heading, LinkButton, Notice, SetupScreen } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { money, shortDay } from "../../services/kitchenService";
import { kitchenToolsService, reasonOf, type OutsideOrder, type OutsideState } from "../../services/kitchenToolsService";
import { classifyFailure } from "../../utils/disputeHelpers";

export const OUTSIDE_LOOK: Record<OutsideState, { text: string; tone: PillTone }> = {
  PAID_OUTSIDE: { text: "Paid to you", tone: "good" },
  UNPAID: { text: "Not paid", tone: "wait" },
  LINK_WAITING: { text: "Waiting for payment", tone: "wait" },
  TAP_WAITING: { text: "Waiting for payment", tone: "wait" },
  LINK_EXPIRED: { text: "Payment link ended", tone: "bad" },
  PAID_ON_EKI: { text: "Paid on Eki", tone: "good" },
  DONE: { text: "Handed over", tone: "plain" },
  CANCELLED: { text: "Cancelled", tone: "plain" },
};

/** One order the cook took outside Eki. */
export default function KitchenOutsideOrderScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [order, setOrder] = useState<OutsideOrder | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<"CANCEL" | "PAID" | null>(null);
  const [paidHow, setPaidHow] = useState("Cash");
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    setFailure(null);
    try {
      setOrder(await kitchenToolsService.outsideOrder(id));
    } catch (err) {
      setFailure(err);
    }
  }, [id]);
  useFocusEffect(useCallback(() => void load(), [load]));

  const back = () => (router.canGoBack() ? router.back() : router.replace("/(kitchen)/kitchen-prep" as never));
  const title = order ? order.buyerName : "Order";
  if (failure) return <SetupScreen title={title} onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!order) return <SetupScreen title={title} onBack={back}><LoadingState label="Loading..." /></SetupScreen>;

  const act = async (input: Parameters<typeof kitchenToolsService.updateOutsideOrder>[1]) => {
    setBusy(true);
    setError(null);
    try {
      setOrder(await kitchenToolsService.updateOutsideOrder(order.id, input));
      setAsking(null);
    } catch (err) {
      setError(reasonOf(err, "That didn't work. Try again."));
    } finally {
      setBusy(false);
    }
  };
  const message = `Hi ${order.buyerName.split(" ")[0]}, here is the link to pay ${money(order.totalInCents, order.currency)} for your order on ${shortDay(order.date)}: ${order.payUrl}`;
  const copy = async () => {
    await Clipboard.setStringAsync(message);
    setCopied(true);
  };
  const share = () => {
    if (Platform.OS === "web") return void copy();
    Share.share({ message }).catch(() => void copy());
  };
  const live = order.state !== "DONE" && order.state !== "CANCELLED" && order.state !== "PAID_ON_EKI";

  return (
    <SetupScreen title={title} subtitle={`${order.reference} · ${shortDay(order.date)}, ${order.from} to ${order.to}`} onBack={back}>
      <Pill {...OUTSIDE_LOOK[order.state]} />
      {error ? <ErrorText>{error}</ErrorText> : null}

      {order.payUrl ? (
        <Card>
          <Heading>Send this link to your buyer</Heading>
          <Text style={styles.text} selectable>{order.payUrl}</Text>
          <KitchenButton title={Platform.OS === "web" ? "Copy message and link" : "Share link"} onPress={share} />
          {Platform.OS === "web" ? null : <KitchenButton line title="Copy message and link" onPress={() => void copy()} />}
          {copied ? <Text style={styles.text}>Copied. Paste it into WhatsApp or a text.</Text> : null}
        </Card>
      ) : null}
      {order.state === "PAID_ON_EKI" && order.orderId ? <Notice tone="good" title="The buyer has paid" action="Open the Eki order" onAction={() => router.push(`/(vendor)/order-detail?id=${encodeURIComponent(order.orderId!)}` as never)}>From here it works like every other Eki order.</Notice> : null}

      <Heading>What they ordered</Heading>
      {order.items.map((item, index) => <Row key={index} title={`${item.quantity} × ${item.title}`} lines={[item.note ? `Note: ${item.note}` : null]} right={money(item.totalInCents, order.currency)} />)}
      <Card>
        {order.deliveryFeeInCents > 0 ? <Line name="Delivery" value={money(order.deliveryFeeInCents, order.currency)} /> : null}
        <Line name="Total" value={money(order.totalInCents, order.currency)} />
        {order.paidHow ? <Line name="Paid by" value={order.paidHow} /> : null}
        <Line name={order.fulfilment === "COLLECTION" ? "They collect" : "You deliver"} value={order.deliveryAddress ?? ""} />
        {order.buyerContact ? <Line name="Contact" value={order.buyerContact} /> : null}
        {order.notes ? <Text style={styles.text}>{order.notes}</Text> : null}
      </Card>

      {live && !asking ? (
        <View style={styles.stack}>
          {order.state === "UNPAID" || order.state === "PAID_OUTSIDE" ? <KitchenButton title="Handed over" busy={busy} onPress={() => void act({ action: "DONE" })} /> : null}
          {order.state === "UNPAID" || order.state === "LINK_EXPIRED" ? <KitchenButton line={order.state === "UNPAID"} title={order.state === "UNPAID" ? "Create payment link" : "Make a new link"} busy={busy} onPress={() => void act({ action: "NEW_LINK" })} /> : null}
          {order.state !== "PAID_OUTSIDE" ? <KitchenButton line title="They paid me another way" disabled={busy} onPress={() => setAsking("PAID")} /> : null}
          <LinkButton title="Cancel this order" onPress={() => setAsking("CANCEL")} />
        </View>
      ) : null}
      {asking === "PAID" ? (
        <>
          <Chips label="How they paid" options={["Cash", "Bank transfer", "Other"].map((text) => ({ value: text, label: text }))} selected={[paidHow]} onToggle={setPaidHow} />
          <AskFirst question={`Did you get ${money(order.totalInCents, order.currency)}?`} body="This is only a note for you. It doesn't go into your Eki balance." yes="Yes, they paid me" busy={busy} onYes={() => void act({ action: "PAID", paidHow })} onNo={() => setAsking(null)} />
        </>
      ) : null}
      {asking === "CANCEL" ? <AskFirst question="Cancel this order?" body={order.state === "PAID_OUTSIDE" ? "Give the buyer their money back yourself. Eki didn't take this payment." : "Its places go back to your calendar."} yes="Cancel order" no="Keep it" busy={busy} onYes={() => void act({ action: "CANCEL" })} onNo={() => setAsking(null)} /> : null}
    </SetupScreen>
  );
}

function Line({ name, value }: { name: string; value: string }) {
  return <View style={styles.line}><Text style={styles.text}>{name}</Text><Text style={styles.value}>{value}</Text></View>;
}

const styles = StyleSheet.create({
  stack: { gap: 12 },
  text: { color: "#4B5157", fontFamily: "Outfit-Regular", fontSize: 14, lineHeight: 20 },
  line: { flexDirection: "row", justifyContent: "space-between", gap: 16 },
  value: { flexShrink: 1, textAlign: "right", color: "#282828", fontFamily: "Manrope-SemiBold", fontSize: 15 },
});
