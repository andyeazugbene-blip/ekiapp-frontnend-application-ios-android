"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import AdminLayout from "@/components/AdminLayout";
import ProtectedRoute from "@/components/ProtectedRoute";
import { Badge, Button, Card, ErrorPanel, LoadingPanel, PageHeader, TextLink } from "@/components/AdminUI";
import { Banner, DataTable, KeyValue, ShortText, StatusTabs, formatDateTime, formatDateUtc, useConfirm, type Column } from "@/components/AdminKit";
import { APIError } from "@/lib/api";
import { usePermissions } from "@/lib/hooks/usePermissions";
import { homeCookAPI, type FoodReportDetail, type FoodReportRow, type FoodReportStatus } from "@/lib/services/home-cook.api";

const STATUS: Record<FoodReportStatus, string> = { OPEN: "New", CONTACTED: "Buyers told", RESOLVED: "Closed" };
const TONE: Record<FoodReportStatus, "red" | "amber" | "green"> = { OPEN: "red", CONTACTED: "amber", RESOLVED: "green" };
const KIND: Record<string, string> = {
  ILLNESS: "Someone is ill", ALLERGY: "Allergen problem", FOREIGN_OBJECT: "Something in the food", UNDERCOOKED: "Not cooked properly", STORAGE: "Wrong temperature", OTHER: "Something else",
};
const messageOf = (err: unknown, fallback: string) => (err instanceof APIError ? err.message : fallback);

function ReportView({ id, onBack }: { id: string; onBack: () => void }) {
  const canAct = usePermissions().has("verification.mutate");
  const confirm = useConfirm();
  const [report, setReport] = useState<FoodReportDetail | null>(null);
  const [error, setError] = useState("");
  const [assignError, setAssignError] = useState("");
  const load = useCallback(async () => {
    try {
      setError("");
      setReport(await homeCookAPI.foodReport(id));
    } catch (err) {
      setError(messageOf(err, "Could not load this report"));
    }
  }, [id]);
  useEffect(() => { void load(); }, [load]);

  const assign = async (value: string) => {
    try {
      setReport(await homeCookAPI.assignFoodReport(id, value || null));
    } catch (err) {
      setAssignError(messageOf(err, "Could not assign this report"));
    }
  };

  if (error) return <div className="space-y-4"><Button variant="ghost" onClick={onBack}>Back to reports</Button><ErrorPanel message={error} onRetry={() => void load()} /></div>;
  if (!report) return <LoadingPanel label="Loading report…" />;
  const act = (action: "TELL_BUYERS" | "RESOLVE" | "NOTE", ask: Parameters<typeof confirm.ask>[0]) =>
    confirm.ask({ ...ask, requireReason: true }, async (text) => setReport(await homeCookAPI.actOnFoodReport(id, action, text)));

  return (
    <div className="space-y-6">
      <Button variant="ghost" onClick={onBack}>Back to reports</Button>
      <Card className="space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-2xl font-black text-[#101820]">{KIND[report.kind] ?? report.kind}</h2>
            <p className="mt-1 text-sm text-slate-600">{report.meal?.title ?? "All meals"} · {report.storeName}</p>
          </div>
          <Badge tone={TONE[report.status]}>{STATUS[report.status]}</Badge>
        </div>
        <p className="whitespace-pre-line text-[#101820]">{report.description}</p>
        <KeyValue
          items={[
            { label: "Reported by", value: report.reportedBy === "COOK" ? "The cook" : "A buyer" },
            { label: "Reported", value: formatDateTime(report.createdAt) },
            { label: "Buyers got the food on", value: report.date ? formatDateUtc(report.date) : "Not known" },
            { label: "Batch", value: report.batch ? `${report.batch.code}, made ${formatDateUtc(report.batch.madeOn)}${report.batch.useBy ? `, use by ${formatDateUtc(report.batch.useBy)}` : ""}` : "Not recorded" },
            { label: "Meal", value: report.meal ? (report.meal.status === "LIVE" ? "On sale" : "Off the menu until this is closed") : "All meals" },
            { label: "Allergens listed", value: report.meal?.allergens.join(", ") || "None" },
          ]}
        />
        {report.adminNote ? <Banner tone="info" title="Note">{report.adminNote}</Banner> : null}
        <TextLink href={`/kitchens?kitchen=${encodeURIComponent(report.vendorId)}`}>Open the kitchen</TextLink>
        {canAct && report.status !== "RESOLVED" ? (
          <label className="flex flex-wrap items-center gap-3 text-sm font-bold text-[#101820]">
            Looked after by
            <select value={report.assignedToId ?? ""} onChange={(event) => { setAssignError(""); void assign(event.target.value); }} className="h-10 rounded-xl border border-slate-200 bg-white px-3 font-semibold">
              <option value="">Nobody yet</option>
              {report.team.map((admin) => <option key={admin.id} value={admin.id}>{admin.name}</option>)}
            </select>
          </label>
        ) : null}
        {assignError ? <Banner tone="danger">{assignError}</Banner> : null}
        {canAct ? (
          <div className="flex flex-wrap gap-3">
            {report.status !== "RESOLVED" && !report.buyersToldAt && report.orders.length > 0 ? (
              <Button variant="danger" onClick={() => act("TELL_BUYERS", { title: `Warn ${report.orders.length} ${report.orders.length === 1 ? "buyer" : "buyers"} now?`, description: "They get an email and an app alert titled “Important: please don't eat this food”. You can only send this once.", confirmLabel: "Send warning", tone: "danger", reasonLabel: "What buyers should know and do" })}>Warn the buyers</Button>
            ) : null}
            {report.status !== "RESOLVED" ? <Button onClick={() => act("RESOLVE", { title: "Close this report?", description: "The cook can put the meal back on sale.", confirmLabel: "Close report", tone: "primary", reasonLabel: "What you found and decided" })}>Close report</Button> : null}
            <Button variant="secondary" onClick={() => act("NOTE", { title: "Add a note", confirmLabel: "Save note", tone: "primary", reasonLabel: "Note for the team" })}>Add a note</Button>
          </div>
        ) : null}
        {report.buyersToldAt ? <p className="text-sm text-slate-600">Buyers were warned {formatDateTime(report.buyersToldAt)}.</p> : null}
      </Card>

      <h3 className="text-xl font-black text-[#101820]">Buyers who got this food</h3>
      <DataTable
        rows={report.orders}
        rowKey={(row) => row.id}
        emptyTitle="Nobody on Eki got this food"
        columns={[
          { key: "order", header: "Order", render: (row) => <TextLink href={`/orders/${row.id}`}>{row.orderNumber}</TextLink> },
          { key: "buyer", header: "Buyer", render: (row) => row.buyer },
          { key: "contact", header: "Contact", render: (row) => [row.email, row.phone].filter(Boolean).join(", ") },
        ]}
      />
      {report.outsideBuyers.length > 0 ? (
        <>
          <Banner tone="warning" title="The cook must call these buyers">They ordered from the cook directly, so Eki can&apos;t message them.</Banner>
          <DataTable
            rows={report.outsideBuyers}
            rowKey={(row) => row.reference}
            columns={[
              { key: "reference", header: "Order", render: (row) => row.reference },
              { key: "buyer", header: "Buyer", render: (row) => row.buyer },
              { key: "contact", header: "Contact", render: (row) => row.contact ?? "Not given" },
            ]}
          />
        </>
      ) : null}
      {confirm.dialog}
    </div>
  );
}

function ReportList({ onOpen }: { onOpen: (id: string) => void }) {
  const [status, setStatus] = useState<FoodReportStatus>("OPEN");
  const [rows, setRows] = useState<FoodReportRow[] | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      setError("");
      setRows(null);
      setRows(await homeCookAPI.foodReports(status));
    } catch (err) {
      setError(messageOf(err, "Could not load the reports"));
    }
  }, [status]);
  useEffect(() => { void load(); }, [load]);
  const columns: Column<FoodReportRow>[] = [
    { key: "kind", header: "Problem", render: (row) => <button type="button" className="text-left font-bold text-[#096B4A] hover:underline" onClick={() => onOpen(row.id)}>{KIND[row.kind] ?? row.kind}</button> },
    { key: "meal", header: "Meal", render: (row) => <ShortText text={row.meal ?? "All meals"} /> },
    { key: "store", header: "Kitchen", render: (row) => <ShortText text={row.storeName} /> },
    { key: "by", header: "Reported by", render: (row) => (row.reportedBy === "COOK" ? "Cook" : "Buyer") },
    { key: "who", header: "Looked after by", render: (row) => row.assignedTo ?? "Nobody yet" },
    { key: "at", header: "Reported", render: (row) => formatDateTime(row.createdAt) },
  ];
  return (
    <div className="space-y-5">
      <StatusTabs tabs={(Object.keys(STATUS) as FoodReportStatus[]).map((key) => ({ key, label: STATUS[key] }))} active={status} onChange={(key) => setStatus(key as FoodReportStatus)} />
      {error ? <ErrorPanel message={error} onRetry={() => void load()} /> : !rows ? <LoadingPanel label="Loading reports…" /> : <DataTable columns={columns} rows={rows} rowKey={(row) => row.id} emptyTitle="No reports here" />}
    </div>
  );
}

function FoodSafety() {
  const router = useRouter();
  const selected = useSearchParams().get("report");
  return (
    <div className="space-y-6">
      <PageHeader title="Incident centre" subtitle="Reports from cooks and buyers. The meal stays off sale until you close its report." />
      {selected ? <ReportView id={selected} onBack={() => router.push("/food-safety")} /> : <ReportList onOpen={(id) => router.push(`/food-safety?report=${encodeURIComponent(id)}`)} />}
    </div>
  );
}

export default function FoodSafetyPage() {
  return (
    <ProtectedRoute>
      <AdminLayout>
        <Suspense fallback={<LoadingPanel label="Loading…" />}><FoodSafety /></Suspense>
      </AdminLayout>
    </ProtectedRoute>
  );
}
