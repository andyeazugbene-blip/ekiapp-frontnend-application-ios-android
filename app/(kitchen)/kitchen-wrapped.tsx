import React, { useCallback, useEffect, useState } from "react";
import * as WebBrowser from "expo-web-browser";
import { useRouter } from "expo-router";

import { KitchenButton, Row } from "../../components/home-cook/KitchenRows";
import { ChoiceCard, Chips, ErrorText, FieldTitle, Heading, Hint, SetupScreen } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { WRAPPED_STATS, wrappedService, type Wrapped, type WrappedStat } from "../../services/demandService";
import { classifyFailure } from "../../utils/disputeHelpers";

const TITLE = "Your month in the kitchen";

function lastMonths(count: number): { value: string; label: string }[] {
  const now = new Date();
  return Array.from({ length: count }, (_, i) => {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    return { value: date.toISOString().slice(0, 7), label: i === 0 ? "This month" : date.toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" }) };
  });
}

function statLine(stats: Wrapped, key: WrappedStat): string | null {
  switch (key) {
    case "portions": return stats.portions === 0 ? null : `${stats.portions} ${stats.portions === 1 ? "portion" : "portions"} cooked`;
    case "days": return stats.days === 0 ? null : `${stats.days} cooking ${stats.days === 1 ? "day" : "days"}`;
    case "dish": return stats.dish ? `Most loved: ${stats.dish.title}` : null;
    case "returning": return stats.returning === 0 ? null : `${stats.returning} returning ${stats.returning === 1 ? "buyer" : "buyers"}`;
    case "places": return stats.places === 0 ? null : `${stats.places} ${stats.places === 1 ? "place" : "places"} served`;
  }
}

/** GL13 Kitchen Wrapped: a month or year in numbers, to share. No buyer names, no earnings. */
export default function KitchenWrappedScreen() {
  const router = useRouter();
  const months = lastMonths(6);
  const year = String(new Date().getUTCFullYear());
  const [period, setPeriod] = useState<"month" | "year">("month");
  const [at, setAt] = useState(months[1]?.value ?? months[0].value);
  const [stats, setStats] = useState<Wrapped | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [show, setShow] = useState<WrappedStat[]>([...WRAPPED_STATS]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setFailure(null);
    setStats(null);
    try {
      setStats(await wrappedService.stats(period, period === "year" ? year : at));
    } catch (err) {
      setFailure(err);
    }
  }, [period, at, year]);
  useEffect(() => void load(), [load]);

  const back = () => (router.canGoBack() ? router.back() : router.replace("/(vendor-onboarding)/kitchen-setup" as never));
  const toggle = (key: WrappedStat) => setShow((now) => (now.includes(key) ? now.filter((entry) => entry !== key) : [...now, key]));
  const available = stats ? WRAPPED_STATS.filter((key) => statLine(stats, key) !== null) : [];
  const chosen = show.filter((key) => available.includes(key));
  const empty = stats !== null && available.length === 0;

  const share = async () => {
    setBusy(true); setError(null);
    try {
      const { url } = await wrappedService.card(period, period === "year" ? year : at, chosen);
      await WebBrowser.openBrowserAsync(url);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <SetupScreen title={TITLE} subtitle="Kitchen Wrapped" onBack={back}>
      <Chips label="Month or year" options={[{ value: "month", label: "A month" }, { value: "year", label: `${year} so far` }]} selected={[period]} onToggle={(value) => setPeriod(value === "year" ? "year" : "month")} />
      {period === "month" ? <Chips label="Which month" options={months} selected={[at]} onToggle={setAt} /> : null}

      {failure ? <FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /> : !stats ? <LoadingState label="Loading..." /> : (
        <>
          <Heading>{stats.label}</Heading>
          {empty ? <Hint>Nothing to share for this {period} yet. Once you've cooked and delivered orders, your numbers show here.</Hint> : (
            <>
              <Row icon="sparkles-outline" title={period === "year" ? "Your year in the kitchen" : "Your month in the kitchen"} lines={available.map((key) => statLine(stats, key))} />
              <FieldTitle>Choose what the card shows</FieldTitle>
              <Hint>Only completed orders count. The card never shows buyer names or what you earned.</Hint>
              {available.map((key) => (
                <ChoiceCard key={key} multiple title={statLine(stats, key) ?? ""} selected={show.includes(key)} onPress={() => toggle(key)} />
              ))}
              {error ? <ErrorText>{error}</ErrorText> : null}
              <KitchenButton title="Share" busy={busy} disabled={chosen.length === 0} onPress={() => void share()} />
            </>
          )}
        </>
      )}
    </SetupScreen>
  );
}
