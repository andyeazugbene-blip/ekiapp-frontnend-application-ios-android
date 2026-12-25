"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import AdminLayout from "@/components/AdminLayout";
import ProtectedRoute from "@/components/ProtectedRoute";
import { Badge, Button, Card, ErrorPanel, LoadingPanel, PageHeader, TextLink } from "@/components/AdminUI";
import { Banner, DataTable, ExternalLink, KeyValue, SearchInput, StatusTabs, formatDateTime, formatDateUtc, useConfirm, type Column } from "@/components/AdminKit";
import TestBadge from "@/components/TestBadge";
import { APIError } from "@/lib/api";
import { usePermissions } from "@/lib/hooks/usePermissions";
import {
  METHOD_LABEL, homeCookAPI, type CheckDecision, type KitchenCheck, type KitchenDecision, type KitchenDetail, type KitchenList, type KitchenRow, type KitchenStatus,
} from "@/lib/services/home-cook.api";

const LABEL: Record<KitchenStatus, string> = {
  IN_REVIEW: "To review", CHANGES_NEEDED: "Waiting for seller", APPROVED: "Approved", PAUSED: "Paused", DECLINED: "Declined", SETTING_UP: "Setting up",
};
const TONE: Record<KitchenStatus, "green" | "amber" | "red" | "blue" | "gray"> = {
  IN_REVIEW: "amber", CHANGES_NEEDED: "blue", APPROVED: "green", PAUSED: "red", DECLINED: "red", SETTING_UP: "gray",
};
const CHECK_LABEL: Record<KitchenCheck["status"], string> = { NOT_STARTED: "Not sent", SUBMITTED: "To review", APPROVED: "Approved", CHANGES_NEEDED: "Waiting for seller", DECLINED: "Not accepted" };
const CHECK_TONE: Record<KitchenCheck["status"], "green" | "amber" | "red" | "blue" | "gray"> = { NOT_STARTED: "gray", SUBMITTED: "amber", APPROVED: "green", CHANGES_NEEDED: "blue", DECLINED: "red" };
const ANSWER: Record<string, string> = { YES: "Yes", WAITING: "Applied, waiting", NOT_YET: "Not yet", NOT_SURE: "Not sure" };

const messageOf = (err: unknown, fallback: string) => (err instanceof APIError ? err.message : fallback);

function KitchenView({ vendorId, onBack }: { vendorId: string; onBack: () => void }) {
  const { has } = usePermissions();
  const canDecide = has("verification.mutate");
  const confirm = useConfirm();
  const [detail, setDetail] = useState<KitchenDetail | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setError("");
      setDetail(await homeCookAPI.kitchen(vendorId));
    } catch (err) {
      setError(messageOf(err, "Could not load this kitchen"));
    }
  }, [vendorId]);
  useEffect(() => { void load(); }, [load]);

  if (error) return <div className="space-y-4"><Button variant="ghost" onClick={onBack}>Back to kitchens</Button><ErrorPanel message={error} onRetry={() => void load()} /></div>;
  if (!detail) return <LoadingPanel label="Loading kitchen…" />;
  const { kitchen, place } = detail;

  const decideCheck = (check: KitchenCheck, decision: CheckDecision) =>
    confirm.ask(
      {
        title: decision === "APPROVED" ? `Approve ${check.title}?` : decision === "DECLINED" ? `Don't accept ${check.title}?` : `Ask for changes to ${check.title}?`,
        description: decision === "APPROVED" ? "Confirm the details match the official record." : "The seller reads your note.",
        confirmLabel: decision === "APPROVED" ? "Approve check" : "Send to seller",
        tone: decision === "DECLINED" ? "danger" : "primary",
        requireReason: decision !== "APPROVED",
        reasonLabel: "Note to the seller",
      },
      async (note) => setDetail(await homeCookAPI.decideCheck(vendorId, check, decision, note)),
    );
  const decide = (decision: KitchenDecision, title: string, confirmLabel: string, needsNote: boolean, tone: "danger" | "primary" = "primary", description?: string) =>
    confirm.ask(
      { title, confirmLabel, tone, description, requireReason: needsNote, reasonLabel: "Note to the seller" },
      async (note) => setDetail(await homeCookAPI.decide(vendorId, decision, note)),
    );

  const openChecks = detail.checks.filter((check) => check.required && !check.renewal && check.status !== "APPROVED");

  return (
    <div className="space-y-6">
      <Button variant="ghost" onClick={onBack}>Back to kitchens</Button>
      <Card className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-3 text-2xl font-black text-[#101820]">{detail.storeName}{detail.isTest ? <TestBadge /> : null}</h2>
            <p className="mt-1 text-sm text-slate-600">{detail.owner.name} · {detail.owner.email}</p>
          </div>
          <Badge tone={TONE[detail.status]}>{LABEL[detail.status]}</Badge>
        </div>
        {detail.sellerNote ? <Banner tone="info" title="Last note to the seller">{detail.sellerNote}</Banner> : null}
        {!place.ordersOpen ? (
          <Banner tone="warning" title="Paid orders aren't open here">
            You can approve this kitchen now. It takes orders once {place.reviewed ? "orders are opened" : "the local food rules are reviewed and opened"}. <TextLink href="/food-rules">Food rules</TextLink>
          </Banner>
        ) : null}
        <KeyValue
          items={[
            { label: "Where they cook", value: [kitchen.city, kitchen.postalCode, kitchen.regionName, kitchen.countryName].filter(Boolean).join(", ") },
            { label: "Kitchen", value: kitchen.premisesType === "HOME" ? "Home kitchen" : "Shared or commercial kitchen" },
            { label: "Ways to sell", value: kitchen.methods.map((method) => METHOD_LABEL[method] ?? method).join(", ") || "Not chosen" },
            { label: "Cuisines", value: kitchen.cuisines.join(", ") },
            { label: "Business type", value: kitchen.businessForm ?? "Not given" },
            { label: "Registered? (seller's answer)", value: kitchen.registrationAnswer ? ANSWER[kitchen.registrationAnswer] ?? kitchen.registrationAnswer : "Not asked" },
            { label: "Address for buyers", value: kitchen.buyerFacingAddress ?? "Not given" },
            { label: "Identity check", value: detail.identityStatus === "VERIFIED" ? "Verified" : "Not verified yet" },
            { label: "Kitchen statement", value: formatDateTime(kitchen.kitchenDeclaredAt) },
            { label: "Allergen statement", value: formatDateTime(kitchen.allergenDeclaredAt) },
          ]}
        />
      </Card>

      <h3 className="text-xl font-black text-[#101820]">Checks</h3>
      {detail.checks.length === 0 ? <Card><p className="text-sm text-slate-600">No checks apply to this kitchen.</p></Card> : null}
      {detail.checks.map((check) => (
        <Card key={check.key} className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-black text-[#101820]">{check.title}{check.renewal ? " (new document)" : ""}</p>
              <p className="mt-1 text-sm text-slate-600">{check.required ? "Required" : "Optional"} · {check.authority}</p>
            </div>
            <Badge tone={CHECK_TONE[check.status]}>{CHECK_LABEL[check.status]}</Badge>
          </div>
          {check.status !== "NOT_STARTED" ? (
            <KeyValue
              items={[
                { label: "Reference", value: check.reference ?? "Not given" },
                { label: "Registered on", value: formatDateUtc(check.effectiveOn) },
                { label: "Expires", value: check.expiresOn ? formatDateUtc(check.expiresOn) : "No expiry date" },
                { label: "Sent", value: formatDateTime(check.submittedAt) },
              ]}
            />
          ) : <p className="text-sm text-slate-600">{check.evidence}</p>}
          {check.documentUrl ? <ExternalLink href={check.documentUrl}>Open document (link works for 5 minutes)</ExternalLink> : null}
          {check.sellerNote ? <p className="text-sm text-slate-600">Note: {check.sellerNote}</p> : null}
          {canDecide && check.status === "SUBMITTED" ? (
            <div className="flex flex-wrap gap-3">
              <Button onClick={() => decideCheck(check, "APPROVED")}>Approve</Button>
              <Button variant="secondary" onClick={() => decideCheck(check, "CHANGES_NEEDED")}>Ask for changes</Button>
              <Button variant="ghost" onClick={() => decideCheck(check, "DECLINED")}>Don&apos;t accept</Button>
            </div>
          ) : null}
        </Card>
      ))}

      <h3 className="text-xl font-black text-[#101820]">Meals</h3>
      <DataTable
        rows={detail.meals}
        rowKey={(meal) => meal.id}
        emptyTitle="No meals yet"
        columns={[
          { key: "title", header: "Meal", render: (meal) => meal.title },
          { key: "status", header: "Status", render: (meal) => <Badge tone={meal.status === "LIVE" ? "green" : "gray"}>{meal.status === "LIVE" ? "On sale" : meal.status === "PAUSED" ? "Hidden" : "Draft"}</Badge> },
          { key: "price", header: "From", render: (meal) => new Intl.NumberFormat("en-GB", { style: "currency", currency: meal.currency.toUpperCase() }).format(meal.fromPriceInCents / 100) },
          { key: "soldBy", header: "Sold by", render: (meal) => meal.soldBy.map((method) => METHOD_LABEL[method] ?? method).join(", ") },
          { key: "allergens", header: "Allergens", render: (meal) => [meal.allergens.join(", ") || "None", meal.mayContain.length ? `may contain ${meal.mayContain.join(", ")}` : ""].filter(Boolean).join("; ") },
        ]}
      />

      {canDecide && detail.status !== "SETTING_UP" ? (
        <Card className="space-y-4">
          <p className="font-black text-[#101820]">Decision for the whole kitchen</p>
          {detail.status === "IN_REVIEW" && openChecks.length > 0 ? <p className="text-sm text-slate-600">Review first: {openChecks.map((check) => check.title).join(", ")}.</p> : null}
          <div className="flex flex-wrap gap-3">
            {detail.status === "IN_REVIEW" ? (
              <>
                <Button disabled={openChecks.length > 0} onClick={() => decide("approve", "Approve this kitchen?", "Approve kitchen", false)}>Approve kitchen</Button>
                <Button variant="secondary" onClick={() => decide("request_changes", "Ask the seller for changes?", "Send to seller", true)}>Ask for changes</Button>
              </>
            ) : null}
            {detail.status === "IN_REVIEW" || detail.status === "CHANGES_NEEDED" ? <Button variant="danger" onClick={() => decide("decline", "Decline this kitchen?", "Decline kitchen", true, "danger")}>Decline</Button> : null}
            {detail.status === "APPROVED" ? <Button variant="danger" onClick={() => decide("pause", "Pause new orders for this kitchen?", "Pause kitchen", true, "danger", "Orders already paid for aren't changed.")}>Pause new orders</Button> : null}
            {detail.status === "PAUSED" ? <Button onClick={() => decide("resume", "Let this kitchen take orders again?", "Resume kitchen", false)}>Resume</Button> : null}
            {detail.status === "DECLINED" ? <Button variant="secondary" onClick={() => decide("reopen", "Let the seller send this kitchen again?", "Reopen", true)}>Let them try again</Button> : null}
          </div>
        </Card>
      ) : null}
      {confirm.dialog}
    </div>
  );
}

function KitchenQueue({ onOpen }: { onOpen: (vendorId: string) => void }) {
  const [status, setStatus] = useState<KitchenStatus>("IN_REVIEW");
  const [allRefunds, setAllRefunds] = useState(false);
  const [q, setQ] = useState("");
  const [data, setData] = useState<KitchenList | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setError("");
      setData(await homeCookAPI.kitchens({ status, q }));
    } catch (err) {
      setError(messageOf(err, "Could not load kitchens"));
    }
  }, [status, q]);
  useEffect(() => { void load(); }, [load]);

  const more = async () => {
    if (!data?.nextCursor) return;
    try {
      const next = await homeCookAPI.kitchens({ status, q, cursor: data.nextCursor });
      setData({ ...next, items: [...data.items, ...next.items] });
    } catch (err) {
      setError(messageOf(err, "Could not load more kitchens"));
    }
  };

  const columns: Column<KitchenRow>[] = [
    { key: "store", header: "Kitchen", render: (row) => <button type="button" className="text-left font-bold text-[#096B4A] hover:underline" onClick={() => onOpen(row.vendorId)}>{row.storeName}{row.isTest ? " (test)" : ""}</button> },
    { key: "place", header: "Where", render: (row) => [row.city, row.country].filter(Boolean).join(", ") || "Not set" },
    { key: "methods", header: "Ways to sell", render: (row) => row.methods.map((method) => METHOD_LABEL[method] ?? method).join(", ") || "Not chosen" },
    { key: "sent", header: "Sent", render: (row) => formatDateTime(row.submittedAt) },
  ];

  return (
    <div className="space-y-5">
      {data && data.stuckRefunds.length > 0 ? (
        <Banner tone="danger" title={`${data.stuckRefunds.length} ${data.stuckRefunds.length === 1 ? "refund" : "refunds"} didn't go through`}>
          <p>A cook cancelled these orders. Open each one and refund the buyer.</p>
          <ul className="mt-2 space-y-1">
            {(allRefunds ? data.stuckRefunds : data.stuckRefunds.slice(0, 3)).map((entry) => <li key={entry.orderId}><TextLink href={`/orders/${entry.orderId}`}>{entry.orderNumber}</TextLink> from {entry.storeName}{entry.problem ? `: ${entry.problem}` : ""}</li>)}
          </ul>
          {data.stuckRefunds.length > 3 ? <button type="button" className="mt-2 font-bold underline" aria-expanded={allRefunds} onClick={() => setAllRefunds(!allRefunds)}>{allRefunds ? "Show fewer" : `Show all ${data.stuckRefunds.length}`}</button> : null}
        </Banner>
      ) : null}
      {data && data.newDocuments.length > 0 ? (
        <Banner tone="warning" title="New documents from approved kitchens">
          <ul className="space-y-1">
            {data.newDocuments.map((entry) => (
              <li key={`${entry.vendorId}:${entry.key}`}><button type="button" className="font-bold underline" onClick={() => onOpen(entry.vendorId)}>{entry.storeName}</button> sent one {formatDateTime(entry.submittedAt)}</li>
            ))}
          </ul>
        </Banner>
      ) : null}
      <StatusTabs
        tabs={(Object.keys(LABEL) as KitchenStatus[]).map((key) => ({ key, label: LABEL[key], count: data?.counts[key] }))}
        active={status}
        onChange={(key) => { setData((current) => (current ? { ...current, items: [], nextCursor: null } : current)); setStatus(key as KitchenStatus); }}
      />
      <SearchInput value={q} onChange={setQ} placeholder="Search by kitchen name or email" />
      {error ? <ErrorPanel message={error} onRetry={() => void load()} /> : null}
      {!data ? (error ? null : <LoadingPanel label="Loading kitchens…" />) : <DataTable columns={columns} rows={data.items} rowKey={(row) => row.vendorId} emptyTitle="No kitchens here" />}
      {data?.nextCursor ? <Button variant="secondary" onClick={() => void more()}>Show more</Button> : null}
    </div>
  );
}

function Kitchens() {
  const router = useRouter();
  const selected = useSearchParams().get("kitchen");
  return (
    <div className="space-y-6">
      <PageHeader title="Eligibility review" subtitle="Home Cook sellers and their food checks. A verified identity isn't a food check." />
      {selected ? <KitchenView vendorId={selected} onBack={() => router.push("/kitchens")} /> : <KitchenQueue onOpen={(vendorId) => router.push(`/kitchens?kitchen=${encodeURIComponent(vendorId)}`)} />}
    </div>
  );
}

export default function KitchensPage() {
  return (
    <ProtectedRoute>
      <AdminLayout>
        <Suspense fallback={<LoadingPanel label="Loading…" />}><Kitchens /></Suspense>
      </AdminLayout>
    </ProtectedRoute>
  );
}
