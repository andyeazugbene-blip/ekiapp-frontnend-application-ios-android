/** Charging a tapped card, step by step. Kept apart from the screen so every ending can be tested. */

interface Failure { code?: unknown; message?: string }
interface Intent { status?: string }
export interface CardReader {
  allow: () => Promise<boolean>;
  start: () => Promise<{ error?: Failure }>;
  connect: () => Promise<{ error?: Failure }>;
  find: (secret: string) => Promise<{ error?: Failure; paymentIntent?: Intent }>;
  charge: (intent: Intent) => Promise<{ error?: Failure; paymentIntent?: Intent }>;
}

export type TapStep = "READY" | "TAP" | "CHECK";
/**
 * SENT: the card company answered, so wait for Eki to say Paid.
 * UNSURE: no clear answer. The same payment is looked up, never a new one made.
 */
export type TapEnd = { kind: "SENT" } | { kind: "UNSURE" } | { kind: "NO"; title: string; body: string };

const no = (title: string, body: string): TapEnd => ({ kind: "NO", title, body });
const codeOf = (error?: Failure): string => String(error?.code ?? "").toUpperCase();

function explain(code: string): TapEnd {
  if (code === "CANCELED") return no("No card was tapped", "Nothing was charged. Try again, or choose another way to pay.");
  if (code.startsWith("DECLINED")) return no("Card declined", "Nothing was charged. The buyer can tap another card, or pay another way.");
  if (code === "TAP_TO_PAY_NFC_DISABLED") return no("Turn on NFC", "Your phone's NFC is off. Turn it on in your phone's settings, then try again.");
  if (code === "LOCATION_SERVICES_DISABLED") return no("Turn on location", "Card payments need your phone's location on. Turn it on in settings, then try again.");
  if (code.startsWith("TAP_TO_PAY_UNSUPPORTED") || code === "UNSUPPORTED_SDK" || code === "TAP_TO_PAY_LIBRARY_NOT_INCLUDED") return no("This phone can't take cards", "It needs an iPhone XS or newer, or an Android 13 phone with NFC. Use a payment link instead.");
  if (code === "TAP_TO_PAY_INSECURE_ENVIRONMENT" || code === "TAP_TO_PAY_DEVICE_TAMPERED") return no("This phone isn't secure enough", "Turn off developer options and screen recording, then try again. Or use a payment link.");
  return no("The card reader didn't start", "Nothing was charged. Check your connection and try again, or use a payment link.");
}

export async function chargeTappedCard(reader: CardReader, secret: string, onStep: (step: TapStep) => void): Promise<TapEnd> {
  onStep("READY");
  try {
    if (!(await reader.allow())) return no("Let Eki use location", "Card payments need your phone's location. Allow it in your phone's settings, then try again.");
    const started = await reader.start();
    if (started.error) return explain(codeOf(started.error));
    const connected = await reader.connect();
    if (connected.error && codeOf(connected.error) !== "ALREADY_CONNECTED_TO_READER") return explain(codeOf(connected.error));
    const found = await reader.find(secret);
    // An earlier try may have gone through after all.
    if (found.paymentIntent?.status === "succeeded") return { kind: "SENT" };
    if (found.error || !found.paymentIntent) return explain("");
    onStep("TAP");
    const charged = await reader.charge(found.paymentIntent);
    onStep("CHECK");
    if (!charged.error) return { kind: "SENT" };
    const code = codeOf(charged.error);
    // Only a clear "no" is told as one. After a lost connection the card may have been charged.
    return code === "CANCELED" || code.startsWith("DECLINED") || code.startsWith("TAP_TO_PAY") ? explain(code) : { kind: "UNSURE" };
  } catch {
    onStep("CHECK");
    return { kind: "UNSURE" };
  }
}
