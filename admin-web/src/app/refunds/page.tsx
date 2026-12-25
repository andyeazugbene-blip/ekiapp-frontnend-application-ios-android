"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import AdminLayout from "@/components/AdminLayout";
import { ErrorPanel, LoadingPanel, TwoFactorModal } from "@/components/AdminUI";
import ProtectedRoute from "@/components/ProtectedRoute";
import { APIError } from "@/lib/api";
import { Pagination, formatDateTime, formatMinor, useConfirm } from "@/components/AdminKit";
import { usePermissions } from "@/lib/hooks/usePermissions";
import { useTwoFactorAction } from "@/lib/hooks/useTwoFactorAction";
import { localPaymentsAPI } from "@/lib/services/local-payments.api";
import { providerName } from "@/lib/services/money.api";
import { ordersAPI, AdminRefundListItem } from "@/lib/services/orders.api";

type TabKey = "all" | "requested" | "processing" | "completed" | "failed" | "rejected";

function StatCard({ label, value, color }: { label: string; value: string | number; color?: string }) {
  return (
    <div className="rounded-2xl border border-slate-100 bg-white px-4 py-3.5">
      <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">{label}</p>
      <p className={`mt-1 text-2xl font-black ${color ?? "text-[#101820]"}`}>{value}</p>
    </div>
  );
}

function RefundStatusBadge({ status, provider, needsAnswer }: Pick<AdminRefundListItem, "status" | "provider" | "needsAnswer">) {
  if (needsAnswer) return <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-700">Needs an answer</span>;
  if (status === "REQUESTED") return <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-600">Awaiting 2nd admin</span>;
  if (status === "PROCESSING") return <span className="rounded-full bg-sky-50 px-2.5 py-1 text-[11px] font-bold text-sky-600">Processing at {providerName(provider)}</span>;
  if (status === "FAILED") return <span className="rounded-full bg-red-50 px-2.5 py-1 text-[11px] font-bold text-red-600">Failed</span>;
  if (status === "COMPLETED") return <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-600">Completed</span>;
  return <span className="rounded-full bg-red-50 px-2.5 py-1 text-[11px] font-bold text-red-500">Rejected</span>;
}

/**
 * Real refund history — every row here comes from either a real AuditLog
 * "ORDER_REFUNDED" entry (a refund that actually executed against the
 * payment provider) or a real, still-open AdminApproval four-eyes request
 * (see GET /api/admin/refunds). No client-side stat is invented: there is
 * no "under review" percentage, no synthetic "REF-001" id, no fixed
 * "avg resolution" string — only counts and figures the backend actually
 * returns. A REQUESTED row can only be decided from the Approvals queue
 * (a second, different admin) — that decision flow lives at /approvals,
 * not duplicated here.
 */
export default function RefundsPage() {
  const [items, setItems] = useState<AdminRefundListItem[]>([]);
  const [counts, setCounts] = useState({ requested: 0, rejected: 0, completed: 0, processing: 0, failed: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState<TabKey>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);
  const perPage = 10;
  const { has } = usePermissions();
  const canAnswer = has("payments.mutate");
  const confirm = useConfirm();
  const twoFactor = useTwoFactorAction();

  const loadRefunds = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const res = await ordersAPI.listRefunds();
      setItems(res.items);
      setCounts(res.counts);
    } catch (err) {
      setError(err instanceof APIError ? err.message : "Failed to load refunds");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadRefunds(); }, [loadRefunds]);

  const unanswered = items.filter((i) => i.needsAnswer);
  const answer = (item: AdminRefundListItem, sent: boolean) => confirm.ask(
    {
      title: sent ? "This refund was sent?" : "This refund was not sent?",
      tone: sent ? "primary" : "danger",
      confirmLabel: sent ? "It was sent" : "It was not sent",
      description: sent
        ? `Only confirm if you can see ${formatMinor(item.amount, item.currency)} going back to the buyer in ${providerName(item.provider)}'s dashboard. The buyer is told it is on its way.`
        : `Only confirm if ${providerName(item.provider)}'s dashboard shows no refund. It can then be tried again, so a mistake here could pay the buyer twice.`,
      reasonLabel: "What you saw there (recorded in the audit log)",
    },
    async (reason) => { await twoFactor.run(async (code) => { await localPaymentsAPI.answerRefund(item.id, sent, reason, code); await loadRefunds(); }); },
  );

  const filtered = useMemo(() => {
    let list = items;
    if (activeTab !== "all") {
      const statusFor: Record<Exclude<TabKey, "all">, AdminRefundListItem["status"]> = {
        requested: "REQUESTED", processing: "PROCESSING", completed: "COMPLETED", failed: "FAILED", rejected: "REJECTED",
      };
      list = list.filter((i) => i.status === statusFor[activeTab]);
    }
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      list = list.filter((i) =>
        i.orderNumber.toLowerCase().includes(q) ||
        (i.buyerName ?? "").toLowerCase().includes(q) ||
        (i.vendorName ?? "").toLowerCase().includes(q),
      );
    }
    return list;
  }, [items, activeTab, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
  const paged = filtered.slice((page - 1) * perPage, page * perPage);

  const tabs: { key: TabKey; label: string; count: number }[] = [
    { key: "all", label: "All", count: items.length },
    { key: "requested", label: "Awaiting approval", count: counts.requested },
    { key: "processing", label: "Processing", count: counts.processing },
    { key: "completed", label: "Completed", count: counts.completed },
    { key: "failed", label: "Failed", count: counts.failed },
    { key: "rejected", label: "Rejected", count: counts.rejected },
  ];

  return (
    <ProtectedRoute>
      <AdminLayout>
        {loading ? <LoadingPanel label="Loading refunds..." /> : (
          <div className="space-y-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h1 className="text-4xl font-black tracking-[-0.02em] text-[#101820]">Refunds</h1>
                <p className="text-[13px] text-slate-400">
                  {counts.requested > 0 ? `${counts.requested} awaiting a second admin's decision` : "Nothing awaiting approval"}
                </p>
              </div>
              <div className="flex items-center rounded-xl border border-slate-200 bg-white px-3 py-2 gap-2">
                <svg className="h-4 w-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" /><path strokeLinecap="round" strokeWidth={2} d="m20 20-3.5-3.5" /></svg>
                <input value={searchQuery} onChange={(e) => { setSearchQuery(e.target.value); setPage(1); }} placeholder="Search order, buyer, vendor..." className="w-48 bg-transparent text-[13px] outline-none" />
              </div>
            </div>

            {error && <ErrorPanel message={error} onRetry={() => void loadRefunds()} />}

            {counts.requested > 0 && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-700">
                {counts.requested} refund{counts.requested === 1 ? "" : "s"} need{counts.requested === 1 ? "s" : ""} a second admin&apos;s decision.{" "}
                <Link href="/approvals" className="font-bold underline">Review in Approvals →</Link>
              </div>
            )}

            {twoFactor.error && !twoFactor.show2FAModal ? <ErrorPanel message={twoFactor.error} /> : null}

            {unanswered.length > 0 && (
              <section aria-label="Refunds that need an answer" className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
                <h2 className="text-[15px] font-black text-[#101820]">Did these refunds go?</h2>
                <p className="mt-1 text-[13px] text-slate-700">The payment company gave no clear answer, so they can&apos;t be tried again yet. Look the payment up in its dashboard, then say what you saw.</p>
                <ul className="mt-3 space-y-2">
                  {unanswered.map((item) => (
                    <li key={item.id} className="flex flex-col gap-3 rounded-xl border border-amber-100 bg-white p-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="text-[13px]">
                        <p className="font-bold text-slate-900"><Link href={`/orders/${item.orderId}`} className="hover:underline">{item.orderNumber}</Link> · {formatMinor(item.amount, item.currency)} · {providerName(item.provider)}</p>
                        <p className="text-slate-500">{item.buyerName || item.buyerEmail || "Buyer"} · {formatDateTime(item.createdAt)}{item.failureReason ? ` · ${item.failureReason}` : ""}</p>
                      </div>
                      {canAnswer ? (
                        <div className="flex gap-2">
                          <button onClick={() => answer(item, true)} className="rounded-xl bg-[#096B4A] px-4 py-2 text-[13px] font-bold text-white">It was sent</button>
                          <button onClick={() => answer(item, false)} className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-[13px] font-bold text-slate-700">It was not sent</button>
                        </div>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <StatCard label="Requested" value={counts.requested} color="text-amber-600" />
              <StatCard label="Completed" value={counts.completed} color="text-emerald-600" />
              <StatCard label="Rejected" value={counts.rejected} color="text-red-500" />
            </div>

            <div className="flex items-center gap-6 overflow-x-auto whitespace-nowrap border-b border-slate-100">
              {tabs.map((tab) => (
                <button key={tab.key} onClick={() => { setActiveTab(tab.key); setPage(1); }} className={`relative pb-3 text-[13px] font-semibold transition ${activeTab === tab.key ? "text-[#096B4A]" : "text-slate-400 hover:text-slate-600"}`}>
                  {tab.label} ({tab.count})
                  {activeTab === tab.key && <span className="absolute bottom-0 left-0 right-0 h-[3px] rounded-full bg-[#096B4A]" />}
                </button>
              ))}
            </div>

            <div className="rounded-2xl border border-slate-100 bg-white overflow-hidden">
              {paged.length === 0 ? (
                <div className="p-12 text-center text-sm text-slate-400">No refund records found</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full">
                    <thead>
                      <tr className="border-b border-slate-100 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        <th className="px-4 py-3.5">Order</th>
                        <th className="px-4 py-3.5">Buyer</th>
                        <th className="px-4 py-3.5">Vendor</th>
                        <th className="px-4 py-3.5">Reason</th>
                        <th className="px-4 py-3.5">Amount</th>
                        <th className="px-4 py-3.5">Status</th>
                        <th className="px-4 py-3.5">Date</th>
                        <th className="px-4 py-3.5">Requested by</th>
                      </tr>
                    </thead>
                    <tbody>
                      {paged.map((item) => (
                        <tr key={item.id} className="border-b border-slate-50 hover:bg-slate-50/50">
                          <td className="px-4 py-3.5 text-[12px] font-medium text-slate-700">
                            <Link href={`/orders/${item.orderId}`} className="hover:underline">{item.orderNumber}</Link>
                          </td>
                          <td className="px-4 py-3.5 text-[12px] text-slate-700">{item.buyerName || "—"}</td>
                          <td className="px-4 py-3.5 text-[12px] text-slate-700">{item.vendorName || "—"}</td>
                          <td className="px-4 py-3.5 text-[12px] text-slate-500">{item.reason || "—"}</td>
                          <td className="px-4 py-3.5 text-[12px] font-medium text-slate-800">
                            {item.amount != null ? formatMinor(item.amount, item.currency) : "—"}
                          </td>
                          <td className="px-4 py-3.5"><RefundStatusBadge status={item.status} provider={item.provider} needsAnswer={item.needsAnswer} /></td>
                          <td className="px-4 py-3.5 text-[12px] text-slate-500">{formatDateTime(item.createdAt)}</td>
                          <td className="px-4 py-3.5 text-[12px] text-slate-500">{item.requestedBy?.name ?? "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {filtered.length > 0 && (
              <Pagination
                hasPrev={page > 1} hasNext={page < totalPages} shown={paged.length} total={filtered.length}
                onPrev={() => setPage((p) => Math.max(1, p - 1))} onNext={() => setPage((p) => Math.min(totalPages, p + 1))}
              />
            )}
          </div>
        )}
        {confirm.dialog}
        <TwoFactorModal
          open={twoFactor.show2FAModal} code={twoFactor.code} onCodeChange={twoFactor.setCode}
          onSubmit={() => void twoFactor.submit2FA()} onCancel={twoFactor.cancel2FA} loading={twoFactor.loading} error={twoFactor.error}
        />
      </AdminLayout>
    </ProtectedRoute>
  );
}
