import React, { useCallback, useEffect, useState } from "react";
import { Share, StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import QRCode from "react-native-qrcode-svg";

import { Card } from "../../components/home-cook/KitchenInputs";
import { KitchenButton, Row, Stepper } from "../../components/home-cook/KitchenRows";
import { MealLinePicker, lineTitle, lineTotal, type MealLine } from "../../components/home-cook/MealLinePicker";
import { TapCard, canTapCards } from "../../components/home-cook/TapCard";
import { ChoiceCard, ErrorText, Heading, Hint, LinkButton, Notice, SetupScreen } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { useVisiblePolling } from "../../hooks/useVisiblePolling";
import { money, newId, type Meal } from "../../services/kitchenService";
import { reasonOf } from "../../services/kitchenToolsService";
import { asMeal, stallService, type SalePayment, type Stall, type StallMeal, type StallSale, type TapState } from "../../services/stallService";
import { classifyFailure } from "../../utils/disputeHelpers";
import { isOffline, keepSale, loadStall, waitingSales } from "../../utils/stallSales";

const TITLE = "Add a sale";
const newKey = () => `${Date.now().toString(36)}-${newId()}-${newId()}`.padEnd(20, "0");

/** U07 "Add a sale": choose the food, then take a payment on Eki or write down cash. */
export default function KitchenStallSaleScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string; saleId?: string }>();
  const id = params.id ?? "";
  const [stall, setStall] = useState<Stall | null>(null);
  const [offline, setOffline] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [lines, setLines] = useState<MealLine[]>([]);
  const [picking, setPicking] = useState<Meal | null>(null);
  const [payment, setPayment] = useState<SalePayment | null>(null);
  const [saleKey, setSaleKey] = useState(newKey);
  const [link, setLink] = useState<StallSale | null>(null);
  const [tapSale, setTapSale] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [tapPlace, setTapPlace] = useState<TapState | null>(null);
  // Told once that the count disagrees; a second tap saves the cash anyway.
  const [over, setOver] = useState(false);

  const load = useCallback(async () => {
    try {
      const next = await loadStall(id);
      setStall(next.stall);
      setOffline(next.offline);
      setFailure(null);
      if (params.saleId) setLink(await stallService.sale(id, params.saleId));
    } catch (err) {
      setFailure(err);
    }
  }, [id, params.saleId]);
  // "Paid" is only ever shown from the server's own answer.
  const linkId = link?.id;
  const check = useCallback(async () => { if (linkId) { const next = await stallService.sale(id, linkId); setLink((now) => ({ ...next, tapSecret: now?.tapSecret })); } }, [id, linkId]);
  useFocusEffect(useCallback(() => void load(), [load]));
  const waiting = link?.state === "LINK_WAITING" || link?.state === "TAP_WAITING";
  useVisiblePolling(check, link?.state === "TAP_WAITING" ? 2_000 : 4_000, waiting);
  // Only phones that can read a card ask, and "not here" simply hides the choice.
  const canAskTap = canTapCards() && stall?.phase === "OPEN" && !offline;
  useEffect(() => {
    if (!canAskTap) return;
    let current = true;
    stallService.tapState(id).then((next) => { if (current) setTapPlace(next); }).catch(() => undefined);
    return () => { current = false; };
  }, [canAskTap, id]);
  const tapKey = useCallback(async () => (await stallService.tapKey(id)).secret, [id]);

  const back = () => (router.canGoBack() ? router.back() : router.replace(`/(kitchen)/kitchen-stall?id=${encodeURIComponent(id)}` as never));
  if (!stall && failure) return <SetupScreen title={TITLE} onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!stall) return <SetupScreen title={TITLE} onBack={back}><LoadingState label="Loading..." /></SetupScreen>;

  const cash = (cents: number) => money(cents, stall.currency);
  const total = lines.reduce((sum, line) => sum + lineTotal(line), 0);
  const inSale = (mealId: string) => lines.reduce((sum, line) => sum + (line.meal.id === mealId ? line.quantity : 0), 0);
  const edit = (next: MealLine[]) => { setLines(next); setError(null); setOver(false); setSaved(null); setSaleKey(newKey()); };
  const add = (line: MealLine) => {
    const same = lines.findIndex((entry) => entry.meal.id === line.meal.id && entry.sizeId === line.sizeId && [...entry.optionIds].sort().join() === [...line.optionIds].sort().join());
    edit(same < 0 ? [...lines, line] : lines.map((entry, index) => (index === same ? { ...entry, quantity: entry.quantity + line.quantity } : entry)));
  };
  const tap = (meal: StallMeal) => {
    const full = asMeal(meal, stall.currency);
    if (meal.sizes.length === 1 && meal.groups.length === 0) add({ meal: full, sizeId: meal.sizes[0].id, optionIds: [], quantity: 1, note: "" });
    else setPicking(full);
  };
  const again = () => { setLink(null); setTapSale(false); setPayment(null); setLines([]); setOver(false); setError(null); setSaleKey(newKey()); if (params.saleId) router.setParams({ saleId: "" }); };

  if (picking) return <MealLinePicker meals={[]} start={picking} currency={stall.currency} title={TITLE} onDone={(line) => { setPicking(null); add(line); }} onBack={() => setPicking(null)} />;
  if (link && tapSale) {
    const paid = link.state === "PAID_ON_EKI";
    const giveUp = async () => {
      setBusy(true);
      setError(null);
      try { await stallService.removeSale(id, link.id); again(); await load(); } catch (err) { setError(reasonOf(err, "We couldn't cancel this. Check your connection.")); } finally { setBusy(false); }
    };
    return (
      <SetupScreen key="tap" title={paid ? "Paid" : "Tap to pay"} subtitle={cash(link.totalInCents)} onBack={back} action={paid || !waiting ? "Add another sale" : undefined} onAction={again} error={error}>
        {paid ? <Notice tone="good" title={`${cash(link.totalInCents)} paid on Eki`}>Hand over the food. The money is in your Eki balance.</Notice>
          : !waiting ? <Notice tone="bad" title="This payment ended">Nobody was charged.</Notice>
            : link.tapSecret && tapPlace?.available ? <TapCard key={link.id} secret={link.tapSecret} locationId={tapPlace.locationId} storeName={tapPlace.storeName} getKey={tapKey} /> : null}
        {waiting ? <LinkButton title={busy ? "Cancelling..." : "Cancel and pay another way"} onPress={() => { if (!busy) void giveUp(); }} /> : null}
        <Hint>{link.items.join(", ")}</Hint>
      </SetupScreen>
    );
  }
  if (link) {
    const paid = link.state === "PAID_ON_EKI";
    const ended = !paid && link.state !== "LINK_WAITING";
    return (
      <SetupScreen key="link" title={paid ? "Paid" : "Scan to pay"} subtitle={cash(link.totalInCents)} onBack={back} action={paid || ended ? "Add another sale" : undefined} onAction={again}>
        {paid ? <Notice tone="good" title={`${cash(link.totalInCents)} paid on Eki`}>The buyer now has a 4-digit code. Open their order in your stall and enter it when you hand over the food.</Notice> : ended ? <Notice tone="bad" title="This payment ended">Nobody paid. Add the sale again to get a new code.</Notice> : (
          <>
            <Card>
              {link.payUrl ? <View style={styles.code} accessible accessibilityRole="image" accessibilityLabel="QR code for this payment"><QRCode value={link.payUrl} size={240} /></View> : null}
              <Text style={styles.center}>The buyer scans this and pays on their phone, by card, Apple Pay or Google Pay.</Text>
            </Card>
            <Notice tone="wait" title="Waiting for payment">Don't hand over the food until this screen says Paid. The code works for 30 minutes.</Notice>
            {link.payUrl ? <KitchenButton line title="Send payment link" onPress={() => void Share.share({ message: `Pay ${cash(link.totalInCents)} for your food: ${link.payUrl}` }).catch(() => undefined)} /> : null}
          </>
        )}
        <Hint>{link.items.join(", ")}</Hint>
      </SetupScreen>
    );
  }

  const canLink = stall.phase === "OPEN" || (stall.date === stall.today && (stall.phase === "WAITING" || stall.phase === "PREORDER"));
  const save = async () => {
    if (lines.length === 0) return setError("Tap a meal to add it.");
    if (!payment) return setError("Choose how the buyer pays.");
    setBusy(true);
    setError(null);
    const sale = { clientKey: saleKey, payment, items: lines.map((line) => ({ mealId: line.meal.id, sizeId: line.sizeId, optionIds: line.optionIds, quantity: line.quantity })), soldAt: new Date().toISOString() };
    try {
      const done = await stallService.addSale(stall.id, { ...sale, goOver: over });
      if (payment === "LINK" || payment === "TAP") { setLink(done); setTapSale(payment === "TAP"); }
      else { again(); setSaved(`${cash(total)} saved.`); }
      await load();
    } catch (err) {
      if (isOffline(err) && payment !== "LINK" && payment !== "TAP") {
        try {
          await keepSale(stall.id, { sale, label: lines.map(lineTitle), totalInCents: total });
          const waiting = await waitingSales(stall.id);
          again();
          setOffline(true);
          setSaved(`${cash(total)} saved on this phone. ${waiting.length} waiting for connection.`);
        } catch {
          setError("This phone couldn't save the sale. Write it down, and add it when you're online.");
        }
      } else if (isOffline(err)) {
        setError("A payment on Eki needs a connection. Take cash instead, or try again.");
      } else if ((err as { code?: string }).code === "NOT_ENOUGH_LEFT" && payment !== "LINK" && payment !== "TAP") {
        setOver(true);
        setError(`${reasonOf(err, "")} If you already took the money, tap again to save it anyway.`);
      } else {
        setError(reasonOf(err, "We couldn't save this sale. Try again."));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <SetupScreen title={TITLE} subtitle={stall.name} onBack={back} action={lines.length === 0 ? undefined : payment === "LINK" || payment === "TAP" ? `Take payment, ${cash(total)}` : over ? "Save it anyway" : `Save sale, ${cash(total)}`} onAction={() => void save()} busy={busy} error={error}>
      {saved ? <Notice tone="good" title={saved}>Add the next one.</Notice> : null}
      {offline ? <Notice tone="wait" title="You're offline">You can write down cash sales. Payments on Eki need a connection.</Notice> : null}
      {lines.length === 0 && error ? <ErrorText>{error}</ErrorText> : null}
      <Heading>What did they buy?</Heading>
      {stall.meals.map((meal) => {
        const left = meal.left - inSale(meal.mealId);
        return <Row key={meal.mealId} icon="add-circle-outline" title={meal.title} lines={[left > 0 ? `${left} left` : "None left in your count"]} right={cash(Math.min(...meal.sizes.map((size) => size.priceInCents)))} onPress={() => tap(meal)} />;
      })}
      {lines.length > 0 ? (
        <>
          <Heading>{`Total ${cash(total)}`}</Heading>
          {lines.map((line, index) => (
            <Card key={`${line.meal.id}-${line.sizeId}-${line.optionIds.join()}`}>
              <Stepper label={lineTitle({ ...line, quantity: 1 }).replace(/^1 × /, "")} value={line.quantity} onChange={(quantity) => edit(quantity === 0 ? lines.filter((_, at) => at !== index) : lines.map((entry, at) => (at === index ? { ...entry, quantity } : entry)))} />
            </Card>
          ))}
          <LinkButton title="Clear" onPress={() => edit([])} />
          <Heading>How do they pay?</Heading>
          {canAskTap && tapPlace?.available ? <ChoiceCard title="Tap card on this phone" body="They tap their card, phone or watch on your phone. It goes to your Eki balance." selected={payment === "TAP"} onPress={() => { setPayment("TAP"); setError(null); setOver(false); }} /> : null}
          {canLink ? <ChoiceCard title="Card on their phone" body="They scan a code and pay on Eki. It goes to your Eki balance." selected={payment === "LINK"} onPress={() => { setPayment("LINK"); setError(null); setOver(false); }} /> : null}
          <ChoiceCard title="Cash" body="You have the money already. We only keep the count." selected={payment === "CASH"} onPress={() => { setPayment("CASH"); setError(null); }} />
          <ChoiceCard title="Your own card machine" body="Paid outside Eki. We only keep the count." selected={payment === "OTHER_CARD"} onPress={() => { setPayment("OTHER_CARD"); setError(null); }} />
        </>
      ) : null}
    </SetupScreen>
  );
}

const styles = StyleSheet.create({
  code: { alignItems: "center", paddingVertical: 12 },
  center: { textAlign: "center", color: "#4B5157", fontFamily: "Outfit-Regular", fontSize: 15, lineHeight: 21 },
});
