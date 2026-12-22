import React, { useCallback, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";

import { AddButton, Card } from "../../components/home-cook/KitchenInputs";
import { AskFirst, KitchenButton, Row } from "../../components/home-cook/KitchenRows";
import { ErrorText, Hint, SetupScreen } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { paymentMethodLabel, regularDeliveriesService, type BuyerPaymentMethod } from "../../services/regularDeliveriesService";
import { isPaymentSheetAvailable, presentSetupIntent } from "../../services/stripePayment";
import { classifyFailure } from "../../utils/disputeHelpers";
import { goBackOrReplace } from "../../utils/navigation";

const TITLE = "Payment methods";

/** G02: cards kept for subscriptions and Community Buys. Eki stores only the brand and last four digits. */
export default function PaymentMethodsScreen() {
  const router = useRouter();
  const [items, setItems] = useState<BuyerPaymentMethod[] | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setFailure(null);
    try {
      setItems((await regularDeliveriesService.getPaymentSetup()).items);
    } catch (err) {
      setFailure(err);
    }
  }, []);
  useFocusEffect(useCallback(() => void load(), [load]));

  const leave = () => goBackOrReplace(router, "/(buyer)/profile" as never);
  if (failure) return <SetupScreen title={TITLE} onBack={leave}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!items) return <SetupScreen title={TITLE} onBack={leave}><LoadingState label="Loading..." /></SetupScreen>;

  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await work();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "That didn't work. Try again.");
    } finally {
      setBusy(false);
    }
  };
  const add = () => run(async () => {
    if (!isPaymentSheetAvailable()) throw new Error("Cards are added in the Eki app on your phone.");
    const { clientSecret } = await regularDeliveriesService.createSetupIntent();
    const result = await presentSetupIntent({ clientSecret });
    if (result.status === "cancelled") return;
    if (result.status !== "succeeded") throw new Error(result.message ?? "Your card wasn't saved. Try again.");
    await regularDeliveriesService.confirmSetupIntent(clientSecret.split("_secret_")[0]);
  });
  const remove = (id: string) => run(async () => {
    await regularDeliveriesService.removePaymentMethod(id);
    setRemoving(null);
  });

  return (
    <SetupScreen title={TITLE} subtitle="Cards for subscriptions and Community Buys" onBack={leave}>
      {items.length === 0 ? <Hint>You have no saved cards. You enter your card each time you order, and nothing is charged for saving one here.</Hint> : null}
      {items.map((entry) => (
        <Card key={entry.id}>
          <Row icon="card-outline" title={paymentMethodLabel(entry)} pill={entry.isDefault && items.length > 1 ? { text: "Used first", tone: "good" } : undefined} />
          {removing === entry.id ? (
            <AskFirst question="Remove this card?" yes="Remove card" no="Keep it" busy={busy} onYes={() => void remove(entry.id)} onNo={() => { setRemoving(null); setError(null); }} />
          ) : (
            <KitchenButton title="Remove" line onPress={() => { setError(null); setRemoving(entry.id); }} />
          )}
        </Card>
      ))}
      {error ? <ErrorText>{error}</ErrorText> : null}
      <AddButton title={busy && !removing ? "Opening..." : "Add a card"} onPress={() => void add()} />
      <Hint>Your card is kept by Stripe, our payment partner. Cards for regular meal boxes are managed on each box.</Hint>
    </SetupScreen>
  );
}
