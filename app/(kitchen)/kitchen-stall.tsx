import React, { useCallback, useState } from "react";
import { Share, StyleSheet, Text, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { withSharePlace } from "../../utils/shareLinks";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import QRCode from "react-native-qrcode-svg";

import { Card } from "../../components/home-cook/KitchenInputs";
import { AskFirst, KitchenButton, Pill, Row, type PillTone } from "../../components/home-cook/KitchenRows";
import { ErrorText, Heading, Hint, LinkButton, Notice, SetupScreen, TextField } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { useVisiblePolling } from "../../hooks/useVisiblePolling";
import { money, shortDay } from "../../services/kitchenService";
import { reasonOf } from "../../services/kitchenToolsService";
import { STALL_LOOK, stallService, type Stall, type StallMeal, type StallOrder, type StallSale } from "../../services/stallService";
import { classifyFailure } from "../../utils/disputeHelpers";
import { dropSale, loadStall, type WaitingSale } from "../../utils/stallSales";

const STEP: Record<StallOrder["step"], { text: string; tone: PillTone }> = {
  WAITING: { text: "To collect", tone: "wait" },
  COLLECTED: { text: "Collected", tone: "good" },
  MISSED: { text: "Not collected", tone: "bad" },
  REFUNDED: { text: "Refunded", tone: "plain" },
};
const clock = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
type Asking = { kind: "CLOSE" } | { kind: "CANCEL" } | { kind: "SALE"; sale: StallSale } | { kind: "WAITING"; sale: WaitingSale };

/** U08 "Your stall today": the QR code, what is left, who still has to collect, and every sale. */
export default function KitchenStallScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string }>();
  const id = params.id ?? "";
  const [stall, setStall] = useState<Stall | null>(null);
  const [offline, setOffline] = useState(false);
  const [waiting, setWaiting] = useState<WaitingSale[]>([]);
  const [failure, setFailure] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<Asking | null>(null);
  const [message, setMessage] = useState("");
  const [bigCode, setBigCode] = useState(false);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    try {
      const next = await loadStall(id);
      setStall(next.stall);
      setOffline(next.offline);
      setWaiting(next.waiting);
      setFailure(null);
    } catch (err) {
      setFailure(err);
    }
  }, [id]);
  useFocusEffect(useCallback(() => void load(), [load]));
  useVisiblePolling(load, 20_000, stall?.phase === "OPEN" && !asking && !busy);

  const back = () => (router.canGoBack() ? router.back() : router.replace("/(kitchen)/kitchen-stalls" as never));
  if (!stall && failure) return <SetupScreen title="Your stall" onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!stall) return <SetupScreen title="Your stall" onBack={back}><LoadingState label="Loading..." /></SetupScreen>;

  const run = async (work: () => Promise<Stall>, fallback: string) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      setStall(await work());
      setAsking(null);
    } catch (err) {
      setError(reasonOf(err, fallback));
    } finally {
      setBusy(false);
    }
  };
  const go = (path: string) => router.push(`/(kitchen)/${path}` as never);
  const at = encodeURIComponent(stall.id);
  const cash = (cents: number) => money(cents, stall.currency);
  const selling = stall.phase === "OPEN" || stall.phase === "PREORDER" || stall.phase === "WAITING";
  const isToday = stall.date === stall.today;
  const canSell = stall.date <= stall.today && stall.phase !== "DRAFT" && stall.phase !== "CANCELLED";
  const toCollect = stall.orders.filter((order) => order.step === "WAITING" || order.step === "MISSED");
  const done = stall.orders.filter((order) => !toCollect.includes(order));
  const share = () => void Share.share({ message: `${stall.phase === "PREORDER" ? "Pre-order and collect from my stall" : "Come and eat"} at ${stall.name} on ${shortDay(stall.date)}, ${stall.from} to ${stall.to}: ${withSharePlace(stall.shareUrl, "more")}` }).catch(() => undefined);
  const copy = () => void Clipboard.setStringAsync(withSharePlace(stall.shareUrl, "copy")).then(() => setCopied(true)).catch(() => undefined);

  if (bigCode) {
    return (
      <SetupScreen key="code" title="Order here" subtitle={stall.name} onBack={() => setBigCode(false)}>
        <Card>
          <View style={styles.code} accessible accessibilityRole="image" accessibilityLabel="QR code that opens your stall's menu"><QRCode value={withSharePlace(stall.shareUrl, "qr")} size={260} /></View>
          <Text style={styles.codeText}>Scan, choose and pay on your phone</Text>
        </Card>
      </SetupScreen>
    );
  }
  if (asking) {
    const stop = () => { setAsking(null); setError(null); };
    return (
      <SetupScreen key="ask" title={stall.name} onBack={stop}>
        {error ? <ErrorText>{error}</ErrorText> : null}
        {asking.kind === "CLOSE" ? (
          <AskFirst question="Close this event?" body={`New orders stop now.${toCollect.length > 0 ? ` ${toCollect.length} paid ${toCollect.length === 1 ? "order is" : "orders are"} still to collect. You can hand them over after you close.` : ""} You can open it again until ${stall.to}.`} yes="Close event" no="Keep selling" busy={busy} onYes={() => void run(() => stallService.setStatus(stall.id, "CLOSED"), "We couldn't close it. Try again.")} onNo={stop} />
        ) : asking.kind === "CANCEL" ? (
          <>
            <TextField label="Message to buyers (optional)" value={message} onChange={setMessage} multiline maxLength={500} placeholder="I'm sorry, the market is off because of the weather." />
            <AskFirst question={`Cancel ${stall.name}?`} body={`${toCollect.length > 0 ? `${toCollect.length} ${toCollect.length === 1 ? "person gets" : "people get"} all their money back, and we email them.` : "Nobody is waiting for an order."} You can't undo this.`} yes="Cancel and refund everyone" no="Go back" busy={busy} onYes={() => void run(() => stallService.cancel(stall.id, message.trim()), "We couldn't cancel it. Try again.")} onNo={stop} />
          </>
        ) : asking.kind === "SALE" ? (
          <AskFirst question="Take this sale out?" body={`${asking.sale.items.join(", ")}, ${cash(asking.sale.totalInCents)}. The food can be sold again.`} yes="Take it out" no="Keep it" busy={busy} onYes={() => void run(() => stallService.removeSale(stall.id, asking.sale.id), "We couldn't take it out. Try again.")} onNo={stop} />
        ) : (
          <AskFirst question="Take this sale out?" body={`${asking.sale.label.join(", ")}, ${cash(asking.sale.totalInCents)}. It's only on this phone and hasn't been sent.`} yes="Take it out" no="Keep it" onYes={() => void dropSale(stall.id, asking.sale.sale.clientKey).then((left) => { setWaiting(left); stop(); })} onNo={stop} />
        )}
      </SetupScreen>
    );
  }

  const mealLines = (meal: StallMeal) => [`${meal.sold} sold · ${meal.reserved} to collect · ${meal.collected} collected`, meal.outside > 0 ? `${meal.outside} sold for cash or on your card machine` : null, meal.paying > 0 ? `${meal.paying} being paid for now` : null, meal.over > 0 ? `${meal.over} more sold than you brought. Check your count.` : null];
  return (
    <SetupScreen
      title={isToday ? "Your stall today" : stall.name}
      subtitle={isToday ? stall.name : `${shortDay(stall.date)}, ${stall.from} to ${stall.to}`}
      onBack={back}
      action={stall.phase === "DRAFT" ? "Finish and publish" : canSell && stall.phase !== "CLOSED" ? "Add a sale" : undefined}
      onAction={() => go(stall.phase === "DRAFT" ? `kitchen-stall-edit?id=${at}` : `kitchen-stall-sale?id=${at}`)}
      error={error}
    >
      {offline ? <Notice tone="wait" title="You're offline" action="Try again" onAction={() => void load()}>These are the last numbers we saw. You can still add cash sales. We send them when you're back online.</Notice> : null}
      <Card>
        <Pill {...STALL_LOOK[stall.phase]} />
        <Text style={styles.text}>{`${isToday ? "Today" : shortDay(stall.date)}, ${stall.from} to ${stall.to}`}</Text>
        <Text style={styles.text}>{[stall.area, stall.address].filter(Boolean).join(", ")}</Text>
        {stall.phase === "PREORDER" && stall.preorderByDate ? <Text style={styles.text}>{`Pre-orders close ${shortDay(stall.preorderByDate)} at ${stall.preorderByTime}`}</Text> : null}
      </Card>
      {stall.phase === "CANCELLED" ? <Notice tone="bad" title="This pop-up is cancelled">Everyone who hadn't collected gets all their money back. You can follow each refund in Refunds and changes.</Notice> : null}

      {selling ? (
        <Card>
          <Text style={styles.title}>Sell at your stall</Text>
          <Text style={styles.text}>Show this QR code. Buyers scan, choose and pay on their phone.</Text>
          <KitchenButton title="Show QR code" onPress={() => setBigCode(true)} />
          <KitchenButton line title={copied ? "Link copied" : "Copy menu link"} onPress={copy} />
          <KitchenButton line title="Share the link" onPress={share} />
        </Card>
      ) : null}

      {waiting.length > 0 ? (
        <>
          <Heading>Waiting for connection</Heading>
          <Hint>Saved on this phone. We send these by themselves when you open this screen with a signal.</Hint>
          {waiting.map((entry) => <Row key={entry.sale.clientKey} title={entry.label.join(", ")} lines={[`${clock(entry.sale.soldAt)}, ${entry.sale.payment === "CASH" ? "cash" : "your card machine"}`, entry.problem]} right={cash(entry.totalInCents)} pill={entry.problem ? { text: "Not saved", tone: "bad" } : { text: "Not sent yet", tone: "wait" }} onPress={() => setAsking({ kind: "WAITING", sale: entry })} />)}
        </>
      ) : null}

      {stall.phase === "DRAFT" ? null : (
        <>
          <Heading>So far</Heading>
          <View style={styles.tiles}>
            {[["Sold", stall.totals.sold], ["To collect", stall.totals.reserved], ["Left", stall.totals.left], ["Collected", stall.totals.collected]].map(([label, value]) => (
              <View key={label} style={styles.tile}><Text style={styles.number}>{value}</Text><Text style={styles.text}>{label}</Text></View>
            ))}
          </View>
          <Row title="Paid on Eki" lines={["Goes to your Eki balance after you hand over"]} right={cash(stall.money.onEkiInCents)} />
          <Row title="Cash and other sales" lines={["Already with you, so never in your Eki balance"]} right={cash(stall.money.outsideInCents)} />
        </>
      )}

      <Heading>What you brought</Heading>
      {stall.meals.map((meal) => <Row key={meal.mealId} title={meal.title} lines={stall.phase === "DRAFT" ? [] : mealLines(meal)} right={stall.phase === "DRAFT" ? `${meal.stock}` : `${meal.left} left`} pill={!meal.live ? { text: "Not live on your menu", tone: "bad" } : meal.left === 0 && stall.phase !== "DRAFT" ? { text: "Sold out", tone: "wait" } : undefined} />)}

      {toCollect.length > 0 ? <Heading>{`To collect (${toCollect.length})`}</Heading> : null}
      {toCollect.length > 0 ? <Hint>Tap an order and enter that buyer's 4-digit code to hand it over.</Hint> : null}
      {toCollect.map((order) => <Row key={order.id} title={order.buyer} lines={[order.atStall ? "Ordered at the stall" : `${order.from} to ${order.to}`, ...order.items, ...order.notes.map((entry) => `Note: ${entry}`), order.here ? "Told us they're here" : null, order.orderNumber]} right={cash(order.totalInCents)} pill={STEP[order.step]} onPress={() => router.push(`/(vendor)/order-detail?id=${encodeURIComponent(order.id)}` as never)} />)}
      {done.length > 0 ? <Heading>Finished orders</Heading> : null}
      {done.map((order) => <Row key={order.id} title={order.buyer} lines={[...order.items, order.orderNumber]} right={cash(order.totalInCents)} pill={STEP[order.step]} onPress={() => router.push(`/(vendor)/order-detail?id=${encodeURIComponent(order.id)}` as never)} />)}

      {stall.sales.length > 0 ? <Heading>Sales you added</Heading> : null}
      {stall.sales.map((sale) => (
        <Row
          key={sale.id}
          title={sale.items.join(", ")}
          lines={[`${clock(sale.soldAt)}${sale.paidHow ? `, ${sale.paidHow.toLowerCase()}` : ""}`, sale.reference]}
          right={cash(sale.totalInCents)}
          pill={sale.state === "LINK_WAITING" || sale.state === "TAP_WAITING" ? { text: "Waiting for payment", tone: "wait" } : sale.state === "LINK_EXPIRED" ? { text: "Link ended, not paid", tone: "bad" } : undefined}
          onPress={sale.payUrl ? () => go(`kitchen-stall-sale?id=${at}&saleId=${encodeURIComponent(sale.id)}`) : () => setAsking({ kind: "SALE", sale })}
        />
      ))}

      {selling ? (
        <>
          <Heading>This pop-up</Heading>
          <KitchenButton line title="Change this pop-up" onPress={() => go(`kitchen-stall-edit?id=${at}`)} />
          <KitchenButton line title="Close event" onPress={() => setAsking({ kind: "CLOSE" })} />
          <LinkButton title="I can't go. Cancel it" onPress={() => setAsking({ kind: "CANCEL" })} />
        </>
      ) : null}
      {stall.phase === "CLOSED" ? <KitchenButton line title="Open again" busy={busy} onPress={() => void run(() => stallService.setStatus(stall.id, "OPEN"), "We couldn't open it. Try again.")} /> : null}
      {stall.phase === "CLOSED" && canSell ? <LinkButton title="Add a cash sale you forgot" onPress={() => go(`kitchen-stall-sale?id=${at}`)} /> : null}
    </SetupScreen>
  );
}

const styles = StyleSheet.create({
  title: { color: "#1F2A26", fontFamily: "Manrope-Bold", fontSize: 17 },
  text: { color: "#5F6B66", fontFamily: "Outfit-Regular", fontSize: 14, lineHeight: 20 },
  code: { alignItems: "center", paddingVertical: 12 },
  codeText: { textAlign: "center", color: "#1F2A26", fontFamily: "Manrope-Bold", fontSize: 18 },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  tile: { flexGrow: 1, flexBasis: "45%", padding: 14, borderRadius: 14, borderWidth: 1, borderColor: "#E2E9E5", backgroundColor: "#FFFFFF" },
  number: { color: "#076B51", fontFamily: "Manrope-Bold", fontSize: 24 },
});
