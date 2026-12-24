import React, { useState } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";

import { kitchenToolsService, reasonOf, type BuyerAction, type FoodProblem } from "../../services/kitchenToolsService";
import type { Order } from "../../types/order";
import { Card } from "./KitchenInputs";
import { AskFirst, KitchenButton } from "./KitchenRows";
import { Chips, ErrorText, Heading, LinkButton, Notice, TextField } from "./SetupUI";

type Asking = "RECEIVED" | "REFUND_ME" | "PROBLEM" | null;
const PROBLEMS = [
  { value: "NOT_RECEIVED", label: "I didn't get my food" },
  { value: "WRONG_ITEM", label: "Wrong or missing" },
  { value: "ILLNESS", label: "It made someone ill" },
  { value: "ALLERGY", label: "An allergen wasn't listed" },
  { value: "FOREIGN_OBJECT", label: "Something in the food" },
  { value: "UNDERCOOKED", label: "Not cooked or kept cold properly" },
];

/** The buyer's side of a food order: their code, "I'm outside now", a new date to answer, and problems. */
export function BuyerHandover({ order, onChanged }: { order: Order; onChanged: () => Promise<void> }) {
  const [asking, setAsking] = useState<Asking>(null);
  const [about, setAbout] = useState("");
  const [mealId, setMealId] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const { handover, dateChange } = order;
  if (!handover) return null;

  const directions = handover.kind === "COLLECTION" && handover.address && !handover.done ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(handover.address)}` : null;
  const send = async (input: BuyerAction, done: string) => {
    setBusy(true);
    setError(null);
    setSaid(null);
    try {
      await kitchenToolsService.buyerAction(order.id, input);
      setAsking(null);
      await onChanged();
      setSaid(done);
    } catch (err) {
      setError(reasonOf(err, "That didn't work. Try again."));
    } finally {
      setBusy(false);
    }
  };
  const report = () => {
    if (!about) return setError("Choose what happened.");
    if (description.trim().length < 5) return setError("Tell us a little more about what happened.");
    const safety = about !== "NOT_RECEIVED" && about !== "WRONG_ITEM";
    void send(
      { action: "PROBLEM", problem: { about: safety ? "FOOD_SAFETY" : (about as "NOT_RECEIVED" | "WRONG_ITEM"), kind: safety ? (about as FoodProblem) : undefined, mealId: mealId || undefined, description: description.trim() } },
      "We have your report. We'll be in touch.",
    );
  };

  return (
    <View style={styles.stack}>
      {said ? <Notice tone="good">{said}</Notice> : null}
      {dateChange ? (
        <Card>
          <Heading>The cook needs to change your date</Heading>
          <Text style={styles.strong}>{dateChange.newWhen}</Text>
          {dateChange.message ? <Text style={styles.text}>{`From the cook: ${dateChange.message}`}</Text> : null}
          <Text style={styles.text}>{`If you don't answer by ${new Date(dateChange.answerBy).toLocaleString(undefined, { weekday: "long", hour: "2-digit", minute: "2-digit" })}, you get all your money back.`}</Text>
          {error && asking !== "PROBLEM" ? <ErrorText>{error}</ErrorText> : null}
          {asking === "REFUND_ME" ? (
            <AskFirst question="Cancel this order?" body="You get all your money back." yes="Cancel and refund me" busy={busy} onYes={() => void send({ action: "REFUND_ME" }, "Your refund is on its way.")} onNo={() => setAsking(null)} />
          ) : (
            <>
              <KitchenButton title="Yes, new date is fine" busy={busy} onPress={() => void send({ action: "ACCEPT_DATE" }, "New date saved.")} />
              <KitchenButton line title="No, refund me" disabled={busy} onPress={() => setAsking("REFUND_ME")} />
            </>
          )}
        </Card>
      ) : null}
      {handover.missedAt && !handover.done ? <Notice tone="wait" title="The cook didn't see you">Your food was ready and the collection time has ended. Message the cook to arrange another time. If this is wrong, tell us below.</Notice> : null}

      {handover.code ? (
        <Card>
          <Heading>{handover.kind === "COLLECTION" ? "Show this code when you collect" : "Show this code when your food comes"}</Heading>
          <Text style={styles.code} accessibilityLabel={`Code ${handover.code.split("").join(" ")}`}>{handover.code}</Text>
          <Text style={styles.text}>Show it when you get your food, not before. It tells us you have it, so the cook can be paid.</Text>
          {error && !dateChange && asking !== "PROBLEM" ? <ErrorText>{error}</ErrorText> : null}
          {asking === "RECEIVED" ? (
            <AskFirst question="Do you have your food?" body="The cook is paid straight away." yes="Yes, I have it" busy={busy} onYes={() => void send({ action: "RECEIVED" }, "Enjoy your meal.")} onNo={() => setAsking(null)} />
          ) : (
            <>
              {handover.canArrive ? <KitchenButton title="I'm outside now" busy={busy} onPress={() => void send({ action: "ARRIVED" }, "We told the cook you're outside.")} /> : null}
              {handover.canReceive ? <KitchenButton line title="I've got my food" disabled={busy} onPress={() => { setAsking("RECEIVED"); setError(null); }} /> : null}
              {directions ? <LinkButton title="Get directions" onPress={() => void Linking.openURL(directions).catch(() => setError("We couldn't open your map. Copy the address instead."))} /> : null}
            </>
          )}
        </Card>
      ) : null}

      {handover.parcel && !handover.done && order.status !== "disputed" && order.status !== "cancelled" && order.status !== "refunded" ? (
        <Card>
          <Heading>{handover.parcel.outcome === "SEND_AGAIN" ? "A new parcel is coming" : handover.parcel.outcome === "WAIT" ? "Your parcel is late" : "Your parcel"}</Heading>
          <Text style={styles.text}>{handover.parcel.outcome === "SEND_AGAIN" ? "Something went wrong with the first one. The kitchen is sending another, and you don't pay anything more." : `${handover.when}. ${handover.parcel.carrier}${handover.parcel.tracking ? `, tracking number ${handover.parcel.tracking}` : ""}.`}</Text>
          <Text style={styles.text}>Put it in the fridge or freezer as soon as it comes. If it's warm or damaged, don't eat it. Tell us below.</Text>
          {error && !dateChange && asking !== "PROBLEM" ? <ErrorText>{error}</ErrorText> : null}
          {asking === "RECEIVED" ? (
            <AskFirst question="Do you have your food?" body="The cook is paid straight away." yes="Yes, I have it" busy={busy} onYes={() => void send({ action: "RECEIVED" }, "Enjoy your meal.")} onNo={() => setAsking(null)} />
          ) : handover.canReceive ? <KitchenButton title="I've got my food" disabled={busy} onPress={() => { setAsking("RECEIVED"); setError(null); }} /> : null}
        </Card>
      ) : null}

      {(handover.code || handover.done || handover.parcel) && order.status !== "disputed" ? (
        asking === "PROBLEM" ? (
          <Card>
            <Heading>What happened?</Heading>
            <Chips label="What happened" options={PROBLEMS} selected={about ? [about] : []} onToggle={(value) => { setAbout(value); setError(null); }} />
            {order.items.length > 1 ? <Chips label="Which meal" options={[{ value: "", label: "All of it" }, ...order.items.map((item) => ({ value: item.product.id, label: item.product.name }))]} selected={[mealId]} onToggle={setMealId} /> : null}
            <TextField label="Tell us more" value={description} onChange={setDescription} multiline maxLength={2000} />
            <Text style={styles.text}>If someone is seriously ill, call your local emergency number first.</Text>
            {error ? <ErrorText>{error}</ErrorText> : null}
            <KitchenButton title="Send to Eki" busy={busy} onPress={report} />
            <KitchenButton line title="Close" disabled={busy} onPress={() => { setAsking(null); setError(null); }} />
          </Card>
        ) : (
          <LinkButton title="Something is wrong with this order" onPress={() => { setAsking("PROBLEM"); setError(null); setSaid(null); }} />
        )
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 12, marginBottom: 16 },
  code: { color: "#076B51", fontFamily: "Manrope-ExtraBold", fontSize: 40, letterSpacing: 10 },
  strong: { color: "#282828", fontFamily: "Manrope-Bold", fontSize: 16 },
  text: { color: "#4B5157", fontFamily: "Outfit-Regular", fontSize: 14, lineHeight: 20 },
});
