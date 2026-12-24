"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge, Button, Card, ErrorPanel, TwoFactorModal } from "@/components/AdminUI";
import { useConfirm } from "@/components/AdminKit";
import { APIError } from "@/lib/api";
import { usePermissions } from "@/lib/hooks/usePermissions";
import { useTwoFactorAction } from "@/lib/hooks/useTwoFactorAction";
import { localPaymentsAPI, type LocalProviderRow } from "@/lib/services/local-payments.api";
import { providerName } from "@/lib/services/money.api";

/** What buyers can do right now, in one sentence. */
function stateOf(row: LocalProviderRow): { label: string; tone: "green" | "amber" | "gray"; text: string } {
  if (!row.enabled) return { label: "Off", tone: "gray", text: "Buyers can't pay with it." };
  if (!row.ready) return { label: "Not working", tone: "amber", text: "It is on, but its keys aren't on the server, so buyers can't pay with it." };
  if (!row.payoutSupported) return { label: "Waiting", tone: "amber", text: "It is on, but Eki can't pay sellers through it yet, so buyers can't pay with it." };
  return { label: "On", tone: "green", text: `Buyers in ${row.country} pay sellers in ${row.country} with it.` };
}

export default function LocalProvidersCard() {
  const { has, loading: permissionsLoading } = usePermissions();
  const canRead = has("escrow.read");
  const canChange = has("settings.mutate");
  const [rows, setRows] = useState<LocalProviderRow[] | null>(null);
  const [error, setError] = useState("");
  const confirm = useConfirm();
  const twoFactor = useTwoFactorAction();

  const load = useCallback(async () => {
    setError("");
    try { setRows(await localPaymentsAPI.providers()); }
    catch (err) { setError(err instanceof APIError ? err.message : "Could not load local payments."); }
  }, []);
  useEffect(() => { if (canRead) void load(); }, [canRead, load]);

  if (permissionsLoading || !canRead) return null;
  if (error) return <ErrorPanel message={error} onRetry={() => void load()} />;

  const change = (row: LocalProviderRow) => {
    const name = providerName(row.provider);
    confirm.ask(
      {
        title: `Turn ${row.enabled ? "off" : "on"} ${name} in ${row.country}?`,
        tone: row.enabled ? "danger" : "primary",
        confirmLabel: row.enabled ? "Turn off" : "Turn on",
        description: row.enabled
          ? "New orders can't be paid with it. Orders already paid carry on, and refunds still work."
          : row.payoutSupported ? "Buyers can pay with it straight away." : "Buyers still can't pay with it until Eki can pay sellers through it.",
      },
      async (reason) => { await twoFactor.run(async (code) => { await localPaymentsAPI.setEnabled(row.id, !row.enabled, reason, code); await load(); }); },
    );
  };

  return (
    <Card>
      <h3 className="text-lg font-black">Local payments in Africa</h3>
      <p className="mt-1 text-sm text-slate-600">One company at a time takes payments in each country.</p>
      {twoFactor.error && !twoFactor.show2FAModal ? <p role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-bold text-red-700">{twoFactor.error}</p> : null}
      <ul className="mt-3 divide-y divide-slate-100">
        {(rows ?? []).map((row) => {
          const state = stateOf(row);
          return (
            <li key={row.id} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="flex items-center gap-2 font-bold text-slate-900">{row.country} · {providerName(row.provider)} <Badge tone={state.tone}>{state.label}</Badge></p>
                <p className="text-sm text-slate-600">{state.text}</p>
                <p className="text-xs text-slate-500">Keys: {row.ready ? "set" : "missing"} · Paying sellers: {row.payoutSupported ? "ready" : "not built yet"}</p>
              </div>
              {canChange ? <Button variant={row.enabled ? "ghost" : "secondary"} onClick={() => change(row)}>{row.enabled ? "Turn off" : "Turn on"}</Button> : null}
            </li>
          );
        })}
      </ul>
      {rows?.length === 0 ? <p className="mt-3 text-sm text-slate-500">No company is set up.</p> : null}
      {confirm.dialog}
      <TwoFactorModal
        open={twoFactor.show2FAModal} code={twoFactor.code} onCodeChange={twoFactor.setCode}
        onSubmit={() => void twoFactor.submit2FA()} onCancel={twoFactor.cancel2FA} loading={twoFactor.loading} error={twoFactor.error}
      />
    </Card>
  );
}
