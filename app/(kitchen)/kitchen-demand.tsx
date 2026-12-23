import React, { useCallback, useState } from "react";
import { Share, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { useFocusEffect, useRouter } from "expo-router";

import { KitchenButton, Row } from "../../components/home-cook/KitchenRows";
import { ChoiceCard, Chips, ErrorText, FieldTitle, Heading, Hint, Notice, SetupScreen } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { demandService, type Demand, type DemandDashboard, type SellerPoll } from "../../services/demandService";
import { kitchenService, shortDay, type CookingDay, type Meal } from "../../services/kitchenService";
import { classifyFailure } from "../../utils/disputeHelpers";

const TITLE = "What buyers want";
const PERIODS = [
  { value: "7", label: "7 days" },
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
];
const CLOSES = [
  { value: "1", label: "In 1 day" },
  { value: "3", label: "In 3 days" },
  { value: "7", label: "In 7 days" },
];

function errorText(err: unknown): string {
  return err instanceof Error && err.message ? err.message : "Something went wrong. Please try again.";
}

/** M05 and section 9: who is waiting for which meal, and polls on what to cook next. */
export default function KitchenDemandScreen() {
  const router = useRouter();
  const [data, setData] = useState<{ demand: Demand; meals: Meal[]; days: CookingDay[]; seen: DemandDashboard } | null>(null);
  const [period, setPeriod] = useState("30");
  const [failure, setFailure] = useState<unknown>(null);
  const [making, setMaking] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [closes, setCloses] = useState("3");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);

  const load = useCallback(async () => {
    setFailure(null);
    try {
      const [demand, meals, days, seen] = await Promise.all([demandService.demand(), kitchenService.meals(), kitchenService.cookingDays(), demandService.dashboard(Number(period))]);
      setData({ demand, meals: meals.items, days: days.upcoming, seen });
    } catch (err) {
      setFailure(err);
    }
  }, [period]);
  useFocusEffect(useCallback(() => void load(), [load]));

  const back = () => (router.canGoBack() ? router.back() : router.replace("/(vendor-onboarding)/kitchen-setup" as never));
  if (failure) return <SetupScreen title={TITLE} onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!data) return <SetupScreen title={TITLE} onBack={back}><LoadingState label="Loading..." /></SetupScreen>;

  const toggle = (id: string) => setPicked((now) => (now.includes(id) ? now.filter((entry) => entry !== id) : now.length >= 5 ? now : [...now, id]));
  const create = async () => {
    setBusy(true); setError(null); setSaid(null);
    try {
      await demandService.createPoll({ productIds: picked, closesAt: new Date(Date.now() + Number(closes) * 86_400_000).toISOString() });
      setMaking(false); setPicked([]);
      setSaid("Your poll is live. Share the link so buyers can vote.");
      await load();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  const meals = data.meals.filter((meal) => meal.status !== "DRAFT");
  const { seen } = data;
  const last = `in the last ${seen.days} days`;
  const counted = (rows: { title: string; count: number }[], one: string, many: string) => rows.slice(0, 5).map((row) => `${row.title}: ${row.count} ${row.count === 1 ? one : many}`);
  const plan = seen.suggestion;

  return (
    <SetupScreen title={TITLE} subtitle="Searches, sales, waitlists and polls" onBack={back}>
      {said ? <Notice tone="good">{said}</Notice> : null}

      {plan ? (
        <Row icon="bulb-outline" title={`Idea: cook ${plan.title} on ${shortDay(plan.date)}`} lines={[...plan.why, `Suggested minimum: ${plan.minPortions} portions. You can change everything.`]}>
          <View style={{ marginTop: 12 }}>
            <KitchenButton title="Plan this day" onPress={() => router.push(`/(kitchen)/kitchen-day?date=${plan.date}&meal=${encodeURIComponent(plan.mealId)}&min=${plan.minPortions}` as never)} />
          </View>
        </Row>
      ) : (
        <Notice tone="info" title="Not enough to go on yet">Once buyers order, vote or join a waitlist, you'll get an idea for your next cooking day here. Start with a poll below.</Notice>
      )}

      <Chips label="Period" options={PERIODS} selected={[period]} onToggle={setPeriod} />
      <Heading>What buyers search for</Heading>
      {seen.searches.length === 0
        ? <Hint>{`Searches show once at least ${seen.minSearchers} different people look for the same thing.`}</Hint>
        : <Row icon="search-outline" title={seen.area ? `Near ${seen.area}` : "In your country"} lines={[...seen.searches.map((item) => `${item.term}: ${item.people} people${item.onYourMenu ? " (on your menu)" : ""}`), `Searches on Eki ${last}. Only shown when ${seen.minSearchers} or more people searched.`]} />}

      <Heading>Your own numbers</Heading>
      <Row icon="restaurant-outline" title="Portions sold" lines={seen.sold.length ? [...counted(seen.sold, "portion", "portions"), `From ${seen.orders} paid ${seen.orders === 1 ? "order" : "orders"} ${last}.`] : [`No paid meal orders ${last}.`]} />
      <Row icon="people-outline" title="Your buyers" lines={[`${seen.buyers.total} ${seen.buyers.total === 1 ? "person has" : "people have"} ordered, ${seen.buyers.repeat} more than once.`, `${seen.followers.total} ${seen.followers.total === 1 ? "follower" : "followers"}, ${seen.followers.recent} new ${last}.`]} />
      {seen.leftBaskets > 0 ? <Row icon="cart-outline" title="Didn't finish paying" lines={[`${seen.leftBaskets} ${seen.leftBaskets === 1 ? "person" : "people"} started to pay ${last} and didn't order after.`]} /> : null}
      {seen.requests.open + seen.requests.unmet > 0 ? <Row icon="mail-outline" title="Booking requests" lines={[`${seen.requests.open} waiting on you or the buyer.`, `${seen.requests.unmet} ended without a booking ${last}.`]} onPress={() => router.push("/(kitchen)/kitchen-bookings" as never)} /> : null}
      {seen.buyers.total + seen.followers.total > 0 ? <KitchenButton title="Message your buyers" line onPress={() => router.push(`/(vendor)/campaign?fresh=${Date.now()}` as never)} /> : null}

      <Heading>{data.demand.waitlist.length === 1 ? "Buyers waiting for this meal" : "Buyers waiting for a meal"}</Heading>
      {data.demand.waitlist.length === 0
        ? <Hint>When a meal sells out, buyers can ask for one email when it's back. You'll see how many are waiting here.</Hint>
        : data.demand.waitlist.map((entry) => (
            <Row key={entry.productId} icon="time-outline" title={entry.title} right={`${entry.waiting} waiting`} lines={["They get one email when you open a cooking day with it or put it back on."]} />
          ))}

      <Heading>Ask buyers what to cook next</Heading>
      <Hint>Pick two to five dishes and share the link. Votes show interest; they aren't orders. You choose what to cook, even if it isn't the top vote.</Hint>
      {!making ? <KitchenButton title="Start a poll" line={data.demand.polls.length > 0} onPress={() => { setMaking(true); setError(null); }} /> : (
        <>
          <FieldTitle>Dishes ({picked.length} of up to 5)</FieldTitle>
          {meals.length < 2 ? <Hint>Add at least two meals to your menu first.</Hint> : null}
          {meals.map((meal) => (
            <ChoiceCard key={meal.id} multiple title={meal.title} selected={picked.includes(meal.id)} onPress={() => toggle(meal.id)} />
          ))}
          <FieldTitle>Voting closes</FieldTitle>
          <Chips label="Voting closes" options={CLOSES} selected={[closes]} onToggle={setCloses} />
          {error ? <ErrorText>{error}</ErrorText> : null}
          <KitchenButton title="Create poll" busy={busy} disabled={picked.length < 2} onPress={() => void create()} />
          <KitchenButton title="Cancel" line onPress={() => { setMaking(false); setPicked([]); setError(null); }} />
        </>
      )}

      {data.demand.polls.map((poll) => (
        <PollCard key={poll.id} poll={poll} days={data.days} onChanged={load} onPlanDay={() => router.push("/(kitchen)/kitchen-day" as never)} />
      ))}
    </SetupScreen>
  );
}

function PollCard({ poll, days, onChanged, onPlanDay }: { poll: SellerPoll; days: CookingDay[]; onChanged: () => Promise<void>; onPlanDay: () => void }) {
  const [choosing, setChoosing] = useState(false);
  const [option, setOption] = useState<string | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const chosen = poll.options.find((entry) => entry.id === option);
  const openDays = chosen ? days.filter((entry) => entry.status === "OPEN" && entry.meals.some((meal) => meal.mealId === chosen.productId)) : [];
  const top = Math.max(0, ...poll.options.map((entry) => entry.votes));
  const run = async (work: () => Promise<string>) => {
    setBusy(true); setError(null);
    try { setNote(await work()); await onChanged(); }
    catch (err) { setError(errorText(err)); }
    finally { setBusy(false); }
  };

  const status = poll.announcedAt ? { text: "Announced", tone: "good" as const } : poll.open ? { text: "Voting", tone: "wait" as const } : { text: "Closed", tone: "plain" as const };
  return (
    <Row
      icon="stats-chart-outline"
      title={poll.question}
      pill={status}
      lines={[
        `${poll.totalVotes} ${poll.totalVotes === 1 ? "vote" : "votes"}${poll.open ? ` · closes ${shortDay(poll.closesAt.slice(0, 10))}` : ""}`,
        ...poll.options.map((entry) => `${entry.id === poll.chosenOptionId ? "✓ " : ""}${entry.title}: ${entry.votes}${entry.votes === top && top > 0 ? " (most votes)" : ""}`),
        poll.waitingForResult ? `${poll.waitingForResult} asked for one email when you decide` : null,
      ]}
    >
      {note ? <Notice tone="good">{note}</Notice> : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
      {!poll.announcedAt ? (
        <>
          <KitchenButton title="Share poll" line onPress={() => void Share.share({ message: `${poll.question} Vote here: ${poll.url}` })} />
          <KitchenButton title="Copy link" line onPress={() => void Clipboard.setStringAsync(poll.url).then(() => setNote("Link copied."))} />
          {poll.open ? <KitchenButton title="Close voting" line busy={busy} onPress={() => void run(async () => { await demandService.closePoll(poll.id); return "Voting closed."; })} /> : null}
          {!choosing ? <KitchenButton title="Announce what I'll cook" onPress={() => setChoosing(true)} /> : (
            <>
              <FieldTitle>Which dish?</FieldTitle>
              <Chips label="Which dish?" options={poll.options.map((entry) => ({ value: entry.id, label: entry.title }))} selected={option ? [option] : []} onToggle={(value) => { setOption(value); setDay(null); }} />
              {chosen && openDays.length === 0 ? (
                <>
                  <Hint>Open a cooking day with {chosen.title} first, then come back to tell voters.</Hint>
                  <KitchenButton title="Plan a cooking day" line onPress={onPlanDay} />
                </>
              ) : null}
              {openDays.length > 0 ? (
                <>
                  <FieldTitle>Which cooking day?</FieldTitle>
                  <Chips label="Which cooking day?" options={openDays.map((entry) => ({ value: entry.id, label: entry.name ? `${entry.name}, ${shortDay(entry.date)}` : shortDay(entry.date) }))} selected={day ? [day] : []} onToggle={setDay} />
                </>
              ) : null}
              <KitchenButton
                title="Tell voters"
                busy={busy}
                disabled={!option || !day}
                onPress={() => void run(async () => {
                  const result = await demandService.announcePoll(poll.id, option!, day!);
                  return result.told ? `Done. ${result.told} ${result.told === 1 ? "voter" : "voters"} will get one email.` : "Done. Nobody asked for an email this time.";
                })}
              />
            </>
          )}
        </>
      ) : null}
    </Row>
  );
}
