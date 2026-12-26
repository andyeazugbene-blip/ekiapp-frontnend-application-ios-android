"use client";

import { useCallback, useEffect, useState } from "react";
import AdminLayout from "@/components/AdminLayout";
import ProtectedRoute from "@/components/ProtectedRoute";
import { Badge, ErrorPanel, LoadingPanel, PageHeader, TextLink } from "@/components/AdminUI";
import { DataTable, Pagination, SearchInput, StatusTabs, formatDate } from "@/components/AdminKit";
import { APIError } from "@/lib/api";
import { homeCookAPI, type Membership, type MembershipList } from "@/lib/services/home-cook.api";

const STATE: Record<Membership["state"], { label: string; tone: "green" | "amber" | "red" | "gray" | "blue"; until: string }> = {
  ACTIVE: { label: "Active", tone: "green", until: "Renews" },
  TRIAL: { label: "Trial", tone: "blue", until: "Ends" },
  PAST_DUE: { label: "Payment failed", tone: "red", until: "Was due" },
  CANCELLED: { label: "Cancelled", tone: "gray", until: "Ended" },
  ENDED: { label: "Trial ended", tone: "gray", until: "Ended" },
  FREE: { label: "Free", tone: "gray", until: "" },
};
const VIEWS = [
  { key: "TRIAL", label: "Trials" }, { key: "ACTIVE", label: "Active" }, { key: "PAST_DUE", label: "Payment failed" }, { key: "CANCELLED", label: "Cancelled or ended" },
  { key: "OFFER", label: "Free months and discounts" }, { key: "PROMO", label: "Promotional months" }, { key: "FAIR_USE", label: "At the fair-use limit" },
];

function Memberships() {
  const [show, setShow] = useState("ALL");
  const [typed, setTyped] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<MembershipList | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { const timer = setTimeout(() => { setQ(typed.trim()); setPage(1); }, 350); return () => clearTimeout(timer); }, [typed]);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      setError("");
      setData(await homeCookAPI.memberships({ show, q, page }));
    } catch (err) {
      setError(err instanceof APIError ? err.message : "Could not load memberships");
    } finally {
      setLoading(false);
    }
  }, [show, q, page]);
  useEffect(() => { void load(); }, [load]);

  return (
    <div className="space-y-6">
      <PageHeader title="Memberships and usage" subtitle="Sellers on a trial or a paid plan, free months and discounts you gave, and sellers who reached the fair-use limit." />
      <StatusTabs tabs={[{ key: "ALL", label: "All" }, ...VIEWS.map((view) => ({ ...view, count: data?.tiles[view.key] ?? null }))]} active={show} onChange={(key) => { setShow(key); setPage(1); }} />
      <SearchInput value={typed} onChange={setTyped} placeholder="Search by store name or email" />
      {error ? <ErrorPanel message={error} onRetry={() => void load()} /> : !data ? <LoadingPanel label="Loading memberships…" /> : (
        <>
          <DataTable
            rows={data.rows} rowKey={(row) => row.vendorId} loading={loading} emptyTitle="No sellers here"
            columns={[
              { key: "store", header: "Seller", render: (row) => <TextLink href={`/vendors/${row.vendorId}`}>{row.storeName}</TextLink> },
              { key: "plan", header: "Plan", render: (row) => row.plan },
              { key: "state", header: "Status", render: (row) => <Badge tone={STATE[row.state].tone}>{STATE[row.state].label}</Badge> },
              { key: "until", header: "Date", render: (row) => (row.until ? `${STATE[row.state].until} ${formatDate(row.until)}` : "None") },
              { key: "usage", header: "Usage", render: (row) => <span>{row.liveListings} live {row.liveListings === 1 ? "listing" : "listings"}, {row.campaigns} of {data.campaignLimit} campaigns{row.overFairUse ? <span className="ml-2"><Badge tone="amber">Limit reached</Badge></span> : null}</span> },
              { key: "offer", header: "Offer", render: (row) => (row.offer ? <span>{row.offer.text}<span className="block text-xs text-slate-500">{row.offer.unsure ? "Check needed" : row.offer.until ? `${row.offer.waiting ? "Use by" : "Until"} ${formatDate(row.offer.until)}` : "Until you stop it"}</span></span> : "None") },
              { key: "months", header: "Months given", render: (row) => row.promoMonths },
              { key: "act", header: "", render: (row) => <TextLink href={`/vendors/${row.vendorId}#offers`}>Free months or discount</TextLink> },
            ]}
          />
          <Pagination hasPrev={page > 1} hasNext={page * data.pageSize < data.total} onPrev={() => setPage(page - 1)} onNext={() => setPage(page + 1)} shown={data.rows.length} total={data.total} loading={loading} />
          <p className="text-sm text-slate-500">To give free months or a discount to a seller who isn&apos;t in this list, open them in <TextLink href="/vendors">Vendors</TextLink>.</p>
          <p className="text-sm text-slate-500">Paying sellers get a rewarded month as a credit on their next invoice, from Growth programmes.</p>
        </>
      )}
    </div>
  );
}

export default function MembershipsPage() {
  return <ProtectedRoute><AdminLayout><Memberships /></AdminLayout></ProtectedRoute>;
}
