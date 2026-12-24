import React, { useCallback, useState } from "react";
import { Share, StyleSheet, Text } from "react-native";
import * as Clipboard from "expo-clipboard";
import { useFocusEffect, useRouter } from "expo-router";

import { Card } from "../../components/home-cook/KitchenInputs";
import { AskFirst, KitchenButton, Row } from "../../components/home-cook/KitchenRows";
import { ErrorText, Heading, Hint, LinkButton, Notice, SetupScreen } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { ApiRequestError } from "../../services/api";
import { reasonOf } from "../../services/kitchenToolsService";
import { supplierService, type CookCustomer, type SupplierHome } from "../../services/supplierService";
import { classifyFailure } from "../../utils/disputeHelpers";
import { goBackOrReplace } from "../../utils/navigation";

const TITLE = "Cooks who buy from you";
const about = (cook: CookCustomer) => [cook.city, cook.orders > 0 ? `${cook.orders} ${cook.orders === 1 ? "order" : "orders"} from you` : "No orders yet"].filter(Boolean).join(" · ");

/** Handbook CX03 and CX06: invite cooks, and say who gets trade prices. */
export default function CookCustomersScreen() {
  const router = useRouter();
  const [data, setData] = useState<SupplierHome | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [ask, setAsk] = useState<string | null>(null);
  const load = useCallback(() => { supplierService.home().then((next) => { setData(next); setFailure(null); }).catch((err) => setFailure((old: unknown) => old ?? err)); }, []);
  useFocusEffect(load);

  const back = () => goBackOrReplace(router, "/(vendor)/grow-sales" as never);
  if (!data && failure instanceof ApiRequestError && (failure.code === "FOODSTUFFS_NEEDED" || failure.code === "HOME_COOK_OFF")) return <SetupScreen title={TITLE} onBack={back}><Notice tone="info" title={failure.code === "FOODSTUFFS_NEEDED" ? "This is for sellers of foodstuffs" : "Not switched on yet"}>{failure.code === "FOODSTUFFS_NEEDED" ? "Add foodstuffs to your store to use it." : "Eki hasn't switched this on yet."}</Notice></SetupScreen>;
  if (!data) return <SetupScreen title={TITLE} onBack={back}>{failure ? <FailureState failure={classifyFailure(failure)} onRetry={() => { setFailure(null); load(); }} /> : <LoadingState label="Loading..." />}</SetupScreen>;

  const run = async (key: string, work: () => Promise<void>) => {
    setBusy(key);
    setError(null);
    setNote(null);
    try { await work(); setAsk(null); } catch (err) { setError(reasonOf(err, "We couldn't save that. Try again.")); } finally { setBusy(null); }
  };
  const decide = (cook: CookCustomer, action: "APPROVE" | "DECLINE" | "END", done: string) => void run(cook.id, async () => { setData(await supplierService.decide(cook.id, action)); setNote(done); });
  const share = () => {
    const message = `Run your cooking days on Eki and reorder from me in one tap. Free to start: ${data.link}`;
    Share.share({ message }).catch(() => Clipboard.setStringAsync(data.link).then(() => setNote("Link copied."), () => setError("We couldn't share your link. Try again.")));
  };
  const setPrices = () => router.push("/(vendor)/trade-prices" as never);

  return (
    <SetupScreen title={TITLE} subtitle="Trade prices and your supplier link" onBack={back}>
      {error ? <ErrorText>{error}</ErrorText> : null}
      {note ? <Notice tone="good" title={note} /> : null}
      {data.requests.map((cook) => (
        <Card key={cook.id}>
          <Text style={styles.name}>{`${cook.kitchen} asked for trade prices`}</Text>
          <Hint>{about(cook)}</Hint>
          <KitchenButton title="Approve" busy={busy === cook.id} disabled={busy !== null} onPress={() => decide(cook, "APPROVE", `${cook.kitchen} now sees your trade prices.`)} />
          <KitchenButton line title="Decline" disabled={busy !== null} onPress={() => decide(cook, "DECLINE", `We told ${cook.kitchen}. They can still order at the usual prices.`)} />
        </Card>
      ))}
      {data.prices === 0 && data.cooks.length + data.requests.length > 0 ? <Notice tone="wait" title="You haven't set any trade prices yet" action="Set trade prices" onAction={setPrices}>Cooks you approve pay your usual prices until you do.</Notice> : null}

      <Card>
        <Text style={styles.name}>Invite the cooks who buy from you</Text>
        <Hint>They can run their cooking days on Eki and reorder from you in one tap.</Hint>
        <KitchenButton title="Share my supplier link" onPress={share} />
        {ask === "link" ? <AskFirst question="Make a new link?" body="The link you shared before stops working. Cooks who already joined stay." yes="Make a new link" busy={busy === "link"} onYes={() => void run("link", async () => { const next = await supplierService.newLink(); setData({ ...data, ...next }); setNote("Your new link is ready to share."); })} onNo={() => setAsk(null)} /> : <LinkButton title="Make a new link" onPress={() => setAsk("link")} />}
      </Card>
      <Row icon="pricetag-outline" title="Set trade prices" lines={["Only cooks you approve see these.", data.prices > 0 ? `${data.prices} ${data.prices === 1 ? "price" : "prices"} set` : null]} onPress={setPrices} />

      {data.cooks.length > 0 ? <Heading>They see your trade prices</Heading> : null}
      {data.cooks.map((cook) => (ask === cook.id
        ? <AskFirst key={cook.id} question={`Stop trade prices for ${cook.kitchen}?`} body="New orders use your usual prices. Orders already placed don't change." yes="Stop trade prices" busy={busy === cook.id} onYes={() => decide(cook, "END", `${cook.kitchen} now pays your usual prices.`)} onNo={() => setAsk(null)} />
        : <Row key={cook.id} icon="restaurant-outline" title={cook.kitchen} lines={[about(cook)]} onPress={() => setAsk(cook.id)} />))}
      {data.joined.length > 0 ? <Heading>Joined from your link</Heading> : null}
      {data.joined.map((cook) => (ask === cook.id
        ? <AskFirst key={cook.id} question={`Give ${cook.kitchen} trade prices?`} yes="Approve" busy={busy === cook.id} onYes={() => decide(cook, "APPROVE", `${cook.kitchen} now sees your trade prices.`)} onNo={() => setAsk(null)} />
        : <Row key={cook.id} icon="restaurant-outline" title={cook.kitchen} lines={[about(cook)]} pill={{ text: "Pays usual prices", tone: "plain" }} onPress={() => setAsk(cook.id)} />))}
    </SetupScreen>
  );
}

const styles = StyleSheet.create({ name: { color: "#1F2A26", fontFamily: "Manrope-Bold", fontSize: 16 } });
