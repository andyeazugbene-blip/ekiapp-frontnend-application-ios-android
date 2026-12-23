"use client";

import { useCallback, useEffect, useState } from "react";
import AdminLayout from "@/components/AdminLayout";
import ProtectedRoute from "@/components/ProtectedRoute";
import { Card, ErrorPanel, LoadingPanel, PageHeader } from "@/components/AdminUI";
import { KeyValue, StatusTabs } from "@/components/AdminKit";
import { APIError } from "@/lib/api";
import { homeCookAPI, type BothSidesTotals } from "@/lib/services/home-cook.api";

const PERIODS = [{ key: "7", label: "7 days" }, { key: "30", label: "30 days" }, { key: "90", label: "90 days" }, { key: "365", label: "A year" }];

/** Whether cooks also sell foodstuffs, and whether buyers take kits or the cooked dish. */
function BothSides() {
  const [days, setDays] = useState("30");
  const [totals, setTotals] = useState<BothSidesTotals | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      setError("");
      setTotals(await homeCookAPI.bothSides(Number(days)));
    } catch (err) {
      setError(err instanceof APIError ? err.message : "Could not load these totals");
    }
  }, [days]);
  useEffect(() => { void load(); }, [load]);

  return (
    <div className="space-y-6">
      <PageHeader title="Both sides and kits" subtitle="Sellers with foodstuffs and cooked food in one store, and how their ingredient kits sell. Test stores aren't counted." />
      <StatusTabs tabs={PERIODS} active={days} onChange={setDays} />
      {error ? <ErrorPanel message={error} onRetry={() => void load()} /> : !totals ? <LoadingPanel label="Loading totals…" /> : (
        <>
          <Card className="space-y-4">
            <h2 className="text-xl font-black text-[#101820]">Now</h2>
            <KeyValue items={[
              { label: "Approved cooks", value: String(totals.approvedCooks) },
              { label: "Cooks who also sell foodstuffs", value: String(totals.sellersOfBoth) },
              { label: "Kits on sale", value: String(totals.kitsOnSale) },
            ]} />
          </Card>
          <Card className="space-y-4">
            <h2 className="text-xl font-black text-[#101820]">In this period</h2>
            <KeyValue items={[
              { label: "Paid checkouts with both", value: String(totals.ordersWithBoth) },
              { label: "Kit orders", value: String(totals.kitOrders) },
              { label: "Orders for the same dishes, cooked", value: String(totals.dishOrders) },
            ]} />
          </Card>
        </>
      )}
    </div>
  );
}

export default function BothSidesPage() {
  return <ProtectedRoute><AdminLayout><BothSides /></AdminLayout></ProtectedRoute>;
}
