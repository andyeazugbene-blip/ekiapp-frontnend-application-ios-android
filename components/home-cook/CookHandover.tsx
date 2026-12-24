import React, { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";

import { kitchenToolsService, reasonOf } from "../../services/kitchenToolsService";
import type { Order } from "../../types/order";
import { CookParcel } from "./CookParcel";
import { Card } from "./KitchenInputs";
import { AskFirst, KitchenButton } from "./KitchenRows";
import { ErrorText, Heading, LinkButton, Notice, TextField } from "./SetupUI";

type Step = "MAIN" | "NO_CODE" | "MISSED";

/** The cook's next step on a food order: accept it, mark it ready, then close it with the buyer's code. */
export function CookHandover({ order, onAccept, onChanged }: { order: Order; onAccept: () => Promise<void>; onChanged: () => Promise<void> }) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("MAIN");
  const [code, setCode] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const handover = order.handover;
  if (!handover) return null;

  const collecting = handover.kind === "COLLECTION";
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
      setStep("MAIN");
      setCode("");
      await onChanged();
    } catch (err) {
      setError(reasonOf(err, "That didn't work. Try again."));
    } finally {
      setBusy(false);
    }
  };
  const cantMake = <LinkButton title="I can't make this order" onPress={() => router.push(`/(kitchen)/kitchen-change?orderId=${encodeURIComponent(order.id)}` as never)} />;

  if (order.status === "disputed") return <Notice tone="wait" title="The buyer reported a problem">Eki is looking at it. Your payment for this order waits until that's settled.</Notice>;
  if (handover.done) {
    const waiting = handover.paidAfter && Date.parse(handover.paidAfter) > Date.now();
    return (
      <Notice tone="good" title={handover.kind === "COURIER" ? "Delivered" : "Handed over"}>
        {waiting ? `You'll be paid after ${new Date(handover.paidAfter!).toLocaleString(undefined, { weekday: "short", hour: "2-digit", minute: "2-digit" })}, unless the buyer reports a problem.` : "Your earnings are in your balance."}
      </Notice>
    );
  }
  if (order.status === "cancelled" || order.status === "refunded") return null;

  if (order.status === "pending" || order.status === "paid") {
    return (
      <Card>
        <Heading>New order</Heading>
        <Text style={styles.text}>{handover.kind === "COURIER" ? "Check the meals, notes and sending day, then accept." : "Check the meals, notes and time, then accept."}</Text>
        {error ? <ErrorText>{error}</ErrorText> : null}
        <KitchenButton title="Accept order" busy={busy} onPress={() => void run(onAccept)} />
        {cantMake}
      </Card>
    );
  }
  if (handover.kind === "COURIER") return <CookParcel order={order} onChanged={onChanged} />;
  if (!handover.ready) {
    return (
      <Card>
        <Heading>{collecting ? "Is the food ready?" : "Leaving with the food?"}</Heading>
        <Text style={styles.text}>{order.gift ? "We tell the person who paid. They let the other person know." : collecting ? "We tell the buyer to come at their time." : "We tell the buyer you're on your way."}</Text>
        {error ? <ErrorText>{error}</ErrorText> : null}
        <KitchenButton title={collecting ? "It's ready" : "I'm on my way"} busy={busy} onPress={() => void run(() => kitchenToolsService.ready(order.id))} />
        {cantMake}
      </Card>
    );
  }

  return (
    <View style={styles.stack}>
      {handover.arrivedAt ? <Notice tone="info" title={`${(order.gift?.recipientName ?? order.buyerName).split(" ")[0] || "The buyer"} is outside`}>{`Told us at ${new Date(handover.arrivedAt).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}.`}</Notice> : null}
      {handover.missedAt ? <Notice tone="wait" title="Marked as not collected">If the buyer comes later, enter their code as usual. If they report nothing, you're paid a day after you marked it.</Notice> : null}
      <Card>
        <Heading>Hand over the food</Heading>
        <Text style={styles.text}>{`Ask ${order.gift ? order.gift.recipientName : "the buyer"} for the 4-number code on their ${order.gift ? "gift" : "order"} page. You're paid straight away.`}</Text>
        <TextField label={order.gift ? "Their code" : "Buyer's code"} value={code} onChange={(value) => setCode(value.replace(/\D/g, "").slice(0, 4))} placeholder="1234" keyboardType="number-pad" maxLength={4} />
        {error && step === "MAIN" ? <ErrorText>{error}</ErrorText> : null}
        <KitchenButton title="Confirm" busy={busy && step === "MAIN"} disabled={code.length !== 4} onPress={() => void run(() => kitchenToolsService.handOver(order.id, { code }))} />

        {step === "NO_CODE" ? (
          <>
            <TextField label="What happened?" value={note} onChange={setNote} placeholder="Their phone was off" maxLength={300} />
            {error ? <ErrorText>{error}</ErrorText> : null}
            <AskFirst
              question="Finish without the code?"
              body="We ask the buyer if they got their food. You're paid after 24 hours if they report no problem."
              yes="They have their food"
              busy={busy}
              onYes={() => (note.trim() ? void run(() => kitchenToolsService.handOver(order.id, { withoutCode: true, note: note.trim() })) : setError("Tell us what happened."))}
              onNo={() => { setStep("MAIN"); setError(null); }}
            />
          </>
        ) : step === "MISSED" ? (
          <>
            {error ? <ErrorText>{error}</ErrorText> : null}
            <AskFirst
              question="The buyer didn't come?"
              body="We tell them now. Keep the food safe while they answer. You're paid after 24 hours if they report no problem."
              yes="Tell the buyer"
              busy={busy}
              onYes={() => void run(() => kitchenToolsService.missed(order.id))}
              onNo={() => { setStep("MAIN"); setError(null); }}
            />
          </>
        ) : (
          <>
            <LinkButton title="I don't have the code" onPress={() => { setStep("NO_CODE"); setError(null); }} />
            {collecting && !handover.missedAt ? <LinkButton title="The buyer didn't come" onPress={() => { setStep("MISSED"); setError(null); }} /> : null}
          </>
        )}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 12 },
  text: { color: "#5F6B66", fontFamily: "Outfit-Regular", fontSize: 14, lineHeight: 20 },
});
