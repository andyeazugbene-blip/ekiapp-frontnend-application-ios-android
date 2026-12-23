"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import AdminLayout from "@/components/AdminLayout";
import ProtectedRoute from "@/components/ProtectedRoute";
import { Badge, Button, Card, ErrorPanel, LoadingPanel, PageHeader } from "@/components/AdminUI";
import { Banner, KeyValue, SearchInput, formatDate, useConfirm } from "@/components/AdminKit";
import { Field, FormModal, inputClass, textareaClass } from "@/components/FormModal";
import { APIError } from "@/lib/api";
import { usePermissions } from "@/lib/hooks/usePermissions";
import { METHOD_LABEL, homeCookAPI, type FoodRuleCountry, type FoodRuleVersion, type FoodRules, type MethodPermission } from "@/lib/services/home-cook.api";

const WAITING: Record<FoodRules["waiting"]["kind"], string> = {
  NOT_SET: "Not decided yet",
  NONE: "No wait",
  FIXED_DAYS: "A fixed number of days after registering",
  ON_NOTIFICATION: "As soon as they've told the authority",
  ON_APPROVAL: "After the authority approves them",
};
const ALLERGENS: Record<FoodRules["allergenList"], string> = { UK_EU_14: "14 allergens (UK and EU)", US_9: "9 major allergens (US)", CA_PRIORITY: "Priority allergens (Canada)", FSANZ: "FSANZ list (Australia)" };
const PERMISSION: Record<MethodPermission, string> = { ALLOWED: "Allowed from home", NEEDS_PERMIT: "Needs a permit", NOT_ALLOWED: "Not allowed from home" };

const messageOf = (err: unknown, fallback: string) => (err instanceof APIError ? err.message : fallback);
const waitingText = (rules: FoodRules) => (rules.waiting.kind === "FIXED_DAYS" ? `${rules.waiting.days} days after registering` : WAITING[rules.waiting.kind]);

function RuleForm({ version, onClose, onSaved }: { version: FoodRuleVersion; onClose: () => void; onSaved: () => Promise<void> }) {
  const [rules, setRules] = useState<FoodRules>(version.rules);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = (change: Partial<FoodRules>) => setRules((current) => ({ ...current, ...change }));
  const orNull = (value: string) => (value.trim() ? value : null);

  const save = async () => {
    setSaving(true);
    setError("");
    try {
      await homeCookAPI.saveDraft(version.id, rules);
      await onSaved();
      onClose();
    } catch (err) {
      setError(messageOf(err, "Could not save this draft"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormModal open wide title={`Draft for ${version.placeName}`} description="Sellers see these words in their setup." submitLabel="Save draft" onSubmit={save} onClose={onClose} loading={saving} error={error}>
      <Field label="Authority" hint="Used in sentences, e.g. your local council."><input className={inputClass} required maxLength={120} value={rules.authority} onChange={(e) => set({ authority: e.target.value })} /></Field>
      <Field label="Registration question" hint="Leave empty if this place has no registration rule."><input className={inputClass} maxLength={200} value={rules.registrationQuestion ?? ""} onChange={(e) => set({ registrationQuestion: orNull(e.target.value) })} /></Field>
      <Field label="Help for sellers"><textarea className={textareaClass} rows={3} maxLength={400} value={rules.registrationHelp ?? ""} onChange={(e) => set({ registrationHelp: orNull(e.target.value) })} /></Field>
      <Field label="Official guidance link"><input className={inputClass} type="url" pattern="https://.*" maxLength={300} value={rules.guidanceUrl ?? ""} onChange={(e) => set({ guidanceUrl: orNull(e.target.value) })} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="When can a cook take paid orders?">
          <select className={inputClass} value={rules.waiting.kind} onChange={(e) => { const kind = e.target.value as FoodRules["waiting"]["kind"]; set({ waiting: { kind, days: kind === "FIXED_DAYS" ? rules.waiting.days ?? 28 : null } }); }}>
            {Object.entries(WAITING).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </Field>
        {rules.waiting.kind === "FIXED_DAYS" ? <Field label="Days to wait"><input className={inputClass} type="number" min={1} max={365} required value={rules.waiting.days ?? ""} onChange={(e) => set({ waiting: { kind: "FIXED_DAYS", days: e.target.value === "" ? null : Number(e.target.value) } })} /></Field> : null}
        <Field label="Training certificate" hint="Leave empty for none."><input className={inputClass} maxLength={120} required={rules.training.required} value={rules.training.label ?? ""} onChange={(e) => set({ training: { ...rules.training, label: orNull(e.target.value) } })} /></Field>
        <Field label="Is training required?"><select className={inputClass} value={rules.training.required ? "yes" : "no"} onChange={(e) => set({ training: { ...rules.training, required: e.target.value === "yes" } })}><option value="no">No, it earns a badge</option><option value="yes">Yes, before selling</option></select></Field>
        <Field label="Must chefs and hosts show liability insurance?" hint="They can't take bookings until you approve it."><select className={inputClass} value={rules.serviceInsurance ? "yes" : "no"} onChange={(e) => set({ serviceInsurance: e.target.value === "yes" })}><option value="yes">Yes</option><option value="no">No</option></select></Field>
        <Field label="Extra evidence for private chefs" hint="Leave empty for none."><input className={inputClass} maxLength={200} value={rules.chefEvidence ?? ""} onChange={(e) => set({ chefEvidence: orNull(e.target.value) })} /></Field>
        <Field label="Extra evidence for dining hosts" hint="Leave empty for none."><input className={inputClass} maxLength={200} value={rules.hostEvidence ?? ""} onChange={(e) => set({ hostEvidence: orNull(e.target.value) })} /></Field>
        <Field label="Must buyers get a business address?"><select className={inputClass} value={rules.buyerAddressRequired ? "yes" : "no"} onChange={(e) => set({ buyerAddressRequired: e.target.value === "yes" })}><option value="no">No</option><option value="yes">Yes</option></select></Field>
        <Field label="Allergen list"><select className={inputClass} value={rules.allergenList} onChange={(e) => set({ allergenList: e.target.value as FoodRules["allergenList"] })}>{Object.entries(ALLERGENS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></Field>
        <Field label="How prices show tax"><select className={inputClass} value={rules.tax.display} onChange={(e) => set({ tax: { ...rules.tax, display: e.target.value as FoodRules["tax"]["display"] } })}><option value="INCLUDED">Included in the price</option><option value="ADDED_AT_CHECKOUT">Added at checkout</option></select></Field>
        <Field label="Tax name"><input className={inputClass} required maxLength={40} value={rules.tax.label} onChange={(e) => set({ tax: { ...rules.tax, label: e.target.value } })} /></Field>
        <Field label="Word for collection"><input className={inputClass} required maxLength={40} value={rules.words.collection} onChange={(e) => set({ words: { ...rules.words, collection: e.target.value } })} /></Field>
        <Field label="Word for takeaway"><input className={inputClass} required maxLength={40} value={rules.words.takeaway} onChange={(e) => set({ words: { ...rules.words, takeaway: e.target.value } })} /></Field>
        <Field label="Word for postcode"><input className={inputClass} required maxLength={40} value={rules.words.postcode} onChange={(e) => set({ words: { ...rules.words, postcode: e.target.value } })} /></Field>
        <Field label="Sizes"><select className={inputClass} value={rules.units.volume} onChange={(e) => set({ units: { ...rules.units, volume: e.target.value as FoodRules["units"]["volume"] } })}><option value="L">Litres</option><option value="QT">Quarts</option></select></Field>
      </div>
      <Field label="Can meals be sent by courier?" hint="Chilled and frozen ready-made meals only."><select className={inputClass} value={rules.mealCourier ? "yes" : "no"} onChange={(e) => set({ mealCourier: e.target.value === "yes" })}><option value="no">No</option><option value="yes">Yes</option></select></Field>
      <Field label="Business tip" hint="Optional. Shown at the end of setup."><input className={inputClass} maxLength={300} value={rules.businessTip ?? ""} onChange={(e) => set({ businessTip: orNull(e.target.value) })} /></Field>
      <fieldset className="space-y-3">
        <legend className="text-xs font-black uppercase tracking-wide text-slate-500">From a home kitchen</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          {Object.keys(rules.fromHome).map((method) => (
            <Field key={method} label={METHOD_LABEL[method] ?? method}>
              <select className={inputClass} value={rules.fromHome[method]} onChange={(e) => set({ fromHome: { ...rules.fromHome, [method]: e.target.value as MethodPermission } })}>{Object.entries(PERMISSION).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
            </Field>
          ))}
        </div>
      </fieldset>
    </FormModal>
  );
}

function ApproveForm({ version, onClose, onSaved }: { version: FoodRuleVersion; onClose: () => void; onSaved: () => Promise<void> }) {
  const [legalReviewer, setReviewer] = useState("");
  const [legalReviewRef, setRef] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const approve = async () => {
    setSaving(true);
    setError("");
    try {
      await homeCookAPI.approve(version.id, { legalReviewer, legalReviewRef, reason });
      await onSaved();
      onClose();
    } catch (err) {
      setError(messageOf(err, "Could not approve these rules"));
    } finally {
      setSaving(false);
    }
  };
  return (
    <FormModal
      open
      title={`Approve rules for ${version.placeName}?`}
      description="Approve only after a legal review. Approved rules can't be edited; a change needs a new version. Paid orders stay as they are until you open or close them."
      submitLabel="Approve rules"
      onSubmit={approve}
      onClose={onClose}
      loading={saving}
      error={error}
      canSubmit={legalReviewer.trim().length > 2 && legalReviewRef.trim().length > 2 && reason.trim().length > 4}
    >
      <Field label="Who did the legal review?"><input className={inputClass} maxLength={120} value={legalReviewer} onChange={(e) => setReviewer(e.target.value)} /></Field>
      <Field label="Where is the review kept?" hint="A document link or reference."><input className={inputClass} maxLength={300} value={legalReviewRef} onChange={(e) => setRef(e.target.value)} /></Field>
      <Field label="Reason (recorded in the audit log)"><textarea className={textareaClass} rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
    </FormModal>
  );
}

function CountryCard({ country, canEdit, reload }: { country: FoodRuleCountry; canEdit: boolean; reload: () => Promise<void> }) {
  const confirm = useConfirm();
  const [open, setOpen] = useState(false);
  const [region, setRegion] = useState("");
  const [editing, setEditing] = useState<FoodRuleVersion | null>(null);
  const [approving, setApproving] = useState<FoodRuleVersion | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const shown = country.versions.filter((version) => version.status === "DRAFT" || version.current);
  const openPlaces = shown.filter((version) => version.current && version.ordersOpen).length;

  const act = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    try {
      await work();
      await reload();
    } catch (err) {
      setError(messageOf(err, "That didn't work. Try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="space-y-4">
      <button type="button" aria-expanded={open} onClick={() => setOpen((value) => !value)} className="flex w-full flex-wrap items-center justify-between gap-3 text-left">
        <span>
          <span className="block text-lg font-black text-[#101820]">{country.name}</span>
          <span className="text-sm text-slate-600">{country.sellers === 1 ? "1 kitchen" : `${country.sellers} kitchens`} · {waitingText(country.current.rules)}</span>
        </span>
        {openPlaces > 0 ? <Badge tone="green">{country.reviewedByRegion ? `Open in ${openPlaces} ${openPlaces === 1 ? "region" : "regions"}` : "Orders open"}</Badge> : country.current.reviewed ? <Badge tone="blue">Reviewed, orders closed</Badge> : <Badge tone="gray">Needs legal review</Badge>}
      </button>
      {open ? (
        <div className="space-y-4 border-t border-slate-100 pt-4">
          {!country.hasStartingValues ? <Banner tone="warning" title="No starting rules for this country">Nobody has written its food rules yet. Fill in the draft from the legal review.</Banner> : null}
          {country.reviewedByRegion ? <Banner tone="info">Food rules differ by {(country.regionLabel ?? "region").toLowerCase()} here, so each one is reviewed and opened on its own.</Banner> : null}
          {error ? <ErrorPanel message={error} /> : null}
          {shown.length === 0 ? (
            <KeyValue items={[{ label: "Authority", value: country.current.rules.authority }, { label: "Paid orders", value: "Closed until the rules are approved" }, { label: "Allergens", value: ALLERGENS[country.current.rules.allergenList] }, { label: "Training", value: country.current.rules.training.label ?? "None" }]} />
          ) : null}
          {shown.map((version) => (
            <div key={version.id} className="space-y-3 rounded-2xl border border-slate-200 p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="font-black text-[#101820]">{version.placeName} · version {version.version}</p>
                <Badge tone={version.status === "DRAFT" ? "amber" : version.ordersOpen ? "green" : "blue"}>{version.status === "DRAFT" ? "Draft" : version.ordersOpen ? "In use, orders open" : "In use, orders closed"}</Badge>
              </div>
              <KeyValue
                items={[
                  { label: "Authority", value: version.rules.authority },
                  { label: "Paid orders start", value: waitingText(version.rules) },
                  { label: "Allergens", value: ALLERGENS[version.rules.allergenList] },
                  { label: "Training", value: version.rules.training.label ? `${version.rules.training.label}${version.rules.training.required ? " (required)" : ""}` : "None" },
                  ...(version.status === "APPROVED" ? [{ label: "Legal review", value: `${version.legalReviewer} · ${version.legalReviewRef}` }, { label: "Approved", value: formatDate(version.approvedAt) }] : []),
                ]}
              />
              {canEdit ? (
                <div className="flex flex-wrap gap-3">
                  {version.status === "DRAFT" ? (
                    <>
                      <Button variant="secondary" disabled={busy} onClick={() => setEditing(version)}>Edit draft</Button>
                      <Button disabled={busy} onClick={() => setApproving(version)}>Approve rules</Button>
                      <Button variant="ghost" disabled={busy} onClick={() => confirm.ask({ title: "Discard this draft?", confirmLabel: "Discard draft", requireReason: false }, async () => { await homeCookAPI.discardDraft(version.id); await reload(); })}>Discard</Button>
                    </>
                  ) : version.ordersOpen ? (
                    <Button variant="danger" disabled={busy} onClick={() => confirm.ask({ title: `Close paid orders in ${version.placeName}?`, description: "Kitchens there stop taking new orders at once. Paid orders aren't changed.", confirmLabel: "Close orders" }, async (reason) => { await homeCookAPI.setOrders(version.id, false, reason); await reload(); })}>Close paid orders</Button>
                  ) : country.reviewedByRegion && version.regionCode === "" ? null : (
                    <Button disabled={busy} onClick={() => confirm.ask({ title: `Open paid orders in ${version.placeName}?`, description: "Approved kitchens can take payments, and sellers on the waiting list are told.", confirmLabel: "Open orders", tone: "primary" }, async (reason) => { await homeCookAPI.setOrders(version.id, true, reason); await reload(); })}>Open paid orders</Button>
                  )}
                </div>
              ) : null}
            </div>
          ))}
          {canEdit ? (
            <div className="flex flex-wrap items-end gap-3">
              {country.regions.length > 0 ? (
                <Field label="New version for">
                  <select className={inputClass} value={region} onChange={(e) => setRegion(e.target.value)}>
                    <option value="">All of {country.name}</option>
                    {country.regions.map((entry) => <option key={entry.code} value={entry.code}>{entry.name}</option>)}
                  </select>
                </Field>
              ) : null}
              <Button variant="secondary" disabled={busy || country.versions.some((version) => version.status === "DRAFT" && version.regionCode === region)} onClick={() => void act(() => homeCookAPI.createDraft(country.code, region))}>Start a new version</Button>
            </div>
          ) : null}
        </div>
      ) : null}
      {editing ? <RuleForm version={editing} onClose={() => setEditing(null)} onSaved={reload} /> : null}
      {approving ? <ApproveForm version={approving} onClose={() => setApproving(null)} onSaved={reload} /> : null}
      {confirm.dialog}
    </Card>
  );
}

function FoodRulesInner() {
  const { has } = usePermissions();
  const [countries, setCountries] = useState<FoodRuleCountry[] | null>(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const load = useCallback(async () => {
    try {
      setError("");
      setCountries(await homeCookAPI.foodRules());
    } catch (err) {
      setError(messageOf(err, "Could not load food rules"));
    }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const shown = useMemo(() => (countries ?? []).filter((country) => country.name.toLowerCase().includes(q.trim().toLowerCase())), [countries, q]);

  return (
    <div className="space-y-6">
      <PageHeader title="Food rules" subtitle="What Home Cook sellers need in each country. No country takes paid orders until its rules are reviewed and you open it." />
      <SearchInput value={q} onChange={setQ} placeholder="Find a country" />
      {error ? <ErrorPanel message={error} onRetry={() => void load()} /> : null}
      {!countries ? (error ? null : <LoadingPanel label="Loading food rules…" />) : shown.length === 0 ? <Card><p className="text-sm text-slate-600">No country matches your search.</p></Card> : shown.map((country) => <CountryCard key={country.code} country={country} canEdit={has("settings.mutate")} reload={load} />)}
    </div>
  );
}

export default function FoodRulesPage() {
  return (
    <ProtectedRoute>
      <AdminLayout><FoodRulesInner /></AdminLayout>
    </ProtectedRoute>
  );
}
