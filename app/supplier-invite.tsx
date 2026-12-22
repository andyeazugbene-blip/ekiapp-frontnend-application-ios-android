import React, { useCallback, useEffect, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";

import { Heading, Hint, Notice, SetupScreen } from "../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../components/shared/ScreenStates";
import { ApiRequestError } from "../services/api";
import { reasonOf } from "../services/kitchenToolsService";
import { supplierService, type SupplierInvitation } from "../services/supplierService";
import { useAuthStore } from "../stores/authStore";
import { classifyFailure } from "../utils/disputeHelpers";
import { forgetSupplier, rememberSupplier } from "../utils/pendingSupplier";

/** Handbook CX05: a cook opens the link their supplier sent them (ekiapp://supplier-invite?code=...). */
export default function SupplierInviteScreen() {
  const router = useRouter();
  const { code = "" } = useLocalSearchParams<{ code?: string }>();
  const signedIn = useAuthStore((state) => Boolean(state.user?.id));
  const [invite, setInvite] = useState<SupplierInvitation | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setFailure(null);
    supplierService.invitation(code).then(setInvite).catch(setFailure);
  }, [code]);
  useEffect(load, [load, signedIn]);

  const back = () => (router.canGoBack() ? router.back() : router.replace("/"));
  const gone = failure instanceof ApiRequestError && failure.code === "SUPPLIER_NOT_FOUND";
  if (gone) return <SetupScreen title="Your supplier" onBack={back}><Notice tone="wait" title="This link doesn't work any more">Ask your supplier to send you a new one.</Notice></SetupScreen>;
  if (failure) return <SetupScreen title="Your supplier" onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={load} /></SetupScreen>;
  if (!invite) return <SetupScreen title="Your supplier" onBack={back}><LoadingState label="Loading..." /></SetupScreen>;
  if (invite.own) return <SetupScreen title="Your supplier" onBack={back}><Notice tone="info" title="This is your own link">Send it to the cooks who buy from you.</Notice></SetupScreen>;

  const open = () => router.replace(`/(kitchen)/kitchen-supplier?id=${encodeURIComponent(invite.supplierId)}` as never);
  const start = async () => {
    if (invite.saved) return open();
    if (invite.hasKitchen) {
      setBusy(true);
      setError(null);
      try { await supplierService.save(code); await forgetSupplier(); open(); } catch (err) { setError(reasonOf(err, "We couldn't save this supplier. Try again.")); } finally { setBusy(false); }
      return;
    }
    // Kept on this phone, so the supplier is saved as soon as the kitchen exists.
    await rememberSupplier(code);
    router.push((signedIn ? "/(vendor-onboarding)/kitchen" : { pathname: "/(auth)/login", params: { redirect: `/supplier-invite?code=${code}` } }) as never);
  };

  return (
    <SetupScreen title="Your supplier" onBack={back} action={invite.saved ? "Open this supplier" : invite.hasKitchen ? `Save ${invite.name}` : "Get started"} onAction={() => void start()} busy={busy} error={error}>
      <Heading>{`${invite.name} invited you to Eki`}</Heading>
      <Hint>{`Run your cooking days and reorder from ${invite.name} in one place. Free to start.`}</Hint>
      {!invite.hasKitchen ? <Notice tone="info" title="First, tell us about your kitchen">{`It takes a few minutes. We'll save ${invite.name} as your supplier when you're done.`}</Notice> : null}
    </SetupScreen>
  );
}
