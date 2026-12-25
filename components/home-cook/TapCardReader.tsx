import React, { useCallback, useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import { StripeTerminalProvider, requestNeededAndroidPermissions, useStripeTerminal } from "@stripe/stripe-terminal-react-native";

import { chargeTappedCard, type TapEnd, type TapStep } from "../../utils/tapCardFlow";
import { KitchenButton } from "./KitchenRows";
import { Notice } from "./SetupUI";

export interface TapCardProps {
  secret: string;
  locationId: string;
  storeName: string;
  /** A new short-lived key from Eki each time the card service asks. */
  getKey: () => Promise<string>;
}

/** Loaded only where the phone has the card part of the app. See TapCard. */
export default function TapCardReader(props: TapCardProps) {
  return (
    <StripeTerminalProvider tokenProvider={props.getKey} localeConfig={{ type: "cardLanguagePreferenceIfAvailable" }}>
      <Tap {...props} />
    </StripeTerminalProvider>
  );
}

const STEPS: Record<TapStep, [title: string, body: string]> = {
  READY: ["Getting ready", "This takes a few seconds the first time."],
  TAP: ["Ask the buyer to tap", "They hold their card, phone or watch to the back of your phone, near the top."],
  CHECK: ["Checking the payment", "Don't hand over the food yet."],
};

function Tap({ secret, locationId, storeName }: TapCardProps) {
  const { initialize, easyConnect, retrievePaymentIntent, processPaymentIntent } = useStripeTerminal();
  const [step, setStep] = useState<TapStep>("READY");
  const [end, setEnd] = useState<TapEnd | null>(null);
  const running = useRef(false);

  const go = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    setEnd(null);
    try {
      setEnd(await chargeTappedCard({
        allow: async () => Platform.OS !== "android" || !(await requestNeededAndroidPermissions({ accessFineLocation: { title: "Location", message: "Card payments need your phone's location, to keep them safe.", buttonPositive: "Continue" } })).error,
        start: () => initialize(),
        connect: () => easyConnect({ discoveryMethod: "tapToPay", locationId, merchantDisplayName: storeName, simulated: __DEV__ }),
        find: (key) => retrievePaymentIntent(key),
        charge: (paymentIntent) => processPaymentIntent({ paymentIntent: paymentIntent as Parameters<typeof processPaymentIntent>[0]["paymentIntent"] }),
      }, secret, setStep));
    } finally {
      running.current = false;
    }
  }, [initialize, easyConnect, retrievePaymentIntent, processPaymentIntent, locationId, storeName, secret]);
  const first = useRef(go);
  useEffect(() => void first.current(), []);

  if (end?.kind === "NO") return <><Notice tone="bad" title={end.title}>{end.body}</Notice><KitchenButton title="Try again" onPress={() => void go()} /></>;
  if (end?.kind === "UNSURE") return <><Notice tone="wait" title="We're not sure yet">The connection dropped while we were charging the card. This screen says Paid if it went through. Trying again can't charge them twice.</Notice><KitchenButton title="Try again" line onPress={() => void go()} /></>;
  const [title, body] = STEPS[end ? "CHECK" : step];
  return <Notice tone="wait" title={title}>{body}</Notice>;
}
