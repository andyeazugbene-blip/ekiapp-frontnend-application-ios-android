"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import AdminLayout from "@/components/AdminLayout";
import ProtectedRoute from "@/components/ProtectedRoute";
import { Button, Card, ErrorPanel, LoadingPanel, PageHeader } from "@/components/AdminUI";
import { Banner, formatDateTime, useConfirm } from "@/components/AdminKit";
import { NoAccess } from "@/components/PageStates";
import { APIError } from "@/lib/api";
import { usePermissions } from "@/lib/hooks/usePermissions";
import { platformSettingsAPI, type LaunchSetting } from "@/lib/services/security.api";
import HistoryList from "@/app/settings/_tabs/HistoryList";

const CLOSED = "APP_CLOSED";

function LastChange({ setting, open, onToggle }: { setting: LaunchSetting; open: boolean; onToggle: () => void }) {
  return (
    <>
      <p className="mt-2 text-xs font-semibold text-slate-500">
        {setting.updatedAt ? `Last changed ${formatDateTime(setting.updatedAt)}` : "Never changed"}
        {" · "}
        <button type="button" className="font-bold text-[#096B4A] underline" aria-expanded={open} onClick={onToggle}>{open ? "Hide history" : "History"}</button>
      </p>
      {open ? <HistoryList settingKey={setting.key} /> : null}
    </>
  );
}

function Switch({ label, on, danger, disabled, onClick }: { label: string; on: boolean; danger?: boolean; disabled: boolean; onClick: () => void }) {
  const track = !on ? "bg-slate-300" : danger ? "bg-red-600" : "bg-[#096B4A]";
  return (
    <div className="flex shrink-0 items-center gap-3">
      <span className={`w-7 text-right text-sm font-black ${on ? (danger ? "text-red-700" : "text-[#096B4A]") : "text-slate-500"}`}>{on ? "On" : "Off"}</span>
      <button
        type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={onClick}
        className={`relative h-8 w-14 rounded-full transition focus:outline-none focus-visible:ring-2 focus-visible:ring-[#096B4A] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${track}`}
      >
        <span className={`absolute left-1 top-1 h-6 w-6 rounded-full bg-white shadow transition ${on ? "translate-x-6" : ""}`} />
      </button>
    </div>
  );
}

function AppControlInner() {
  const { has, loading: permLoading } = usePermissions();
  const canEdit = has("settings.mutate");
  const confirm = useConfirm();
  const [settings, setSettings] = useState<LaunchSetting[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [history, setHistory] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError("");
      const loaded = (await platformSettingsAPI.listLaunchSettings()).filter((s) => s.app);
      setSettings(loaded);
      setDrafts(Object.fromEntries(loaded.map((s) => [s.key, String(s.value)])));
    } catch (err) {
      setError(err instanceof APIError ? err.message : "The app switches couldn't be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (!permLoading && !has("settings.read")) return <NoAccess what="App control" />;

  const save = (setting: LaunchSetting, value: number) => {
    const turningOn = value === 1;
    const closing = setting.key === CLOSED && turningOn;
    const forcing = setting.kind === "number" && value > 0;
    confirm.ask(
      {
        title: setting.kind === "number"
          ? value === 0 ? `Stop asking for updates (${setting.label.toLowerCase()})?` : `Make everyone below build ${value} update?`
          : closing ? "Close the phone app for everyone?" : setting.key === CLOSED ? "Open the phone app again?" : `Turn ${turningOn ? "on" : "off"} ${setting.label}?`,
        description: closing
          ? "Buyers, sellers and cooks will only see that Eki is closed for a short while."
          : forcing ? `People can't use the app until they update. Check that build ${value} is live in the store first.` : undefined,
        confirmLabel: closing ? "Close the app" : setting.kind === "number" ? "Save" : turningOn ? "Turn on" : "Turn off",
        tone: closing || forcing ? "danger" : "primary",
      },
      async (reason) => {
        await platformSettingsAPI.saveLaunchSetting(setting.key, value, reason);
        setNotice(`${setting.label} saved. Phones follow within about a minute of the app being opened again.`);
        await load();
      },
    );
  };

  const toggles = settings.filter((s) => s.kind === "toggle" && s.key !== CLOSED);
  const parts = toggles.filter((s) => s.group === "Phone app");
  const others = toggles.filter((s) => s.group !== "Phone app");
  const closed = settings.find((s) => s.key === CLOSED);
  const builds = settings.filter((s) => s.kind === "number");
  const last = (s: LaunchSetting) => <LastChange setting={s} open={history === s.key} onToggle={() => setHistory(history === s.key ? null : s.key)} />;

  const row = (s: LaunchSetting) => (
    <div key={s.key} className="py-5 first:pt-0 last:pb-0">
      <div className="flex items-start justify-between gap-6">
        <div className="min-w-0">
          <p className="font-black text-slate-900">{s.label}</p>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">{s.help}</p>
        </div>
        <Switch label={s.label} on={s.value === 1} danger={s.key === CLOSED} disabled={!canEdit} onClick={() => save(s, s.value === 1 ? 0 : 1)} />
      </div>
      {last(s)}
    </div>
  );

  return (
    <div className="space-y-6">
      <PageHeader title="App control" subtitle="Turn parts of the phone app on or off. No new version and no store review is needed." />
      {loading ? <LoadingPanel label="Loading the app switches…" /> : error ? <ErrorPanel message={error} onRetry={() => void load()} /> : (
        <>
          {closed?.value === 1 ? <Banner tone="danger" title="The phone app is closed">Everyone who opens it sees the maintenance message. Turn it off below when you are done.</Banner> : null}
          {notice ? <Banner tone="success">{notice}</Banner> : null}
          {!permLoading && !canEdit ? <Banner tone="info">Your role can see these switches but can&apos;t change them.</Banner> : null}
          <Card>
            <h2 className="mb-5 text-xl font-black">Parts of the app</h2>
            <div className="divide-y divide-slate-100">{parts.map(row)}</div>
          </Card>
          <Card>
            <h2 className="mb-5 text-xl font-black">Home Cook and selling tools</h2>
            <div className="divide-y divide-slate-100">{others.map(row)}</div>
            <p className="mt-5 border-t border-slate-100 pt-5 text-sm text-slate-600">
              Payments in Nigeria are switched in <Link className="font-bold text-[#096B4A] underline" href="/settings?tab=integrations">Settings, Integrations</Link>. Countries for Community Buy are in <Link className="font-bold text-[#096B4A] underline" href="/community-markets">Markets</Link>.
            </p>
          </Card>
          <Card>
            <h2 className="text-xl font-black">Ask people to update</h2>
            <p className="mb-5 mt-1 max-w-2xl text-sm text-slate-600">Use this only when an old version must stop working. Works on app version 1.7.0 and later.</p>
            <div className="divide-y divide-slate-100">
              {builds.map((s) => {
                const value = Number(drafts[s.key]);
                const valid = drafts[s.key]?.trim() !== "" && Number.isInteger(value) && value >= s.min && value <= s.max;
                return (
                  <div key={s.key} className="py-5 first:pt-0 last:pb-0">
                    <p className="font-black text-slate-900">{s.label}</p>
                    <p className="mt-1 max-w-2xl text-sm text-slate-600">{s.help}</p>
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      <input
                        type="number" min={s.min} max={s.max} step={1} aria-label={s.label} disabled={!canEdit} value={drafts[s.key] ?? ""}
                        onChange={(e) => setDrafts((p) => ({ ...p, [s.key]: e.target.value }))}
                        className="h-11 w-36 rounded-xl border border-slate-300 px-3 outline-none focus:border-[#096B4A] disabled:bg-slate-50"
                      />
                      {canEdit ? <Button disabled={!valid || value === s.value} onClick={() => save(s, value)}>Save</Button> : null}
                      <span className="text-sm font-semibold text-slate-500">{s.value === 0 ? "Nobody is asked now" : `Now: build ${s.value} or newer`}</span>
                    </div>
                    {last(s)}
                  </div>
                );
              })}
            </div>
          </Card>
          {closed ? <Card className="border-red-200"><h2 className="mb-5 text-xl font-black">Maintenance</h2>{row(closed)}</Card> : null}
        </>
      )}
      {confirm.dialog}
    </div>
  );
}

export default function AppControlPage() {
  return (
    <ProtectedRoute>
      <AdminLayout>
        <AppControlInner />
      </AdminLayout>
    </ProtectedRoute>
  );
}
