import React, { useCallback, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";

import { Card } from "../../components/home-cook/KitchenInputs";
import { KitchenButton, Row, type PillTone } from "../../components/home-cook/KitchenRows";
import { ErrorText, Heading, Hint, Notice, SetupScreen, TextField } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { reasonOf } from "../../services/kitchenToolsService";
import { supplierService, type MySupplier, type TradeStatus } from "../../services/supplierService";
import { classifyFailure } from "../../utils/disputeHelpers";
import { savePendingSupplier } from "../../utils/pendingSupplier";

const PILL: Record<TradeStatus, { text: string; tone: PillTone }> = { SAVED: { text: "Usual prices", tone: "plain" }, INVITED: { text: "Usual prices", tone: "plain" }, REQUESTED: { text: "Trade prices asked for", tone: "wait" }, ACTIVE: { text: "Trade prices on", tone: "good" }, DECLINED: { text: "Usual prices", tone: "plain" }, ENDED: { text: "Usual prices", tone: "plain" } };

/** The suppliers this cook already buys from. Nothing here is suggested by Eki. */
export default function KitchenSuppliersScreen() {
  const router = useRouter();
  const [items, setItems] = useState<MySupplier[] | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [link, setLink] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      await savePendingSupplier();
      setItems((await supplierService.mine()).items);
      setFailure(null);
    } catch (err) {
      setFailure((old: unknown) => old ?? err);
    }
  }, []);
  useFocusEffect(useCallback(() => void load(), [load]));

  const back = () => (router.canGoBack() ? router.back() : router.replace("/(vendor-onboarding)/kitchen-setup" as never));
  if (!items) return <SetupScreen title="Your suppliers" onBack={back}>{failure ? <FailureState failure={classifyFailure(failure)} onRetry={() => { setFailure(null); void load(); }} /> : <LoadingState label="Loading..." />}</SetupScreen>;

  const open = (id: string) => router.push(`/(kitchen)/kitchen-supplier?id=${encodeURIComponent(id)}` as never);
  const save = async () => {
    if (!link.trim()) return setError("Paste the link or code your supplier sent you.");
    setBusy(true);
    setError(null);
    try { const supplier = await supplierService.save(link.trim()); setLink(""); open(supplier.supplierId); } catch (err) { setError(reasonOf(err, "We couldn't save this supplier. Try again.")); } finally { setBusy(false); }
  };

  return (
    <SetupScreen title="Your suppliers" subtitle="Foodstuff sellers you buy from. Reorder in one tap." onBack={back}>
      {items.length === 0 ? <Notice tone="info" title="No saved suppliers yet">Save a foodstuff seller to reorder quickly. You can use their foodstuffs in your recipes too.</Notice> : null}
      {items.map((item) => <Row key={item.supplierId} icon="storefront-outline" title={item.name} lines={[item.city]} pill={item.open ? PILL[item.status] : { text: "Store closed", tone: "bad" }} onPress={() => open(item.supplierId)} />)}
      <Heading>Add a supplier</Heading>
      <Card>
        <TextField label="Their Eki link or code" value={link} onChange={(value) => { setLink(value); setError(null); }} placeholder="Paste it here" autoCapitalize="none" maxLength={500} />
        {error ? <ErrorText>{error}</ErrorText> : null}
        <KitchenButton line title="Save supplier" busy={busy} onPress={() => void save()} />
        <Hint>Ask them for their supplier link, or copy the link of their Eki store.</Hint>
      </Card>
    </SetupScreen>
  );
}
