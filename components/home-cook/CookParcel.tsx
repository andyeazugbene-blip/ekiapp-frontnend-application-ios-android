import React, { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";

import { courierService, type ParcelProblem } from "../../services/courierService";
import { reasonOf } from "../../services/kitchenToolsService";
import type { Order } from "../../types/order";
import { Card, Tick } from "./KitchenInputs";
import { AskFirst, KitchenButton } from "./KitchenRows";
import { Chips, ErrorText, Heading, LinkButton, Notice, TextField } from "./SetupUI";

const PROBLEMS: { value: ParcelProblem; label: string }[] = [
  { value: "LATE", label: "It's late" },
  { value: "LOST", label: "It's lost" },
  { value: "DAMAGED", label: "It was damaged" },
  { value: "WARM", label: "The food got warm" },
  { value: "RETURNED", label: "It came back" },
];
type Next = "WAIT" | "SEND_AGAIN" | "REFUND";

/** The cook's side of a courier order: send it with a tracking number, and put it right when it goes wrong. */
export function CookParcel({ order, onChanged }: { order: Order; onChanged: () => Promise<void> }) {
  const router = useRouter();
  const parcel = order.handover?.parcel ?? null;
  const [carrier, setCarrier] = useState(parcel?.carrier ?? order.handover?.carrier ?? "");
  const [tracking, setTracking] = useState("");
  const [temperature, setTemperature] = useState("");
  const [cold, setCold] = useState(false);
  const [open, setOpen] = useState(false);
  const [problem, setProblem] = useState<ParcelProblem | null>(null);
  const [note, setNote] = useState("");
  const [asking, setAsking] = useState<Next | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
      setOpen(false);
      setAsking(null);
      setCold(false);
      setTracking("");
      await onChanged();
    } catch (err) {
      setError(reasonOf(err, "That didn't work. Try again."));
    } finally {
      setBusy(false);
    }
  };
  const again = parcel?.outcome === "SEND_AGAIN";
  const send = () => {
    if (!carrier.trim()) return setError("Add the courier's name.");
    if (!cold) return setError("Tick that the food was cold when you packed it.");
    const degrees = temperature.trim() ? Number(temperature.trim().replace(",", ".")) : null;
    if (degrees !== null && !Number.isFinite(degrees)) return setError("Check the temperature.");
    void run(() => courierService.send(order.id, { carrier: carrier.trim(), tracking: tracking.trim() || null, packedCold: cold, packedTemp: degrees }));
  };
  const settle = (next: Next) => problem && void run(() => courierService.problem(order.id, { problem, note: note.trim() || null, next }));

  if (!parcel || again) {
    return (
      <Card>
        <Heading>{again ? "Send the new parcel" : "Send the parcel"}</Heading>
        <Text style={styles.text}>{again ? "The buyer is waiting for it and pays nothing more." : `${order.handover?.when ?? ""}. We tell the buyer when you mark it as sent.`}</Text>
        <TextField label="Courier" value={carrier} onChange={setCarrier} placeholder="DPD" maxLength={60} />
        <TextField label="Tracking number (optional)" value={tracking} onChange={setTracking} autoCapitalize="characters" maxLength={60} />
        <TextField label="Food temperature when packed, °C (optional)" value={temperature} onChange={setTemperature} keyboardType="numbers-and-punctuation" placeholder="-18" maxLength={6} />
        <Tick label="The food was cold when I packed it" on={cold} onChange={setCold} />
        {error ? <ErrorText>{error}</ErrorText> : null}
        <KitchenButton title="Mark as sent" busy={busy} onPress={send} />
        {again
          ? <LinkButton title="Refund the buyer instead" onPress={() => { setProblem("LOST"); setAsking("REFUND"); }} />
          : <LinkButton title="I can't send this order" onPress={() => router.push(`/(kitchen)/kitchen-change?orderId=${encodeURIComponent(order.id)}` as never)} />}
        {again && asking === "REFUND" ? <AskFirst question="Give the buyer all their money back?" body="You can't undo this." yes="Refund the buyer" busy={busy} onYes={() => settle("REFUND")} onNo={() => setAsking(null)} /> : null}
      </Card>
    );
  }

  return (
    <View style={styles.stack}>
      {parcel.outcome === "WAIT" ? <Notice tone="wait" title="Marked as late">If it doesn't turn up, send a new one or refund the buyer below.</Notice> : null}
      <Card>
        <Heading>On its way</Heading>
        <Text style={styles.text}>{`${parcel.carrier}${parcel.tracking ? `, tracking number ${parcel.tracking}` : ""}. You're paid when the buyer says it came, or 3 days after it should arrive if they report nothing.`}</Text>
        {!open ? <LinkButton title="Something went wrong" onPress={() => { setOpen(true); setError(null); }} /> : (
          <>
            <Chips label="What went wrong" options={PROBLEMS} selected={problem ? [problem] : []} onToggle={(value) => { setProblem(value as ParcelProblem); setAsking(null); setError(null); }} />
            <TextField label="What happened (optional)" value={note} onChange={setNote} maxLength={300} multiline hint="Only you and Eki see this." />
            {problem === "DAMAGED" || problem === "WARM" ? <Notice tone="bad" title="This food may not be safe">We tell the buyer not to eat it.</Notice> : null}
            {error ? <ErrorText>{error}</ErrorText> : null}
            {asking === "REFUND" ? (
              <AskFirst question="Give the buyer all their money back?" body="You can't undo this." yes="Refund the buyer" busy={busy} onYes={() => settle("REFUND")} onNo={() => setAsking(null)} />
            ) : (
              <>
                {problem === "LATE" ? <KitchenButton title="Tell the buyer it's late" busy={busy} onPress={() => settle("WAIT")} /> : null}
                <KitchenButton line={problem === "LATE"} title="Send a new parcel" disabled={!problem || busy} onPress={() => settle("SEND_AGAIN")} />
                <KitchenButton line title="Refund the buyer" disabled={!problem || busy} onPress={() => setAsking("REFUND")} />
                <LinkButton title="Close" onPress={() => setOpen(false)} />
              </>
            )}
          </>
        )}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 12 },
  text: { color: "#4B5157", fontFamily: "Outfit-Regular", fontSize: 14, lineHeight: 20 },
});
