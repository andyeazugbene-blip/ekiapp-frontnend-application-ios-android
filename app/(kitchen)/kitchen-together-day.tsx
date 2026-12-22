import React, { useCallback, useState } from "react";
import { Share, StyleSheet, Text, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { withSharePlace } from "../../utils/shareLinks";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";

import { Card } from "../../components/home-cook/KitchenInputs";
import { AskFirst, KitchenButton, Pill } from "../../components/home-cook/KitchenRows";
import { ChoiceCard, FieldTitle, LinkButton, Notice, SetupScreen } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { money, shortDay } from "../../services/kitchenService";
import { reasonOf } from "../../services/kitchenToolsService";
import { togetherLook, togetherService, type ShareableDay, type Together, type TogetherDay } from "../../services/togetherService";
import { classifyFailure } from "../../utils/disputeHelpers";

const TITLE = "Cook together";
const DAY_LOOK = { DRAFT: { text: "Draft", tone: "wait" }, OPEN: { text: "Taking orders", tone: "good" }, CLOSED: { text: "Not taking orders", tone: "plain" }, CANCELLED: { text: "Cancelled", tone: "bad" } } as const;

function Menu({ title, day, cash }: { title: string; day: TogetherDay; cash: (cents: number) => string }) {
  const times = day.windows.map((window) => `${window.from} to ${window.to}`).join(", ");
  const ways = day.collection && day.delivery ? "Collection and delivery" : day.collection ? "Collection" : day.delivery ? "Delivery" : "";
  return (
    <Card>
      <Text style={styles.title}>{title}</Text>
      <Pill {...DAY_LOOK[day.status]} />
      {day.meals.map((meal, index) => (
        <View key={index} style={styles.meal}>
          <View style={styles.line}><Text style={styles.name}>{meal.title}</Text><Text style={styles.name}>{cash(meal.fromPriceInCents)}</Text></View>
          <Text style={styles.text}>{meal.allergens.length > 0 ? `Contains ${meal.allergens.join(", ")}` : "No listed allergens"}</Text>
        </View>
      ))}
      {day.meals.length === 0 ? <Text style={styles.text}>No meals on sale yet.</Text> : null}
      <Text style={styles.text}>{`Orders close ${shortDay(day.orderByDate)} at ${day.orderByTime}`}</Text>
      {ways && times ? <Text style={styles.text}>{`${ways}, ${times}`}</Text> : null}
      {day.points.map((point, index) => <Text key={index} style={styles.text}>{`${point.name}, ${point.from} to ${point.to}`}</Text>)}
    </Card>
  );
}

/** The invite, its answer, and then the shared page with this kitchen's own sales. */
export default function KitchenTogetherDayScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string }>();
  const id = params.id ?? "";
  const [item, setItem] = useState<Together | null>(null);
  const [days, setDays] = useState<ShareableDay[]>([]);
  const [dayId, setDayId] = useState<string | null>(null);
  const [agree, setAgree] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [ending, setEnding] = useState(false);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    try {
      const [next, list] = await Promise.all([togetherService.get(id), togetherService.list()]);
      const same = list.days.filter((day) => day.date === next.date);
      setItem(next);
      setDays(same);
      setDayId((current) => (same.some((day) => day.id === current) ? current : same.length === 1 ? same[0].id : null));
      setFailure(null);
    } catch (err) {
      setFailure(err);
    }
  }, [id]);
  useFocusEffect(useCallback(() => void load(), [load]));

  const back = () => (router.canGoBack() ? router.back() : router.replace("/(kitchen)/kitchen-together" as never));
  if (!item && failure) return <SetupScreen title={TITLE} onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!item) return <SetupScreen title={TITLE} onBack={back}><LoadingState label="Loading..." /></SetupScreen>;

  const run = async (work: () => Promise<Together>, fallback: string) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      setItem(await work());
      setEnding(false);
    } catch (err) {
      setError(reasonOf(err, fallback));
      // The other kitchen may have changed something. Show what is true now.
      void togetherService.get(id).then(setItem, () => undefined);
    } finally {
      setBusy(false);
    }
  };
  const cash = (cents: number) => money(cents, item.currency);
  const other = item.other.storeName;
  const active = !item.over && item.status !== "DECLINED" && item.status !== "ENDED";
  const answering = active && item.status === "INVITED" && !item.hosting;
  const opening = active && item.status === "ACCEPTED" && item.hosting;
  const live = active && item.status === "LIVE";
  const share = () => void Share.share({ message: `${other} and I are cooking together on ${shortDay(item.date)}. See both menus and order: ${withSharePlace(item.shareUrl, "more")}` }).catch(() => undefined);
  const copy = () => void Clipboard.setStringAsync(withSharePlace(item.shareUrl, "copy")).then(() => setCopied(true)).catch(() => undefined);
  const openDay = (day: string) => router.push(`/(kitchen)/kitchen-day?id=${encodeURIComponent(day)}` as never);
  const accept = () => {
    if (!dayId) return setError(days.length === 0 ? "Create your cooking day first." : "Choose your cooking day.");
    if (!agree) return setError("Tick how each of you gets paid.");
    void run(() => togetherService.accept(item.id, dayId), "We couldn't save your answer. Try again.");
  };

  if (ending) {
    const stop = () => { setEnding(false); setError(null); };
    const invited = item.status === "INVITED";
    return (
      <SetupScreen key="end" title={other} onBack={stop} error={error}>
        <AskFirst
          question={answering ? "Say no to this invite?" : invited ? "Take this invite back?" : `Stop cooking with ${other}?`}
          body={answering ? `We tell ${other}. They can't ask again for this date.` : invited ? `We tell ${other}.` : "The shared page closes now. Orders people already paid for stay on, for both of you. You each keep your own cooking day."}
          yes={answering ? "Say no" : invited ? "Take it back" : "Stop cooking together"} no="Go back" busy={busy}
          onYes={() => void run(() => togetherService.end(item.id), "We couldn't save that. Try again.")} onNo={stop}
        />
      </SetupScreen>
    );
  }
  return (
    <SetupScreen
      title={other} subtitle={shortDay(item.date)} onBack={back} busy={busy} error={error}
      action={answering ? "Accept invite" : opening ? "Open the page to buyers" : live ? "Share the page" : undefined}
      onAction={answering ? accept : opening ? () => void run(() => togetherService.open(item.id), "We couldn't open the page. Try again.") : share}
    >
      <Card>
        <Pill {...togetherLook(item)} />
        <Text style={styles.text}>{answering ? `${other} wants to cook together on ${shortDay(item.date)}. Look at the date, their menu and pickup before you accept.` : item.hosting ? `You invited ${other}${item.other.city ? `, ${item.other.city}` : ""}.` : `${other} invited you.`}</Text>
        {item.message ? <Text style={styles.text}>{`Message: ${item.message}`}</Text> : null}
      </Card>
      {active && item.status === "INVITED" && item.hosting ? <Notice tone="wait" title="Waiting for their answer">We tell you as soon as they say yes or no. Buyers don't see anything yet.</Notice> : null}
      {opening ? <Notice tone="info" title={`${other} said yes`}>Look at their menu below. The page opens once both cooking days are taking orders.</Notice> : null}
      {active && item.status === "ACCEPTED" && !item.hosting ? <Notice tone="wait" title={`${other} opens the page next`}>{item.yours?.status === "OPEN" ? "Your cooking day is taking orders, so you're ready." : "Open your own cooking day for orders so they can."}</Notice> : null}
      {item.status === "ENDED" ? <Notice tone="info" title={item.endedByYou ? "You stopped this" : `${other} stopped this`}>Your own cooking day hasn't changed. Orders people already paid for stay on unless you cancel them.</Notice> : null}

      {live || (item.orders > 0 && item.status !== "INVITED") ? (
        <Card>
          <Text style={styles.title}>Your sales from this page</Text>
          <Text style={styles.big}>{cash(item.salesInCents)}</Text>
          <Text style={styles.text}>{`${item.orders} ${item.orders === 1 ? "order" : "orders"}, ${item.portions} ${item.portions === 1 ? "portion" : "portions"}. Only your own dishes are counted.`}</Text>
          {live ? <KitchenButton line title={copied ? "Link copied" : "Copy link"} onPress={copy} /> : null}
          {live ? <LinkButton title="See the page" onPress={() => void WebBrowser.openBrowserAsync(item.shareUrl).catch(() => setError("We couldn't open this. Please try again."))} /> : null}
        </Card>
      ) : null}

      {item.theirs ? <Menu title={`Made by ${other}`} day={item.theirs} cash={cash} /> : null}
      {item.yours ? <Menu title="Made by you" day={item.yours} cash={cash} /> : null}
      {item.yours && active ? <LinkButton title="Change your cooking day" onPress={() => openDay(item.yours!.id)} /> : null}

      {answering ? (
        <>
          <FieldTitle>Your cooking day</FieldTitle>
          {days.length === 0 ? <Notice tone="info" title={`You have no free cooking day on ${shortDay(item.date)}`} action="Create a cooking day" onAction={() => router.push(`/(kitchen)/kitchen-day?date=${item.date}` as never)}>Choose your own dishes, times, collection and delivery. Then come back and accept.</Notice> : null}
          {days.map((day) => <ChoiceCard key={day.id} title={day.name ?? shortDay(day.date)} body={`${day.meals} ${day.meals === 1 ? "meal" : "meals"} · ${day.status === "OPEN" ? "Taking orders" : "Draft"}`} selected={dayId === day.id} onPress={() => { setError(null); setDayId(day.id); }} />)}
          <ChoiceCard multiple title="Each seller is paid for the items they make" body="Your buyers' money for your dishes goes to you. Theirs goes to them." selected={agree} onPress={() => { setError(null); setAgree(!agree); }} />
        </>
      ) : null}
      {active ? <LinkButton title={answering ? "Say no" : item.status === "INVITED" ? "Take this invite back" : "Stop cooking together"} onPress={() => { setError(null); setEnding(true); }} /> : null}
    </SetupScreen>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: "Manrope-Bold", fontSize: 17, color: "#282828" },
  big: { fontFamily: "Manrope-Bold", fontSize: 24, color: "#076B51" },
  text: { fontFamily: "Outfit-Regular", fontSize: 14, lineHeight: 20, color: "#4B5157" },
  name: { flexShrink: 1, fontFamily: "Manrope-Bold", fontSize: 15, color: "#282828" },
  meal: { paddingVertical: 6 },
  line: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
});
