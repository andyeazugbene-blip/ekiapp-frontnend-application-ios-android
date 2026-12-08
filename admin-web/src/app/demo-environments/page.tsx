"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import AdminLayout from "@/components/AdminLayout";
import ProtectedRoute from "@/components/ProtectedRoute";
import { Badge, Button, Card, EmptyState, ErrorPanel, LoadingPanel, PageHeader } from "@/components/AdminUI";
import { Banner, formatDateTime, formatMinor, useConfirm } from "@/components/AdminKit";
import { usePermissions } from "@/lib/hooks/usePermissions";
import { APIError } from "@/lib/api";
import {
  demoEnvironmentsAPI,
  type DemoActionResult,
  type DemoCatalogue,
  type DemoEnvironmentRow,
  type DemoReminderResult,
} from "@/lib/services/demo-environments.api";

const ACTION_LABEL: Record<string, string> = {
  populate: "Populated",
  restore: "Restored",
  reset: "Reset",
  update_catalogue: "Catalogue updated",
};

function Figures({ row }: { row: DemoEnvironmentRow }) {
  const s = row.lastResult?.summary;
  if (!s) return <p className="text-sm text-slate-500">Not populated yet.</p>;
  const items = [
    ["Orders", s.orders],
    ["Customers", s.buyers],
    ["Products", s.products],
    ["Abandoned carts", s.abandonedCarts],
    ["Active subscriptions", s.activeSubscriptions],
    ["Community Buys", s.communityBuys],
    ["Revenue, 30 days", formatMinor(s.revenueLast30Days, s.currency)],
    ["Revenue, 90 days", formatMinor(s.revenueLast90Days, s.currency)],
  ] as const;
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-4">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt className="text-xs font-bold uppercase tracking-wide text-slate-500">{label}</dt>
          <dd className="font-black text-[#101820]">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

const REMINDER_LABEL: Record<string, string> = { CART_RECOVERY: "Abandoned cart", REORDER_REMINDER: "Reorder" };

const CHANNEL_LABEL: Record<string, string> = { in_app: "In-app", push: "Push", email: "Email", sms: "SMS", whatsapp: "WhatsApp" };

// Each run stores one entry per channel: { channel, status, statusDetail }.
function channelSummary(channels: unknown): string {
  if (!Array.isArray(channels) || channels.length === 0) return "—";
  return channels
    .map((entry) => {
      const { channel, status, statusDetail } = (entry ?? {}) as { channel?: string; status?: string; statusDetail?: string | null };
      const name = CHANNEL_LABEL[channel ?? ""] ?? channel ?? "channel";
      const state = String(status ?? "done").toLowerCase();
      return statusDetail ? `${name} ${state} (${statusDetail.replace(/_/g, " ")})` : `${name} ${state}`;
    })
    .join(", ");
}

function ReminderResults({ result, onClose }: { result: DemoReminderResult; onClose: () => void }) {
  const tally = new Map<string, number>();
  for (const run of result.runs) {
    const key = `${REMINDER_LABEL[run.type] ?? run.type}: ${run.status.toLowerCase()}${run.reason ? ` (${run.reason.replace(/_/g, " ")})` : ""}`;
    tally.set(key, (tally.get(key) ?? 0) + 1);
  }
  const shown = result.runs.slice(0, 60);
  return (
    <Card className="space-y-3 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-black">Reminders just run</h3>
        <Button variant="ghost" onClick={onClose}>Close</Button>
      </div>
      {result.runs.length === 0 ? (
        <p className="text-sm text-slate-600">Nothing was due: no demo customer has an open cart or a delivered order to reorder, or they were already reminded.</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {[...tally.entries()].map(([label, count]) => <Badge key={label} tone={label.includes("sent") && !label.includes("(") ? "green" : "gray"}>{count} · {label}</Badge>)}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-slate-500">
                <tr><th className="py-2 pr-4">Reminder</th><th className="py-2 pr-4">Customer</th><th className="py-2 pr-4">Result</th><th className="py-2 pr-4">Why not sent</th><th className="py-2">Channels</th></tr>
              </thead>
              <tbody>
                {shown.map((run) => (
                  <tr key={run.id} className="border-t border-slate-100">
                    <td className="py-2 pr-4">{REMINDER_LABEL[run.type] ?? run.type}</td>
                    <td className="py-2 pr-4">{run.recipientName ?? "—"}</td>
                    <td className="py-2 pr-4 font-bold">{run.status.toLowerCase()}</td>
                    <td className="py-2 pr-4">{run.reason ? run.reason.replace(/_/g, " ") : "—"}</td>
                    <td className="py-2 text-xs text-slate-600">{channelSummary(run.channels)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {result.runs.length > shown.length ? <p className="text-xs text-slate-500">And {result.runs.length - shown.length} more.</p> : null}
        </>
      )}
      <p className="text-xs text-slate-500">Only the wait before a reminder is skipped. Marketing consent, one-reminder-per-cart and delivery work as they do for real customers, and only this demo&apos;s customers can be reached.</p>
    </Card>
  );
}

function CatalogueEditor({ row, onSaved, onClose }: { row: DemoEnvironmentRow; onSaved: (result: DemoActionResult) => void; onClose: () => void }) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [photoUrl, setPhotoUrl] = useState("");
  const [uploading, setUploading] = useState(false);
  const c = useConfirm();

  useEffect(() => {
    demoEnvironmentsAPI.get(row.id)
      .then((env) => setText(JSON.stringify(env.catalogue, null, 2)))
      .catch((e) => setError(e instanceof Error ? e.message : "Could not load the catalogue"));
  }, [row.id]);

  const parse = (): DemoCatalogue | null => {
    try {
      return JSON.parse(text) as DemoCatalogue;
    } catch {
      setError("That isn't valid JSON. Check for a missing comma or quote.");
      return null;
    }
  };

  return (
    <Card className="space-y-3 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-black">Catalogue: {row.name}</h3>
        <Button variant="ghost" onClick={onClose}>Close</Button>
      </div>
      <p className="text-sm text-slate-600">
        Each product keeps its <code>key</code>, so changing details updates it in place. Removing a product unpublishes it. Prices are in pence. Saving doesn&apos;t touch the order history.
      </p>
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
        <label className="text-sm font-bold">
          Upload a product photo
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="ml-3 text-sm"
            disabled={uploading}
            onChange={async (event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              setUploading(true); setError("");
              try { setPhotoUrl(await demoEnvironmentsAPI.uploadPhoto(file)); }
              catch (e) { setError(e instanceof Error ? e.message : "Upload failed"); }
              finally { setUploading(false); event.target.value = ""; }
            }}
          />
        </label>
        {uploading ? <span className="text-sm text-slate-500">Uploading...</span> : null}
        {photoUrl ? (
          <span className="flex min-w-0 flex-1 items-center gap-2 text-sm">
            <code className="truncate">{photoUrl}</code>
            <Button variant="secondary" className="h-8 px-3" onClick={() => void navigator.clipboard.writeText(photoUrl)}>Copy link</Button>
          </span>
        ) : <span className="text-xs text-slate-500">Paste the link into that product&apos;s <code>images</code>.</span>}
      </div>
      <textarea
        value={text}
        onChange={(event) => setText(event.target.value)}
        spellCheck={false}
        aria-label="Catalogue JSON"
        className="h-[28rem] w-full rounded-xl border border-slate-200 p-3 font-mono text-xs"
      />
      {error ? <Banner tone="danger">{error}</Banner> : null}
      <div className="flex justify-end">
        <Button
          onClick={() => {
            setError("");
            const catalogue = parse();
            if (!catalogue) return;
            c.ask(
              { tone: "primary", title: "Apply this catalogue?", description: "Products update in place on the demo store. The order history stays as it is. Restore regenerates history with the new products.", confirmLabel: "Apply catalogue" },
              async (reason) => onSaved(await demoEnvironmentsAPI.saveCatalogue(row.id, catalogue, reason)),
            );
          }}
        >
          Apply catalogue
        </Button>
      </div>
      {c.dialog}
    </Card>
  );
}

export default function DemoEnvironmentsPage() {
  const { has } = usePermissions();
  const canMutate = has("users.mutate");
  const [rows, setRows] = useState<DemoEnvironmentRow[] | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [reminders, setReminders] = useState<{ id: string; result: DemoReminderResult } | null>(null);
  const [form, setForm] = useState({ email: "", password: "", storeName: "", ownerUserId: "" });
  const c = useConfirm();
  const passwordRef = useRef<HTMLInputElement>(null);

  const setPassword = (row: DemoEnvironmentRow) => c.ask(
    {
      tone: "primary",
      title: "Set the demo login password?",
      description: `Sets a new password for ${row.ownerEmail ?? "this demo login"}, unlocks it and signs out anyone using it. A demo address can't receive reset emails, so this is how to get back in.`,
      confirmLabel: "Set password",
      children: (
        <label className="block text-sm font-bold">
          New password (8+ characters)
          <input ref={passwordRef} type="password" autoComplete="new-password" className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-normal" />
        </label>
      ),
    },
    async (reason) => {
      const password = passwordRef.current?.value ?? "";
      if (password.length < 8) throw new Error("The password needs at least 8 characters.");
      await demoEnvironmentsAPI.setPassword(row.id, password, reason);
      setNotice(`Password set for ${row.ownerEmail ?? row.name}. Share it privately with whoever signs in.`);
    },
  );

  const load = useCallback(async () => {
    setError("");
    try { setRows(await demoEnvironmentsAPI.list()); }
    catch (e) { setError(e instanceof APIError ? e.message : "Could not load demo environments"); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const report = (verb: string, result: DemoActionResult) => {
    const failed = result.steps.filter((s) => !s.ok);
    setNotice(failed.length
      ? `${verb}, but ${failed.length} step${failed.length > 1 ? "s" : ""} didn't finish: ${failed.map((s) => `${s.label} (${s.detail ?? "failed"})`).join("; ")}`
      : `${verb}: ${result.summary.orders} orders from ${result.summary.buyers} customers.`);
    void load();
  };

  const sendReminders = (row: DemoEnvironmentRow) => c.ask(
    {
      tone: "primary",
      title: "Send reminders now?",
      description: "Runs the abandoned-cart and reorder reminders for this demo's customers straight away, instead of waiting hours. Customers who haven't agreed to marketing are skipped, and nobody gets the same reminder twice. Only demo customers can be reached.",
      confirmLabel: "Send reminders",
    },
    async (reason) => {
      const result = await demoEnvironmentsAPI.sendReminders(row.id, reason);
      setReminders({ id: row.id, result });
      const sent = result.runs.filter((run) => run.status === "SENT").length;
      setNotice(`Reminders run for ${row.name}: ${sent} sent, ${result.runs.length - sent} not sent.`);
    },
  );

  const act = (row: DemoEnvironmentRow, action: "populate" | "restore" | "reset") => {
    const copy = {
      populate: { title: "Populate this demo?", description: "Adds whatever is missing: customers, catalogue, history, promotions, carts, automations, subscriptions and Community Buys. Running it again adds nothing twice.", confirmLabel: "Populate", tone: "primary" as const },
      restore: { title: "Restore this demo?", description: "Removes everything done in the demo since it was populated, such as test orders or products added while filming, then rebuilds the same story with dates moved to today. The login and customers stay.", confirmLabel: "Restore", tone: "primary" as const },
      reset: { title: "Reset this demo?", description: "Removes all its orders, products, carts, subscriptions and Community Buys. The login, store settings and fictional customers stay. Only demo records can be reached.", confirmLabel: "Reset demo", tone: "danger" as const },
    }[action];
    c.ask(copy, async (reason) => report(ACTION_LABEL[action], await demoEnvironmentsAPI.run(row.id, action, reason)));
  };

  return (
    <ProtectedRoute>
      <AdminLayout>
        <div className="space-y-5">
          <PageHeader
            title="Demo environments"
            subtitle="Reusable demo stores with fictional customers and a generated history, for filming, training and presentations. Every figure is computed from the seeded records."
          />
          <Banner tone="info" title="Kept apart from real data">
            Demo accounts are flagged as test records, so platform analytics, payouts, reports and background jobs leave them out. Fictional customers use addresses email can&apos;t reach, and seeded payments carry no provider ids.
          </Banner>
          {notice ? <Banner tone="success">{notice}</Banner> : null}
          {error ? <ErrorPanel message={error} onRetry={() => void load()} /> : null}

          {canMutate ? (
            <Card className="space-y-3 p-5">
              <h2 className="text-lg font-black">New demo environment</h2>
              <p className="text-sm text-slate-600">Make a new demo login, or use an existing demo account&apos;s user ID. It starts empty: press Populate after.</p>
              <div className="grid gap-3 sm:grid-cols-2">
                {(["email", "password", "storeName", "ownerUserId"] as const).map((field) => (
                  <label key={field} className="text-sm font-bold">
                    {{ email: "Login email", password: "Password (8+ characters)", storeName: "Store name", ownerUserId: "Or: existing demo user ID" }[field]}
                    <input
                      type={field === "password" ? "password" : "text"}
                      value={form[field]}
                      onChange={(event) => setForm((f) => ({ ...f, [field]: event.target.value }))}
                      className="mt-1 h-10 w-full rounded-lg border border-slate-200 px-3 font-normal"
                    />
                  </label>
                ))}
              </div>
              <div className="flex justify-end">
                <Button
                  onClick={() => c.ask(
                    { tone: "primary", title: "Create this demo environment?", description: form.ownerUserId ? "Uses the existing demo account." : `Creates a demo login for ${form.email || "the email above"}.`, confirmLabel: "Create" },
                    async (reason) => {
                      await demoEnvironmentsAPI.create(form.ownerUserId.trim()
                        ? { reason, ownerUserId: form.ownerUserId.trim() }
                        : { reason, email: form.email.trim(), password: form.password, storeName: form.storeName.trim() || undefined });
                      setForm({ email: "", password: "", storeName: "", ownerUserId: "" });
                      setNotice("Demo environment created. Press Populate to fill it.");
                      await load();
                    },
                  )}
                >
                  Create
                </Button>
              </div>
            </Card>
          ) : null}

          {rows === null && !error ? <LoadingPanel /> : null}
          {rows && rows.length === 0 ? <EmptyState title="No demo environments yet." /> : null}
          {rows?.map((row) => (
            <Card key={row.id} className="space-y-4 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-xl font-black">{row.name}</h2>
                  <p className="text-sm text-slate-600">Login: {row.ownerEmail ?? "unknown"} · Store: {row.storeName ?? "none"} · {row.productCount} products in the catalogue · {row.historyDays} days of history</p>
                  <p className="text-xs text-slate-500">
                    {row.lastAction ? `${ACTION_LABEL[row.lastAction] ?? row.lastAction} ${formatDateTime(row.lastActionAt)}` : "Never run"}
                    {row.lastResult?.steps?.some((s) => !s.ok) ? " · some steps didn't finish" : ""}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {row.includeStatusGallery ? <Badge tone="blue">Status gallery on</Badge> : null}
                  {canMutate ? (
                    <>
                      <Button onClick={() => act(row, "populate")}>Populate</Button>
                      <Button variant="secondary" onClick={() => act(row, "restore")}>Restore</Button>
                      <Button variant="secondary" onClick={() => sendReminders(row)}>Send reminders now</Button>
                      <Button variant="ghost" onClick={() => setEditing(editing === row.id ? null : row.id)}>Catalogue</Button>
                      <Button variant="ghost" onClick={() => setPassword(row)}>Set login password</Button>
                      <Button
                        variant="ghost"
                        onClick={async () => {
                          await demoEnvironmentsAPI.update(row.id, { includeStatusGallery: !row.includeStatusGallery });
                          await load();
                        }}
                      >
                        {row.includeStatusGallery ? "Turn off status gallery" : "Add status gallery"}
                      </Button>
                      <Button variant="danger" onClick={() => act(row, "reset")}>Reset</Button>
                    </>
                  ) : null}
                </div>
              </div>
              <Figures row={row} />
              {reminders?.id === row.id ? <ReminderResults result={reminders.result} onClose={() => setReminders(null)} /> : null}
              {editing === row.id ? (
                <CatalogueEditor row={row} onClose={() => setEditing(null)} onSaved={(result) => { setEditing(null); report("Catalogue applied", result); }} />
              ) : null}
            </Card>
          ))}
          {c.dialog}
        </div>
      </AdminLayout>
    </ProtectedRoute>
  );
}
