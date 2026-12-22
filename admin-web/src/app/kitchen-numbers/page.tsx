"use client";

import { useCallback, useEffect, useState } from "react";
import AdminLayout from "@/components/AdminLayout";
import ProtectedRoute from "@/components/ProtectedRoute";
import { Button, Card, ErrorPanel, LoadingPanel, PageHeader, TextLink, downloadCsv } from "@/components/AdminUI";
import { Banner, DataTable, QueueTile, StatusTabs, formatDate, formatTotals, useConfirm } from "@/components/AdminKit";
import { APIError } from "@/lib/api";
import { usePermissions } from "@/lib/hooks/usePermissions";
import { homeCookAPI, type KitchenActivation, type KitchenSales } from "@/lib/services/home-cook.api";

const PERIODS = [{ key: "7", label: "7 days" }, { key: "30", label: "30 days" }, { key: "90", label: "90 days" }, { key: "365", label: "A year" }];
const SOURCES: Record<string, string> = { app: "App", web: "Web store", web_checkout: "Web checkout", checkout: "App checkout" };
const messageOf = (err: unknown, fallback: string) => (err instanceof APIError ? err.message : fallback);
const list = (rows: { name: string; count: number }[]) => (rows.length === 0 ? "None yet" : rows.map((row) => `${row.name} ${row.count}`).join(", "));

function Activation({ days }: { days: string }) {
  const canAct = usePermissions().has("verification.mutate");
  const confirm = useConfirm();
  const [data, setData] = useState<KitchenActivation | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState("");
  const [sent, setSent] = useState("");
  const [country, setCountry] = useState("");
  const load = useCallback(async () => {
    try {
      setError("");
      setData(await homeCookAPI.activation(Number(days), country));
    } catch (err) {
      setError(messageOf(err, "Could not load kitchen activation"));
    }
  }, [days, country]);
  useEffect(() => { void load(); }, [load]);

  if (error) return <ErrorPanel message={error} onRetry={() => void load()} />;
  if (!data) return <LoadingPanel label="Loading activation…" />;
  const remind = (vendorId: string, storeName: string, nudge: string) =>
    confirm.ask(
      { title: `Remind ${storeName}?`, description: "They get an email and an app alert. One reminder in 3 days for each kitchen.", confirmLabel: "Send reminder", tone: "primary", requireReason: true, reasonLabel: "Message to the cook", initialReason: nudge, minReasonLength: 10 },
      async (message) => { await homeCookAPI.remindKitchen(vendorId, message); setSent(`Reminder sent to ${storeName}.`); await load(); },
    );
  return (
    <div className="space-y-6">
      {sent ? <Banner tone="success">{sent}</Banner> : null}
      {data.countries.length > 1 ? (
        <label className="flex w-fit items-center gap-3 text-sm font-bold text-[#101820]">
          Country
          <select value={country} onChange={(event) => setCountry(event.target.value)} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold">
            <option value="">All countries</option>
            {data.countries.map((entry) => <option key={entry.code} value={entry.code}>{entry.name}</option>)}
          </select>
        </label>
      ) : null}
      <Card className="space-y-5">
        <div>
          <h2 className="text-xl font-black text-[#101820]">{data.total} {data.total === 1 ? "kitchen" : "kitchens"} started in this period</h2>
          <p className="mt-1 text-sm text-slate-600">A kitchen counts for a stage as soon as it reaches it, even later. Test stores aren&apos;t counted.</p>
        </div>
        {data.total === 0 ? <p className="text-sm font-semibold text-slate-500">Nobody started a kitchen in this period.</p> : (
          <ol className="space-y-5">
            {data.steps.map((step, index) => (
              <li key={step.key}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-bold text-[#101820]">{index + 1}. {step.label}</span>
                  <span className="text-sm text-slate-600">{step.reached} · {step.ofAll}% of all</span>
                </div>
                <div className="mt-2 h-3 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-[#096B4A]" style={{ width: `${step.ofAll}%` }} /></div>
                <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-sm text-slate-500">
                  <span>{step.means}</span>
                  {step.waitingCount > 0 ? <button type="button" className="font-bold text-[#096B4A] hover:underline" aria-expanded={open === step.key} onClick={() => setOpen(open === step.key ? "" : step.key)}>{open === step.key ? "Hide" : `See ${step.waitingCount} waiting here`}</button> : null}
                </div>
                {open === step.key ? (
                  <div className="mt-3">
                    <DataTable
                      rows={step.waiting} rowKey={(row) => row.vendorId}
                      columns={[
                        { key: "store", header: "Kitchen", render: (row) => <TextLink href={`/kitchens?kitchen=${encodeURIComponent(row.vendorId)}`}>{row.storeName}</TextLink> },
                        { key: "since", header: "Started", render: (row) => `${formatDate(row.startedAt)}, ${row.days} ${row.days === 1 ? "day" : "days"} ago` },
                        { key: "reminded", header: "Last reminder", render: (row) => (row.remindedAt ? formatDate(row.remindedAt) : "None") },
                        { key: "act", header: "", render: (row) => (canAct && step.nudge ? <Button variant="secondary" className="h-9 px-3" onClick={() => remind(row.vendorId, row.storeName, step.nudge ?? "")}>Send reminder</Button> : step.nudge ? null : "Waiting for Eki") },
                      ]}
                    />
                    {step.waitingCount > step.waiting.length ? <p className="mt-2 text-sm text-slate-500">Showing the {step.waiting.length} that started first.</p> : null}
                  </div>
                ) : null}
              </li>
            ))}
          </ol>
        )}
      </Card>
      <div className="grid gap-4 md:grid-cols-2">
        <QueueTile label="Still selling after 60 days" value={`${data.day60.selling} of ${data.day60.of}`} hint="Kitchens at least 60 days old with an order after day 60" />
        <QueueTile label="Paying after 90 days" value={`${data.day90.paying} of ${data.day90.of}`} hint="Kitchens at least 90 days old on a paid plan now" />
      </div>
      {confirm.dialog}
    </div>
  );
}

function Sales({ days }: { days: string }) {
  const [data, setData] = useState<KitchenSales | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      setError("");
      setData(await homeCookAPI.sales(Number(days)));
    } catch (err) {
      setError(messageOf(err, "Could not load sales"));
    }
  }, [days]);
  useEffect(() => { void load(); }, [load]);

  if (error) return <ErrorPanel message={error} onRetry={() => void load()} />;
  if (!data) return <LoadingPanel label="Loading sales…" />;
  const { waitlists, polls } = data.demand;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-black text-[#101820]">Paid sales by type</h2>
        <Button variant="secondary" onClick={() => downloadCsv(`eki-sales-${data.days}-days.csv`, data.types.map((row) => ({ Type: row.label, Orders: row.orders, Sales: formatTotals(row.sales), "Eki fees": formatTotals(row.fees), Refunds: formatTotals(row.refunds) })))}>Export CSV</Button>
      </div>
      <DataTable
        rows={data.types} rowKey={(row) => row.key}
        columns={[
          { key: "type", header: "Type", render: (row) => <strong>{row.label}</strong> },
          { key: "orders", header: "Orders", render: (row) => row.orders },
          { key: "sales", header: "Sales", render: (row) => formatTotals(row.sales) },
          { key: "fees", header: "Eki fees", render: (row) => formatTotals(row.fees) },
          { key: "refunds", header: "Refunded", render: (row) => formatTotals(row.refunds) },
        ]}
      />
      <p className="text-sm text-slate-500">Sales are what buyers paid, by currency. Refunds are those finished in this period. Orders recorded by hand aren&apos;t included.</p>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <QueueTile label="Buyers who came back" value={`${data.buyers.percent}%`} hint={`${data.buyers.repeat} of ${data.buyers.total} buyers ordered twice or more`} />
        <QueueTile label="Web checkouts paid" value={`${data.web.percent}%`} hint={`${data.web.paid} of ${data.web.started} started`} />
        <QueueTile label="Portions sold" value={`${data.places.portions.percent}%`} hint={`${data.places.portions.used} of ${data.places.portions.of} on past cooking days`} />
        <QueueTile label="Seats sold" value={`${data.places.seats.percent}%`} hint={`${data.places.seats.used} of ${data.places.seats.of} at past events`} />
        <QueueTile label="Meal box plans" value={data.plans.active} hint={`Running now, ${data.plans.paused} paused`} />
        <QueueTile label="Waiting list to order" value={`${waitlists.bought} of ${waitlists.told}`} hint={`Bought after the alert. ${waitlists.joined} joined`} />
        <QueueTile label="Poll to order" value={`${polls.bought} of ${polls.told}`} hint={`Bought after the alert. ${polls.joined} asked to be told`} />
        <QueueTile label="Seller campaigns" value={data.campaigns.app + data.campaigns.email} hint={`Sent: ${data.campaigns.app} in the app, ${data.campaigns.email} by email. ${data.campaigns.opened} opened`} />
      </div>
      <Card className="space-y-3">
        <h3 className="text-lg font-black text-[#101820]">How buyers find and follow stores</h3>
        <p className="text-sm text-slate-700"><strong>Shared links opened:</strong> {list(data.shares.map((row) => ({ name: row.place, count: row.visits })))}</p>
        <p className="text-sm text-slate-700"><strong>New followers:</strong> {list(data.follows.map((row) => ({ name: SOURCES[row.source] ?? row.source, count: row.count })))}</p>
        <p className="text-sm text-slate-700"><strong>Said yes to offers by email:</strong> {list(data.permissions.given.map((row) => ({ name: SOURCES[row.source] ?? row.source, count: row.count })))}. Stopped: {data.permissions.stopped}</p>
      </Card>
    </div>
  );
}

function KitchenNumbers() {
  const [days, setDays] = useState("30");
  const [tab, setTab] = useState("activation");
  return (
    <div className="space-y-6">
      <PageHeader title="Activation and sales" subtitle="How new kitchens get to their first orders, and what each way of selling brings in." />
      <div className="flex flex-wrap justify-between gap-3">
        <StatusTabs tabs={[{ key: "activation", label: "Activation" }, { key: "sales", label: "Sales" }]} active={tab} onChange={setTab} />
        <StatusTabs tabs={PERIODS} active={days} onChange={setDays} />
      </div>
      {tab === "activation" ? <Activation days={days} /> : <Sales days={days} />}
    </div>
  );
}

export default function KitchenNumbersPage() {
  return <ProtectedRoute><AdminLayout><KitchenNumbers /></AdminLayout></ProtectedRoute>;
}
