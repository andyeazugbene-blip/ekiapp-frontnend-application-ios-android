import React, { useCallback, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";

import { Card } from "../../components/home-cook/KitchenInputs";
import { KitchenButton, Pill, Row } from "../../components/home-cook/KitchenRows";
import { Chips, ErrorText, Heading, Hint, LinkButton, Notice, SetupScreen } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { shortDay } from "../../services/kitchenService";
import { kitchenToolsService, reasonOf, type Prep, type PrepLine, type PrepOrder, type PrepTotal } from "../../services/kitchenToolsService";
import { classifyFailure } from "../../utils/disputeHelpers";

const TITLE = "Your preparation list";
const STATUS = { TO_DO: { text: "To make", tone: "wait" }, READY: { text: "Ready", tone: "good" }, DONE: { text: "Handed over", tone: "plain" } } as const;
const lineText = (line: PrepLine) => `${line.quantity} × ${line.title}${[line.size, ...line.choices.map((choice) => choice.label)].filter(Boolean).length ? ` (${[line.size, ...line.choices.map((choice) => choice.label)].filter(Boolean).join(", ")})` : ""}`;

/** K01 and K02: one day's cooking, packing and labels. */
export default function KitchenPrepScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ date?: string }>();
  const [prep, setPrep] = useState<Prep | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);
  const day = useRef<string | undefined>(params.date);
  const shown = useRef(false);

  const load = useCallback(async (date?: string) => {
    if (date) day.current = date;
    setFailure(null);
    setError(null);
    try {
      const next = await kitchenToolsService.prep(day.current);
      day.current = next.date;
      shown.current = true;
      setPrep(next);
    } catch (err) {
      if (shown.current) setError(reasonOf(err, "We couldn't open this day. Try again."));
      else setFailure(err);
    }
  }, []);
  useFocusEffect(useCallback(() => void load(), [load]));

  const back = () => (router.canGoBack() ? router.back() : router.replace("/(vendor-onboarding)/kitchen-setup" as never));
  if (failure) return <SetupScreen title={TITLE} onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!prep) return <SetupScreen title={TITLE} onBack={back}><LoadingState label="Loading..." /></SetupScreen>;

  const days = prep.days.some((entry) => entry.date === prep.date) ? prep.days : [{ date: prep.date, orders: 0 }, ...prep.days].sort((a, b) => a.date.localeCompare(b.date));
  const open = prep.orders.filter((order) => order.status !== "DONE");
  const print = (type: "labels" | "prep") => {
    setError(null);
    WebBrowser.openBrowserAsync(`${prep.sheetsUrl}${type === "labels" ? "?type=labels" : ""}`).catch(() => setError("We couldn't open the page to print. Try again."));
  };
  const openOrder = (order: PrepOrder) => router.push((order.kind === "EKI" ? `/(vendor)/order-detail?id=${encodeURIComponent(order.id)}` : `/(kitchen)/kitchen-outside-order?id=${encodeURIComponent(order.id)}`) as never);
  const go = (path: string) => router.push(`/(kitchen)/${path}` as never);

  return (
    <SetupScreen title={TITLE} subtitle={`${open.length} ${open.length === 1 ? "order" : "orders"} for ${shortDay(prep.date)}`} onBack={back} action="Add an order you took yourself" onAction={() => go(`kitchen-order-add?date=${prep.date}`)}>
      {error ? <ErrorText>{error}</ErrorText> : null}
      <Chips label="Day" options={days.map((entry) => ({ value: entry.date, label: `${entry.date === prep.today ? "Today" : shortDay(entry.date)}${entry.orders ? ` (${entry.orders})` : ""}` }))} selected={[prep.date]} onToggle={(date) => void load(date)} />

      {prep.totals.length === 0 ? <Hint>{prep.orders.length > 0 ? "Everything for this day is handed over." : "Nothing to cook on this day yet."}</Hint> : <><Heading>What to prepare</Heading><Hint>Built from confirmed orders only.</Hint></>}
      {prep.totals.map((meal) => (
        <MealTotal key={meal.mealId} meal={meal} batch={prep.batches.find((entry) => entry.mealId === meal.mealId)?.code ?? null} onBatch={() => go(`kitchen-batch?id=${encodeURIComponent(meal.mealId)}&date=${prep.date}&title=${encodeURIComponent(meal.title)}`)} />
      ))}

      {prep.containers > 0 ? (
        <Card>
          <Text style={styles.title}>{`${prep.containers} ${prep.containers === 1 ? "container" : "containers"} to pack`}</Text>
          {prep.labels.missing.map((entry) => (
            <Notice key={entry.mealId} tone="bad" title={`${entry.title}: ${entry.labels} ${entry.labels === 1 ? "label" : "labels"} not ready`} action={entry.problems.some((text) => /ingredients/.test(text)) ? "Open this meal" : undefined} onAction={() => go(`kitchen-meal?id=${encodeURIComponent(entry.mealId)}`)}>{`${entry.problems.join(". ")}.`}</Notice>
          ))}
          <KitchenButton title={`Print ${prep.labels.ready} ${prep.labels.ready === 1 ? "label" : "labels"}`} disabled={prep.labels.ready === 0} onPress={() => print("labels")} />
          <KitchenButton line title="Print prep and packing list" onPress={() => print("prep")} />
          <Text style={styles.small}>Opens a page you can print or save as a PDF. Check every label against what you cooked.</Text>
        </Card>
      ) : null}

      {prep.orders.length > 0 ? <Heading>Orders</Heading> : null}
      {prep.orders.map((order) => (
        <Row
          key={order.id}
          title={`${order.fulfilment === "COURIER" ? "By courier" : `${order.from} to ${order.to}`} · ${order.buyer}`}
          lines={[...order.lines.map(lineText), ...order.lines.filter((line) => line.note).map((line) => `Note: ${line.note}`), order.notes, order.place ? (order.fulfilment === "COLLECTION" ? `Goes to ${order.place}` : `Goes with ${order.place}`) : null, order.fulfilment !== "COLLECTION" ? `${order.fulfilment === "COURIER" ? "Send" : "Deliver"} to ${order.address ?? "the buyer"}` : null, order.number]}
          pill={STATUS[order.status]}
          onPress={() => openOrder(order)}
        />
      ))}

      {prep.unpaid.length > 0 ? (
        <>
          <Heading>Not paid yet</Heading>
          <Hint>These aren't in the totals above. Check with the buyer before you cook them.</Hint>
          {prep.unpaid.map((order) => <Row key={order.id} title={`${order.from} to ${order.to} · ${order.buyer}`} lines={[...order.lines.map(lineText), order.number]} pill={{ text: "Not paid", tone: "wait" }} onPress={() => openOrder(order)} />)}
        </>
      ) : null}

      <Heading>More</Heading>
      <Row icon="people-outline" title="Group deliveries" lines={["Orders you hand over together"]} onPress={() => go("kitchen-groups")} />
      <Row icon="storefront-outline" title="Markets and pop-ups" lines={["Your stall, its QR code and sales"]} onPress={() => go("kitchen-stalls")} />
      <Row icon="restaurant-outline" title="Cook together" lines={["Share a cooking day with a seller you know"]} onPress={() => go("kitchen-together")} />
      <Row icon="cube-outline" title="Regular meal boxes" lines={["Who gets one, and what to cook each week"]} onPress={() => go("kitchen-boxes")} />
      <Row icon="cart-outline" title="What do I need to buy?" lines={["Your shopping list for this day"]} onPress={() => go(prep.date >= prep.today ? `kitchen-shopping?date=${prep.date}` : "kitchen-shopping")} />
      {open.length > 0 || prep.unpaid.length > 0 ? <Row icon="calendar-clear-outline" title="I can't cook on this day" lines={["Refund these buyers or offer a new date"]} onPress={() => go(`kitchen-change?date=${prep.date}`)} /> : null}
      <Row icon="receipt-outline" title="Orders you took yourself" lines={["Cash, bank transfer and payment links"]} onPress={() => go("kitchen-outside-orders")} />
      <Row icon="refresh-outline" title="Refunds and changes" lines={["See what each buyer answered"]} onPress={() => go("kitchen-changes")} />
      <LinkButton title="Report a food safety problem" onPress={() => go(`kitchen-report?date=${prep.date}`)} />
    </SetupScreen>
  );
}

function MealTotal({ meal, batch, onBatch }: { meal: PrepTotal; batch: string | null; onBatch: () => void }) {
  return (
    <Card>
      <Text style={styles.big}>{`${meal.quantity} × ${meal.title}`}</Text>
      {meal.exact.map((entry) => <Text key={entry.label} style={styles.line}>{`${entry.quantity} × ${entry.label}`}</Text>)}
      {meal.allergens.length > 0 ? <Text style={styles.small}>{`Contains ${meal.allergens.join(", ")}`}</Text> : null}
      {meal.notes.map((entry, index) => <Text key={index} style={styles.note}>{`${entry.buyer}: ${entry.note}`}</Text>)}
      <View style={styles.batch}>
        {batch ? <Pill text={`Batch ${batch}`} tone="good" /> : null}
        <LinkButton title={batch ? "Change batch details" : "Add batch and use-by date"} onPress={onBatch} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  title: { color: "#282828", fontFamily: "Manrope-Bold", fontSize: 16 },
  big: { color: "#282828", fontFamily: "Manrope-ExtraBold", fontSize: 18 },
  line: { color: "#282828", fontFamily: "Outfit-Medium", fontSize: 15, lineHeight: 22 },
  small: { color: "#687076", fontFamily: "Outfit-Regular", fontSize: 13, lineHeight: 18 },
  note: { color: "#6B5200", fontFamily: "Outfit-Medium", fontSize: 14, lineHeight: 20 },
  batch: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 10 },
});
