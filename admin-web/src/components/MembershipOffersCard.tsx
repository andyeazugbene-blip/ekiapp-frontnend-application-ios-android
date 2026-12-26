"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge, Button, Card, ErrorPanel, TwoFactorModal } from "@/components/AdminUI";
import { Banner, formatDate, formatMinor, useConfirm } from "@/components/AdminKit";
import { APIError } from "@/lib/api";
import { useTwoFactorAction } from "@/lib/hooks/useTwoFactorAction";
import { vendorsAPI, type MembershipOffer, type MembershipOfferInput, type MembershipOffers } from "@/lib/services/vendors.api";

type Kind = MembershipOfferInput["kind"];
const KINDS: { key: Kind; label: string }[] = [{ key: "FREE_MONTHS", label: "Free months" }, { key: "PERCENT", label: "Percent off" }, { key: "AMOUNT", label: "Money off" }];
const STATUS: Record<MembershipOffer["status"], { label: string; tone: "green" | "amber" | "red" | "gray" | "blue" }> = {
  PENDING: { label: "Waiting for the seller", tone: "blue" }, ACTIVE: { label: "On now", tone: "green" }, UNSURE: { label: "Check needed", tone: "amber" },
  ENDED: { label: "Finished", tone: "gray" }, STOPPED: { label: "Stopped", tone: "gray" }, FAILED: { label: "Not applied", tone: "red" },
};
const field = "h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold";

function when(offer: MembershipOffer): string {
  if (offer.status === "PENDING") return offer.claimBy ? `Can be used until ${formatDate(offer.claimBy)}` : "Not used yet";
  if (offer.status === "UNSURE") return "The payment service didn't confirm this offer. Stop it, then give it again.";
  if (offer.status === "FAILED") return "The seller pays the normal price";
  if (offer.status === "STOPPED") return `Stopped ${formatDate(offer.stoppedAt)} by ${offer.stoppedBy ?? "Eki"}: ${offer.stopReason ?? ""}`;
  if (!offer.startsAt) return `Not used, given ${formatDate(offer.createdAt)}`;
  return offer.endsAt ? `${formatDate(offer.startsAt)} to ${formatDate(offer.endsAt)}` : `From ${formatDate(offer.startsAt)}, until you stop it`;
}

/** Free months or a discount for this one seller. */
export default function MembershipOffersCard({ vendorId, canChange, refresh, onChanged }: { vendorId: string; canChange: boolean; refresh: number; onChanged: () => void }) {
  const [data, setData] = useState<MembershipOffers | null>(null);
  const [error, setError] = useState("");
  const [kind, setKind] = useState<Kind>("FREE_MONTHS");
  const [value, setValue] = useState("1");
  const [months, setMonths] = useState("3");
  const [forever, setForever] = useState(false);
  const [claimDays, setClaimDays] = useState("30");
  const [saved, setSaved] = useState("");
  const twoFactor = useTwoFactorAction();
  const confirm = useConfirm();
  const load = useCallback(async () => {
    try { setError(""); setData(await vendorsAPI.membershipOffers(vendorId)); }
    catch (e) { setError(e instanceof APIError ? e.message : "Could not load the offers"); }
  }, [vendorId]);
  useEffect(() => { void load(); }, [load, refresh]);

  const plan = data?.plan ?? null;
  const byCard = data?.billing === "CARD";
  const number = Number(value);
  const whole = value !== "" && Number.isInteger(number);
  const length = Number(months);
  const wait = Number(claimDays);
  const minor = Math.round(number * 100);
  const problem = kind === "FREE_MONTHS" ? (whole && number >= 1 && number <= 12 ? "" : "Enter 1 to 12 months.")
    : kind === "PERCENT" && !(whole && number >= 1 && number <= 99) ? "Enter 1 to 99 percent."
    : kind === "AMOUNT" && !(/^\d+([.]\d{1,2})?$/.test(value) && minor > 0) ? "Enter how much to take off, for example 5 or 7.50."
    : kind === "AMOUNT" && !byCard && plan && minor >= plan.priceMinor ? `Take off less than ${formatMinor(plan.priceMinor, plan.currency)}, or give free months.`
    : !forever && !(Number.isInteger(length) && length >= 1 && length <= 24) ? "Enter 1 to 24 months."
    : !byCard && !(Number.isInteger(wait) && wait >= 1 && wait <= 365) ? "The seller can have 1 to 365 days to use it."
    : "";
  const lasts = forever ? "every month until you stop it" : `for ${length} month${length === 1 ? "" : "s"}`;
  const what = kind === "FREE_MONTHS" ? `${number} free month${number === 1 ? "" : "s"}` : kind === "PERCENT" ? `${number}% off ${lasts}` : `${formatMinor(minor, plan?.currency)} off ${lasts}`;
  const newPrice = plan && kind !== "FREE_MONTHS" ? formatMinor(kind === "PERCENT" ? plan.priceMinor - Math.round((plan.priceMinor * number) / 100) : plan.priceMinor - minor, plan.currency) : "";
  const effect = byCard
    ? "It comes off this seller's next card payments. They are told now."
    : kind === "FREE_MONTHS"
      ? "Full access starts now, or right after any free time already running. No card and no charge. The seller is told now."
      : `The seller is told now. It comes off by itself when they choose membership in the next ${wait} day${wait === 1 ? "" : "s"}${newPrice ? `: ${newPrice} a month instead of ${formatMinor(plan!.priceMinor, plan!.currency)}` : ""}.`;

  const after = (next: MembershipOffers, message: string) => { setData(next); setSaved(message); onChanged(); };
  const give = () => {
    // One key per question, so sending it again after a lost answer gives nothing twice.
    const requestKey = crypto.randomUUID();
    const input: MembershipOfferInput = { kind, value: kind === "AMOUNT" ? minor : number, requestKey, ...(kind === "FREE_MONTHS" ? {} : { months: forever ? null : length, ...(byCard ? {} : { claimDays: wait }) }) };
    setSaved("");
    confirm.ask({ title: `Give ${what}?`, tone: "primary", confirmLabel: "Give offer", description: effect }, async (reason) => {
      await twoFactor.run(async (code) => { after(await vendorsAPI.giveMembershipOffer(vendorId, input, reason, code), `${what[0].toUpperCase()}${what.slice(1)} given.`); });
    });
  };
  const stop = (offer: MembershipOffer) => {
    setSaved("");
    confirm.ask({
      title: `Stop "${offer.text}"?`, confirmLabel: "Stop offer",
      description: offer.status === "PENDING" ? "The seller can no longer use it. They are told."
        : offer.channel === "FREE_TIME" ? "The months not used yet are taken back. If no free time is left, listings over the free plan's limit pause. Nothing is deleted. The seller is told."
        : "The next card payment is back to the normal price. Payments already made stay as they are. The seller is told.",
    }, async (reason) => {
      await twoFactor.run(async (code) => { after(await vendorsAPI.stopMembershipOffer(vendorId, offer.id, reason, code), "Offer stopped."); });
    });
  };

  return (
    <Card>
      <h3 id="offers" className="mb-1 scroll-mt-24 text-lg font-black text-[#101820]">Free months and discounts</h3>
      <p className="mb-4 text-sm text-slate-500">For this seller only. Every change needs a reason and is kept in the audit log.</p>
      {error ? <ErrorPanel message={error} onRetry={() => void load()} /> : null}
      {twoFactor.error ? <Banner tone="danger">{twoFactor.error}</Banner> : null}
      {saved ? <Banner tone="success">{saved}</Banner> : null}
      {!data ? (error ? null : <p className="text-sm text-slate-500">Loading…</p>) : (
        <>
          <p className="mt-3 text-sm font-semibold text-slate-700">
            {byCard ? "This seller pays by card." : data.billing === "GIVEN" ? "This seller has the paid plan without paying." : "This seller doesn't pay for a membership yet."}
            {plan ? ` ${plan.name} costs ${formatMinor(plan.priceMinor, plan.currency)} a month.` : ""}
          </p>
          {data.everyoneOnPaid ? <div className="mt-3"><Banner tone="warning">The paid plan is also the default plan, so every seller has it without paying today. Free months and discounts are kept for when this seller chooses membership: the first payment waits until the free months end. To make sellers pay, make a free plan the default in Subscription plans.</Banner></div> : null}
          {data.offers.length ? (
            <ul className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200">
              {data.offers.map((offer) => (
                <li key={offer.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="font-bold text-[#101820]">{offer.text} <span className="ml-1"><Badge tone={STATUS[offer.status].tone}>{STATUS[offer.status].label}</Badge></span></p>
                    <p className="text-sm text-slate-600">{when(offer)}{offer.monthlyPrice && (offer.status === "PENDING" || offer.status === "ACTIVE") ? `. ${offer.monthlyPrice} a month` : ""}</p>
                    <p className="break-words text-xs text-slate-500">Given {formatDate(offer.createdAt)} by {offer.createdBy}: {offer.reason}</p>
                  </div>
                  {canChange && offer.canStop ? <Button variant="ghost" onClick={() => stop(offer)}>Stop</Button> : null}
                </li>
              ))}
            </ul>
          ) : <p className="mt-3 text-sm text-slate-500">No offers given yet.</p>}
          {canChange ? (
            <div className="mt-5 border-t border-slate-100 pt-4">
              <div role="radiogroup" aria-label="Kind of offer" className="flex flex-wrap gap-2">
                {KINDS.map((entry) => (
                  <button key={entry.key} type="button" role="radio" aria-checked={kind === entry.key} onClick={() => { setKind(entry.key); setValue(entry.key === "FREE_MONTHS" ? "1" : entry.key === "PERCENT" ? "50" : "5"); }}
                    className={`h-11 rounded-xl border px-4 text-sm font-bold ${kind === entry.key ? "border-[#096B4A] bg-emerald-50 text-[#096B4A]" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}>{entry.label}</button>
                ))}
              </div>
              <div className="mt-4 flex flex-wrap items-end gap-4">
                <label className="text-sm font-semibold text-slate-600">{kind === "FREE_MONTHS" ? "Months" : kind === "PERCENT" ? "Percent" : `Amount (${plan?.currency ?? ""})`}
                  <input aria-label="Offer value" value={value} onChange={(e) => setValue(e.target.value.replace(kind === "AMOUNT" ? /[^\d.]/g : /\D/g, "").slice(0, 9))} inputMode={kind === "AMOUNT" ? "decimal" : "numeric"} className={`mt-1 block w-28 ${field}`} />
                </label>
                {kind !== "FREE_MONTHS" ? (
                  <>
                    <label className="text-sm font-semibold text-slate-600">For how many months
                      <input aria-label="Discount months" value={forever ? "" : months} disabled={forever} onChange={(e) => setMonths(e.target.value.replace(/\D/g, "").slice(0, 3))} inputMode="numeric" className={`mt-1 block w-28 ${field} disabled:bg-slate-100`} />
                    </label>
                    <label className="flex h-11 items-center gap-2 text-sm font-semibold text-slate-600"><input type="checkbox" checked={forever} onChange={(e) => setForever(e.target.checked)} className="h-5 w-5 accent-[#096B4A]" />Until I stop it</label>
                    {!byCard ? (
                      <label className="text-sm font-semibold text-slate-600">Days to use it
                        <input aria-label="Days to use it" value={claimDays} onChange={(e) => setClaimDays(e.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" className={`mt-1 block w-28 ${field}`} />
                      </label>
                    ) : null}
                  </>
                ) : null}
                <Button disabled={!!problem || twoFactor.loading} onClick={give}>Give offer</Button>
              </div>
              <p className={`mt-3 text-sm ${problem ? "font-semibold text-red-600" : "text-slate-600"}`}>{problem || effect}</p>
            </div>
          ) : null}
        </>
      )}
      {confirm.dialog}
      <TwoFactorModal
        open={twoFactor.show2FAModal} code={twoFactor.code} onCodeChange={twoFactor.setCode}
        onSubmit={() => void twoFactor.submit2FA()} onCancel={twoFactor.cancel2FA} loading={twoFactor.loading} error={twoFactor.error}
      />
    </Card>
  );
}
