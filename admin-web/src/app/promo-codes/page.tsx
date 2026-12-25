"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import AdminLayout from "@/components/AdminLayout";
import ProtectedRoute from "@/components/ProtectedRoute";
import { Badge, Button, Card, LoadingPanel, PageHeader } from "@/components/AdminUI";
import { Banner, DataTable, Pagination, SearchInput, StatusTabs, formatDateTime, useConfirm, type Column } from "@/components/AdminKit";
import { usePermissions } from "@/lib/hooks/usePermissions";
import { promoCodesAPI } from "@/lib/services/promo-codes.api";
import { vendorsAPI } from "@/lib/services/vendors.api";
import { APIError } from "@/lib/api";
import { PromoCode, Vendor } from "@/types";

type PromoTypeOption = "PERCENTAGE" | "FIXED_AMOUNT";

const PAGE_SIZE = 25;
const SHOW_TABS = [{ key: "active", label: "On" }, { key: "paused", label: "Paused" }, { key: "all", label: "All" }];

const EMPTY_FORM = {
  vendorId: "",
  code: "",
  type: "PERCENTAGE" as PromoTypeOption,
  value: "10",
  minOrderAmount: "",
  maxUses: "",
  validFrom: "",
  validUntil: "",
};

export default function PromoCodesPage() {
  const confirm = useConfirm();
  // Backend: list = promos.read, create / pause / extend = promos.mutate.
  const { has, loading: permLoading } = usePermissions();
  const canMutate = has("promos.mutate");
  const [promoCodes, setPromoCodes] = useState<PromoCode[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [storeSearch, setStoreSearch] = useState("");
  const [storesFailed, setStoresFailed] = useState(false);
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState("");
  const [show, setShow] = useState("active");
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState(EMPTY_FORM);

  const loadPromoCodes = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const items = await promoCodesAPI.getPromoCodes();
      setPromoCodes(items);
    } catch (err) {
      if (err instanceof APIError) {
        setError(err.message);
      } else {
        setError("Failed to load promo codes");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPromoCodes();
  }, [loadPromoCodes]);

  // The server searches every store, so none is missing however many there are.
  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      vendorsAPI.findStores(storeSearch)
        .then((items) => { if (active) { setVendors(items); setStoresFailed(false); } })
        .catch(() => { if (active) setStoresFailed(true); });
    }, 300);
    return () => { active = false; clearTimeout(timer); };
  }, [storeSearch]);

  const activeCount = useMemo(
    () => promoCodes.filter((promo) => promo.isActive).length,
    [promoCodes],
  );
  const matching = useMemo(() => {
    const words = search.trim().toLowerCase();
    return promoCodes.filter((promo) =>
      (show === "all" || promo.isActive === (show === "active")) && `${promo.code} ${promo.storeName ?? ""}`.toLowerCase().includes(words));
  }, [promoCodes, search, show]);
  const rows = matching.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

  const columns: Column<PromoCode>[] = [
    { key: "code", header: "Code", render: (promo) => <span className="font-black text-slate-900">{promo.code}</span> },
    { key: "store", header: "Store", render: (promo) => <span className="block max-w-[16rem] truncate" title={promo.storeName}>{promo.storeName || promo.storeSlug || "Store name missing"}</span> },
    {
      key: "offer", header: "Offer",
      render: (promo) => (
        <div>
          <p className="font-semibold">{promo.type === "PERCENTAGE" ? `${promo.value}% off` : `${(promo.value / 100).toFixed(2)} off`}</p>
          {promo.minOrderAmount ? <p className="text-xs text-slate-500">Spend {promo.minOrderAmount.toFixed(2)} or more</p> : null}
        </div>
      ),
    },
    { key: "used", header: "Used", render: (promo) => <span className="whitespace-nowrap">{promo.usedCount}{promo.maxUses ? ` of ${promo.maxUses}` : ""}</span> },
    { key: "valid", header: "Ends", render: (promo) => <span className="text-xs font-semibold text-slate-600">{promo.validUntil ? formatDateTime(promo.validUntil) : "No end date"}</span> },
    { key: "status", header: "Status", render: (promo) => <Badge tone={promo.isActive ? "green" : "gray"}>{promo.isActive ? "On" : "Paused"}</Badge> },
    {
      key: "actions", header: "", className: "text-right",
      render: (promo) => canMutate ? (
        <div className="flex justify-end gap-2">
          <Button variant={promo.isActive ? "ghost" : "secondary"} className="h-9 px-3" onClick={() => void handleTogglePromoCode(promo)}>{promo.isActive ? "Pause" : "Turn on"}</Button>
          <Button variant="ghost" className="h-9 whitespace-nowrap px-3" onClick={() => void handleExtendPromoCode(promo)}>Extend 30 days</Button>
        </div>
      ) : null,
    },
  ];

  const handleCreatePromoCode = async () => {
    if (!form.code.trim()) {
      setError("Promo code is required");
      return;
    }
    if (!form.vendorId) {
      setError("Choose the store this promo code belongs to");
      return;
    }

    const discount = Number(form.value);
    if (!Number.isFinite(discount) || discount <= 0 || (form.type === "FIXED_AMOUNT" ? Math.round(discount * 100) < 1 : !Number.isInteger(discount) || discount > 100)) {
      setError(form.type === "PERCENTAGE" ? "Percentage must be a whole number from 1 to 100" : "Enter a discount amount greater than zero");
      return;
    }
    setError("");
    confirm.ask(
      { title: `Create promo code ${form.code.trim().toUpperCase()}?`, confirmLabel: "Create", tone: "primary", description: "The reason is recorded in the audit log." },
      async (reason) => {
        setSubmitting(true);
        try {
          await promoCodesAPI.createPromoCode({
            vendorId: form.vendorId,
            code: form.code,
            type: form.type,
            // Percentage is a whole number; a fixed amount is typed in major units and stored in minor units.
            value: form.type === "FIXED_AMOUNT" ? Math.round(discount * 100) : discount,
            minOrderAmount: form.minOrderAmount ? Number(form.minOrderAmount) : undefined,
            maxUses: form.maxUses ? Number(form.maxUses) : undefined,
            // datetime-local has no zone: interpret it in the browser's zone and send an unambiguous ISO instant.
            validFrom: form.validFrom ? new Date(form.validFrom).toISOString() : undefined,
            validUntil: form.validUntil ? new Date(form.validUntil).toISOString() : undefined,
            reason,
          });
          setForm(EMPTY_FORM);
          setCreating(false);
          await loadPromoCodes();
        } finally {
          setSubmitting(false);
        }
      },
    );
  };

  const handleTogglePromoCode = async (promo: PromoCode) => {
    confirm.ask(
      { title: `${promo.isActive ? "Deactivate" : "Activate"} ${promo.code}?`, confirmLabel: promo.isActive ? "Deactivate" : "Activate", tone: promo.isActive ? "danger" : "primary" },
      async (reason) => {
        await promoCodesAPI.updatePromoCode(promo.id, { isActive: !promo.isActive }, reason);
        await loadPromoCodes();
      },
    );
  };

  const handleExtendPromoCode = async (promo: PromoCode) => {
    const targetDate = new Date();
    targetDate.setDate(targetDate.getDate() + 30);

    confirm.ask(
      { title: `Extend ${promo.code} by 30 days?`, confirmLabel: "Extend", tone: "primary" },
      async (reason) => {
        await promoCodesAPI.updatePromoCode(promo.id, { validUntil: targetDate.toISOString() }, reason);
        await loadPromoCodes();
      },
    );
  };

  return (
    <ProtectedRoute>
      <AdminLayout>
        <div className="space-y-6">
          {confirm.dialog}
          <PageHeader
            title="Promo codes"
            subtitle={`Codes buyers type at one store's checkout. ${activeCount} on now. Amounts are in the store's own currency.`}
            actions={canMutate && !creating ? <Button onClick={() => setCreating(true)}>New promo code</Button> : null}
          />

          {error ? (
            <div className="rounded border border-red-200 bg-red-50 px-4 py-3 text-red-700">
              {error}
            </div>
          ) : null}
          {!permLoading && !canMutate ? <Banner tone="info">Your role can view promo codes but cannot create or change them.</Banner> : null}

          {canMutate && creating ? (
            <Card className="max-w-3xl">
              <h2 className="text-lg font-semibold text-gray-900">Create promo code</h2>
              <div className="mt-4 space-y-4">
                <div>
                  <label className="mb-2 block text-sm font-medium text-gray-700">Store</label>
                  <input
                    type="search"
                    aria-label="Search stores"
                    value={storeSearch}
                    onChange={(event) => { setStoreSearch(event.target.value); setForm((current) => ({ ...current, vendorId: "" })); }}
                    placeholder="Search by store name, email or city"
                    className="mb-2 w-full rounded-md border border-gray-300 px-3 py-2 text-gray-900 focus:border-primary-500 focus:outline-none focus:ring-primary-500"
                  />
                  <select
                    aria-label="Store"
                    value={form.vendorId}
                    onChange={(event) => setForm((current) => ({ ...current, vendorId: event.target.value }))}
                    className="w-full rounded-md border border-gray-300 px-3 py-2 text-gray-900 focus:border-primary-500 focus:outline-none focus:ring-primary-500"
                  >
                    <option value="">{vendors.length === 0 ? "No store found" : "Choose a store"}</option>
                    {vendors.map((vendor) => (
                      <option key={vendor.id} value={vendor.id}>
                        {vendor.storeName} {vendor.storeSlug ? `(${vendor.storeSlug})` : ""}
                      </option>
                    ))}
                  </select>
                  {storesFailed ? <p role="alert" className="mt-1 text-sm text-red-700">The stores couldn&apos;t be loaded. Type in the search box to try again.</p> : null}
                </div>

                <div>
                  <label className="mb-2 block text-sm font-medium text-gray-700">Code</label>
                  <input
                    type="text"
                    value={form.code}
                    onChange={(event) => setForm((current) => ({ ...current, code: event.target.value.toUpperCase() }))}
                    placeholder="WELCOME10"
                    className="w-full rounded-md border border-gray-300 px-3 py-2 text-gray-900 focus:border-primary-500 focus:outline-none focus:ring-primary-500"
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-2 block text-sm font-medium text-gray-700">Type</label>
                    <select
                      value={form.type}
                      onChange={(event) =>
                        setForm((current) => ({ ...current, type: event.target.value as PromoTypeOption }))
                      }
                      className="w-full rounded-md border border-gray-300 px-3 py-2 text-gray-900 focus:border-primary-500 focus:outline-none focus:ring-primary-500"
                    >
                      <option value="PERCENTAGE">Percentage</option>
                      <option value="FIXED_AMOUNT">Fixed amount</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-2 block text-sm font-medium text-gray-700">
                      {form.type === "PERCENTAGE" ? "Discount % (whole number)" : "Discount amount (store currency)"}
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={form.value}
                      onChange={(event) => setForm((current) => ({ ...current, value: event.target.value }))}
                      className="w-full rounded-md border border-gray-300 px-3 py-2 text-gray-900 focus:border-primary-500 focus:outline-none focus:ring-primary-500"
                    />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-2 block text-sm font-medium text-gray-700">Min order amount</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={form.minOrderAmount}
                      onChange={(event) =>
                        setForm((current) => ({ ...current, minOrderAmount: event.target.value }))
                      }
                      placeholder="Optional"
                      className="w-full rounded-md border border-gray-300 px-3 py-2 text-gray-900 focus:border-primary-500 focus:outline-none focus:ring-primary-500"
                    />
                  </div>
                  <div>
                    <label className="mb-2 block text-sm font-medium text-gray-700">Max uses</label>
                    <input
                      type="number"
                      min="1"
                      value={form.maxUses}
                      onChange={(event) => setForm((current) => ({ ...current, maxUses: event.target.value }))}
                      placeholder="Optional"
                      className="w-full rounded-md border border-gray-300 px-3 py-2 text-gray-900 focus:border-primary-500 focus:outline-none focus:ring-primary-500"
                    />
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-2 block text-sm font-medium text-gray-700">Valid from (your time zone)</label>
                    <input
                      type="datetime-local"
                      value={form.validFrom}
                      onChange={(event) => setForm((current) => ({ ...current, validFrom: event.target.value }))}
                      className="w-full rounded-md border border-gray-300 px-3 py-2 text-gray-900 focus:border-primary-500 focus:outline-none focus:ring-primary-500"
                    />
                  </div>
                  <div>
                    <label className="mb-2 block text-sm font-medium text-gray-700">Valid until (your time zone)</label>
                    <input
                      type="datetime-local"
                      value={form.validUntil}
                      onChange={(event) => setForm((current) => ({ ...current, validUntil: event.target.value }))}
                      className="w-full rounded-md border border-gray-300 px-3 py-2 text-gray-900 focus:border-primary-500 focus:outline-none focus:ring-primary-500"
                    />
                  </div>
                </div>

                <div className="flex gap-3">
                  <Button onClick={() => void handleCreatePromoCode()} disabled={submitting}>{submitting ? "Creating…" : "Create promo code"}</Button>
                  <Button variant="ghost" onClick={() => { setCreating(false); setForm(EMPTY_FORM); setError(""); }}>Cancel</Button>
                </div>
              </div>
            </Card>
          ) : null}

          <Card className="space-y-4">
            <SearchInput value={search} onChange={(value) => { setSearch(value); setPage(0); }} placeholder="Search by code or store" />
            <StatusTabs tabs={SHOW_TABS} active={show} onChange={(key) => { setShow(key); setPage(0); }} />
            {loading ? <LoadingPanel label="Loading promo codes…" /> : (
              <>
                <DataTable columns={columns} rows={rows} rowKey={(promo) => promo.id} emptyTitle={promoCodes.length === 0 ? "No promo codes yet" : "No promo code matches"} />
                {matching.length > PAGE_SIZE ? (
                  <Pagination hasPrev={page > 0} hasNext={(page + 1) * PAGE_SIZE < matching.length} onPrev={() => setPage(page - 1)} onNext={() => setPage(page + 1)} shown={rows.length} total={matching.length} />
                ) : null}
              </>
            )}
          </Card>
        </div>
      </AdminLayout>
    </ProtectedRoute>
  );
}
