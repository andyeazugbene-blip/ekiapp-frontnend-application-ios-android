import React, { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";

import { Card } from "../../components/home-cook/KitchenInputs";
import { KitchenButton } from "../../components/home-cook/KitchenRows";
import { ChoiceCard, Heading, Hint, LinkButton, Notice, SetupScreen } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { LISTING_KIND, membershipService, openPlansPage, type MembershipStatus } from "../../services/membershipService";
import { useReturnToApp } from "../../hooks/useReturnToApp";
import { classifyFailure } from "../../utils/disputeHelpers";
import { goBackOrReplace } from "../../utils/navigation";

const reasonOf = (err: unknown, fallback: string) => (err instanceof Error && err.message ? err.message : fallback);
const longDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "long" });
const allowance = (used: number, limit: number) => (limit === -1 ? `${used} · no limit` : `${used} of ${limit}`);

/** Membership trial, free allowance, what stays live, and restoring paused listings. */
export default function MembershipScreen() {
  const router = useRouter();
  const [status, setStatus] = useState<MembershipStatus | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);

  const load = useCallback(async () => {
    try {
      setFailure(null);
      const next = await membershipService.status();
      setStatus(next);
      setPicked(next.keep.items.filter((item) => item.kept).map((item) => item.id));
    } catch (err) {
      setFailure(err);
    }
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  // Eki may have switched a plan on while the app was away. A choice being made is left alone.
  useReturnToApp(() => { if (!choosing) void load(); });

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      await work();
    } catch (err) {
      setError(reasonOf(err, "That didn't work. Try again."));
    } finally {
      setBusy(false);
    }
  };
  const back = () => goBackOrReplace(router, "/(vendor)" as never);
  const plans = () => void run(openPlansPage);

  if (failure) return <SetupScreen title="Membership" onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!status) return <SetupScreen title="Membership" onBack={back}><LoadingState label="Loading..." /></SetupScreen>;

  const { kind, trial, keep } = status;
  const ended = kind === "FREE" && !!trial?.endedAt;
  const readyToRestore = status.paused.filter((item) => item.ready).length;
  const room = status.listings.limit === -1 || status.listings.used < status.listings.limit;

  if (choosing) {
    const full = keep.limit !== -1 && picked.length >= keep.limit;
    return (
      <SetupScreen title="Choose what stays live" subtitle={`Pick up to ${keep.limit}`} onBack={() => setChoosing(false)} action="Save my selection" busy={busy} error={error}
        onAction={() => void run(async () => { const next = await membershipService.keep(picked); setStatus(next); setChoosing(false); setDone("Saved. These stay live when your trial ends."); })}>
        <Hint>{`When your trial ends, these ${keep.limit} stay live. The others pause and stay saved, ready to come back with membership. Nothing is deleted.`}</Hint>
        {keep.items.map((item) => {
          const on = picked.includes(item.id);
          return (
            <ChoiceCard key={item.id} multiple title={item.title} body={`${LISTING_KIND[item.kind]}${item.sales > 0 ? ` · ${item.sales} sold` : ""}`} selected={on}
              onPress={() => setPicked((all) => (on ? all.filter((id) => id !== item.id) : full ? all : [...all, item.id]))} />
          );
        })}
        {full ? <Hint>{`That's ${keep.limit}. Untick one to choose another.`}</Hint> : null}
      </SetupScreen>
    );
  }

  return (
    <SetupScreen title="Membership" subtitle={status.planName} onBack={back} error={error}>
      {done ? <Notice tone="good" title={done} /> : null}

      {status.firstOrder ? (
        <Notice tone="good" title="Your first order!" action="View my order" onAction={() => router.push(`/(vendor)/order-detail?id=${encodeURIComponent(status.firstOrder!.id)}` as never)}>
          {`Order ${status.firstOrder.orderNumber} is in. Well done.`}
        </Notice>
      ) : null}
      {status.firstOrder && kind === "FREE" ? <LinkButton title="Explore membership benefits" onPress={plans} /> : null}

      {status.offer ? (
        <Notice tone="good" title={status.offer.waiting ? `You have an offer: ${status.offer.text}` : `Your offer: ${status.offer.text}`} {...(status.offer.waiting ? { action: "See my offer", onAction: plans } : {})}>
          {status.offer.waiting
            ? `It comes off by itself when you choose membership.${status.offer.until ? ` Use it by ${longDate(status.offer.until)}.` : ""}`
            : status.offer.until ? `On your membership until ${longDate(status.offer.until)}.` : "On your membership every month."}
        </Notice>
      ) : null}

      {kind === "FREE" && status.canStartTrial ? (
        <Card>
          <Text style={styles.big}>Let's get your first order.</Text>
          <Text style={styles.body}>{`Full access for ${status.trialDays} days: list as much as you like and open as many cooking days as you need.`}</Text>
          <Text style={styles.strong}>No card required. No automatic charges.</Text>
          <KitchenButton title="Start my free trial" busy={busy} onPress={() => void run(async () => { setStatus(await membershipService.startTrial()); setDone("Your free trial has started."); })} />
          <LinkButton title="Continue free" onPress={back} />
        </Card>
      ) : null}

      {kind === "TRIAL" && trial ? (
        <>
          <Card>
            <Text style={styles.big}>Your membership trial</Text>
            <Text style={styles.body}>{`${trial.daysLeft} ${trial.daysLeft === 1 ? "day" : "days"} left. Ends ${longDate(trial.endsAt)}.`}</Text>
            <Hint>No card is on file, so nothing is charged when it ends.</Hint>
          </Card>
          {trial.endingSoon ? (
            <Notice tone={keep.willPause > 0 ? "wait" : "good"} title="Your free trial is ending soon.">
              {keep.willPause > 0
                ? `${status.listings.used} listings are live. ${keep.willPause} will pause when the trial ends, unless you keep a membership. Choose the ${keep.limit} that stay live.`
                : `All ${status.listings.used} of your live listings fit the free plan, so nothing will pause.`}
            </Notice>
          ) : null}
          {keep.willPause > 0 ? (
            <>
              <KitchenButton title="Keep all my listings live" onPress={plans} />
              <KitchenButton line title={`Choose my ${keep.limit} free listings`} onPress={() => setChoosing(true)} />
              {trial.keepChosen ? <Hint>You've chosen what stays live. You can change it until the trial ends.</Hint> : <Hint>If you don't choose, the ones that sold most stay live.</Hint>}
            </>
          ) : null}
        </>
      ) : null}

      {ended ? (
        <Card>
          <Text style={styles.big}>Look what you've built.</Text>
          <Text style={styles.body}>{`${status.results.orders} ${status.results.orders === 1 ? "order" : "orders"} · ${status.results.liveListings} live ${status.results.liveListings === 1 ? "listing" : "listings"} · ${status.results.followers} ${status.results.followers === 1 ? "follower" : "followers"}`}</Text>
          {status.paused.length > 0 ? <Hint>{`${status.paused.length} ${status.paused.length === 1 ? "listing is" : "listings are"} paused and saved. Your orders, bookings and earnings are not affected.`}</Hint> : null}
          <KitchenButton title="Continue with membership" onPress={plans} />
          <LinkButton title="Continue free" onPress={back} />
        </Card>
      ) : null}

      {kind === "MEMBER" ? <Notice tone="good" title="Your membership is active." {...(status.paysByCard ? { action: "Manage my membership", onAction: plans } : {})} /> : null}

      <Heading>Your allowance</Heading>
      <Card>
        <Row label="Live listings" value={allowance(status.listings.used, status.listings.limit)} />
        <Row label="Cooking days this month" value={allowance(status.cookingDays.used, status.cookingDays.limit)} />
        <Hint>{`Free: ${status.listings.freeLimit} live listings across foodstuffs, meals, chef packages and events, and ${status.cookingDays.freeLimit} cooking days a month. Drafts are unlimited. Order tools, labels, safety and refunds are always included.`}</Hint>
      </Card>
      {kind === "FREE" && !status.canStartTrial && !ended ? <Hint>Choose what works for your business.</Hint> : null}
      {kind === "FREE" && !status.canStartTrial && !ended ? <KitchenButton title="Choose membership" onPress={plans} /> : null}

      {status.paused.length > 0 ? (
        <>
          <Heading>Paused when your trial ended</Heading>
          <Card>
            {status.paused.map((item) => (
              <View key={item.id} style={styles.paused}>
                <Text style={styles.body}>{item.title}</Text>
                <Text style={item.ready ? styles.small : styles.warn}>{item.ready ? LISTING_KIND[item.kind] : `${LISTING_KIND[item.kind]} · can't come back yet: ${item.why}`}</Text>
              </View>
            ))}
          </Card>
          {readyToRestore > 0 && !room ? <Hint>Your free allowance is full. Pause a live listing to make room, or choose membership to bring these back.</Hint> : null}
          {readyToRestore > 0 && room ? (
            <KitchenButton title="Restore eligible paused listings" busy={busy}
              onPress={() => void run(async () => {
                const result = await membershipService.restore();
                setStatus(result.status);
                setDone(result.restored === 0 ? "Nothing could come back: your free allowance is full." : `${result.restored} back on sale.${result.left > 0 ? ` ${result.left} still paused: your allowance is full.` : ""}`);
              })} />
          ) : null}
          <Hint>Only listings paused when the trial ended come back here. Ones you paused yourself stay as they are.</Hint>
        </>
      ) : null}
    </SetupScreen>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.body}>{label}</Text>
      <Text style={styles.strong}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  big: { color: "#1F2A26", fontFamily: "Manrope-Bold", fontSize: 20 },
  body: { color: "#1F2A26", fontFamily: "Outfit-Medium", fontSize: 15 },
  strong: { color: "#076B51", fontFamily: "Manrope-Bold", fontSize: 15 },
  row: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  paused: { gap: 2, paddingVertical: 4 },
  small: { color: "#5F6B66", fontFamily: "Outfit-Medium", fontSize: 13 },
  warn: { color: "#8A5A00", fontFamily: "Outfit-Medium", fontSize: 13 },
});
