import React, { useCallback, useState } from "react";
import { Share, StyleSheet, Text } from "react-native";
import { withSharePlace } from "../../utils/shareLinks";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";

import { Card, Tick } from "../../components/home-cook/KitchenInputs";
import { AskFirst, KitchenButton, Row, type PillTone } from "../../components/home-cook/KitchenRows";
import { Heading, Hint, LinkButton, Notice, SetupScreen } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { groupService, type GroupDelivery, type GroupKind, type GroupOrderLine, type GroupStep } from "../../services/groupService";
import { shortDay } from "../../services/kitchenService";
import { reasonOf } from "../../services/kitchenToolsService";
import { classifyFailure } from "../../utils/disputeHelpers";

const TITLE = "Your group delivery";
const LOOK: Record<GroupStep, { text: string; tone: PillTone } | undefined> = {
  TO_PACK: undefined,
  PACKED: { text: "Packed", tone: "plain" },
  READY: { text: "Waiting for the buyer", tone: "wait" },
  MISSED: { text: "Not collected", tone: "bad" },
  HANDED_OVER: { text: "Handed over", tone: "good" },
  REFUNDED: { text: "Refunded", tone: "plain" },
};
const count = (total: number, one = "order") => `${total} ${total === 1 ? one : `${one}s`}`;

/** F05: pack every bag, say the delivery is there, then hand over one by one with each buyer's own code. */
export default function KitchenGroupScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ kind?: string; id?: string }>();
  const kind: GroupKind = params.kind === "GROUP" ? "GROUP" : "POINT";
  const id = params.id ?? "";
  const [group, setGroup] = useState<GroupDelivery | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<"CONFIRM" | "STOP" | null>(null);

  const load = useCallback(async () => {
    try {
      setGroup(await groupService.get(kind, id));
      setFailure(null);
    } catch (err) {
      setFailure(err);
    }
  }, [kind, id]);
  useFocusEffect(useCallback(() => void load(), [load]));

  const back = () => (router.canGoBack() ? router.back() : router.replace("/(kitchen)/kitchen-groups" as never));
  if (failure) return <SetupScreen title={TITLE} onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!group) return <SetupScreen title={TITLE} onBack={back}><LoadingState label="Loading..." /></SetupScreen>;

  const { totals } = group;
  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (err) {
      setError(reasonOf(err, "That didn't work. Try again."));
    } finally {
      setBusy(false);
      setAsking(null);
    }
  };
  const change = (orderIds: string[]) => router.push(`/(kitchen)/kitchen-change?orderIds=${encodeURIComponent(orderIds.join(","))}` as never);
  const openOrder = (order: GroupOrderLine) => router.push(`/(vendor)/order-detail?id=${encodeURIComponent(order.id)}` as never);
  const here = group.orders.filter((order) => order.movedTo === null);
  const packing = here.filter((order) => order.step === "TO_PACK" || order.step === "PACKED");
  const others = group.orders.filter((order) => !packing.includes(order));
  const missing = packing.filter((order) => order.step === "TO_PACK");
  // Someone already asked about a new date is waiting to answer, not forgotten.
  const undecided = missing.filter((order) => !order.askedNewDate);
  const isToday = group.date === group.today;
  const started = totals.ready + totals.missed + totals.handedOver > 0;
  const lines = (order: GroupOrderLine) => [order.group, ...order.items, ...order.notes.map((note) => `Note: ${note}`), order.askedNewDate ? "Asked about a new date" : null, order.movedTo ? `Moved to ${shortDay(order.movedTo)}` : null, order.arrived && order.step === "READY" ? "Told us they're outside" : null, order.orderNumber];
  const canConfirm = group.date <= group.today && totals.packed > 0;

  // Each question has its own screen. Under a long list of orders nobody would see it.
  if (asking) {
    return (
      <SetupScreen key="ask" title={TITLE} subtitle={group.title} onBack={() => setAsking(null)}>
        {asking === "CONFIRM" ? (
          <AskFirst
            question={group.fulfilment === "COLLECTION" ? `Are ${count(totals.packed, "bag")} at ${group.title}?` : `Leaving with ${count(totals.packed, "bag")}?`}
            body={`We tell ${totals.packed === 1 ? "that buyer" : "those buyers"} now.${missing.length > 0 ? ` ${count(missing.length)} not packed: ${missing.map((order) => order.buyer).join(", ")}. We don't tell them, so refund them or offer a new date next.` : ""}`}
            yes="Yes, tell them"
            no="Not yet"
            busy={busy}
            onYes={() => void run(async () => setGroup(await groupService.confirm(kind, id)))}
            onNo={() => setAsking(null)}
          />
        ) : (
          <AskFirst
            question="This delivery can't happen?"
            body="We stop new orders here. Then you choose: refund everyone still waiting, or offer a new date. Nobody is told until you choose."
            yes="Stop and choose"
            no="Go back"
            busy={busy}
            onYes={() => void run(async () => {
              const { orderIds } = await groupService.stop(kind, id);
              if (orderIds.length > 0) change(orderIds);
              else await load();
            })}
            onNo={() => setAsking(null)}
          />
        )}
      </SetupScreen>
    );
  }

  return (
    <SetupScreen
      title={TITLE}
      subtitle={group.title}
      onBack={back}
      action={canConfirm ? (group.fulfilment === "COLLECTION" ? "Confirm delivery" : "I'm on my way") : undefined}
      onAction={() => setAsking("CONFIRM")}
      error={error}
    >
      <Card>
        <Text style={styles.when}>{`${isToday ? "Today" : shortDay(group.date)}, ${group.from} to ${group.to}`}</Text>
        {group.address ? <Text style={styles.text}>{group.address}</Text> : null}
        {group.note ? <Text style={styles.text}>{group.note}</Text> : null}
        {group.host ? <Text style={styles.text}>{`Permission from ${group.host.name}${group.host.contact ? `, ${group.host.contact}` : ""}`}</Text> : null}
      </Card>
      {group.closed === "CANCELLED" ? <Notice tone="bad" title="Not enough orders">There is no collection here. Everyone was refunded in full.</Notice> : null}
      {group.closed !== "CANCELLED" && group.minOrders !== null && group.goAhead === null ? <Notice tone="info">{`Goes ahead with ${group.minOrders} paid orders. You have ${totals.orders}.`}</Notice> : null}
      {group.takingOrders && group.shareUrl ? <KitchenButton line title="Share this place" onPress={() => void Share.share({ message: `Order food and collect it at ${group.title} on ${shortDay(group.date)}, ${group.from} to ${group.to}: ${withSharePlace(group.shareUrl ?? "", "more")}` }).catch(() => undefined)} /> : null}
      {group.orders.length === 0 ? <Hint>Nobody has paid for an order here yet.</Hint> : null}

      {packing.length > 0 ? (
        <>
          <Heading>{`Pack ${count(packing.length)}`}</Heading>
          {group.packing.length > 0 ? <Hint>{group.packing.map((item) => `${item.quantity} × ${item.title}`).join(", ")}</Hint> : null}
          {packing.map((order) => (
            <Card key={order.id}>
              <Tick label={`${order.buyer}: packed`} on={order.step === "PACKED"} onChange={(packed) => void run(async () => setGroup(await groupService.setPacked(kind, id, [order.id], packed)))} />
              {lines(order).filter(Boolean).map((line, index) => <Text key={index} style={styles.text}>{line}</Text>)}
              <LinkButton title="Open order" onPress={() => openOrder(order)} />
            </Card>
          ))}
          {group.date > group.today ? <Hint>{`You can confirm the delivery on ${shortDay(group.date)}.`}</Hint> : null}
        </>
      ) : null}

      {started && undecided.length > 0 ? <Notice tone="bad" title={`${count(undecided.length)} missing from this delivery`} action="Refund or offer a new date" onAction={() => change(undecided.map((order) => order.id))}>{undecided.map((order) => order.buyer).join(", ")}</Notice> : null}

      {others.length > 0 ? <Heading>{totals.ready > 0 ? "Hand over" : "Other orders"}</Heading> : null}
      {totals.ready > 0 ? <Hint>Tap a name and enter that person's own code.</Hint> : null}
      {others.map((order) => <Row key={order.id} title={order.buyer} lines={lines(order)} pill={order.movedTo ? { text: "New date", tone: "plain" } : LOOK[order.step]} onPress={() => openOrder(order)} />)}

      {packing.length + totals.ready > 0 && group.closed !== "CANCELLED" ? <LinkButton title="This delivery can't happen" onPress={() => setAsking("STOP")} /> : null}
    </SetupScreen>
  );
}

const styles = StyleSheet.create({
  when: { color: "#1F2A26", fontFamily: "Manrope-Bold", fontSize: 16, lineHeight: 22 },
  text: { color: "#5F6B66", fontFamily: "Outfit-Regular", fontSize: 14, lineHeight: 20 },
});
