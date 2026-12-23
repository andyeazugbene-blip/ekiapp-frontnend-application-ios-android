import React, { useCallback, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";

import { Row, type PillTone } from "../../components/home-cook/KitchenRows";
import { Chips, Hint, Notice, SetupScreen } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { bookingsService, KIND_NAMES, TAB_NAMES, type BookingRow, type BookingTab } from "../../services/bookingsService";
import { money, shortDay } from "../../services/kitchenService";
import { classifyFailure } from "../../utils/disputeHelpers";

const TITLE = "Bookings";
const TABS = Object.keys(TAB_NAMES) as BookingTab[];
const LOOK: Record<BookingTab, { text: string; tone: PillTone }> = {
  NEW: { text: "Needs a quote", tone: "wait" },
  QUOTED: { text: "Waiting for the buyer", tone: "plain" },
  CONFIRMED: { text: "Booked", tone: "good" },
  BALANCE_DUE: { text: "Balance to pay", tone: "wait" },
  IN_PROGRESS: { text: "Today", tone: "good" },
  COMPLETED: { text: "Done", tone: "plain" },
  CANCELLED: { text: "Closed", tone: "plain" },
};

/** C08 and R03: requests, quotes and booked parties, by what needs doing. */
export default function KitchenBookingsScreen() {
  const router = useRouter();
  const [tab, setTab] = useState<BookingTab>("NEW");
  const [data, setData] = useState<{ counts: Record<BookingTab, number>; items: BookingRow[] } | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const load = useCallback(async () => {
    setFailure(null);
    try {
      setData(await bookingsService.list());
    } catch (err) {
      setFailure(err);
    }
  }, []);
  useFocusEffect(useCallback(() => void load(), [load]));

  const back = () => (router.canGoBack() ? router.back() : router.replace("/(vendor-onboarding)/kitchen-setup" as never));
  if (failure) return <SetupScreen title={TITLE} onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!data) return <SetupScreen title={TITLE} onBack={back}><LoadingState label="Loading..." /></SetupScreen>;

  const shown = data.items.filter((item) => item.group === tab);
  const options = TABS.map((key) => ({ value: key, label: data.counts[key] ? `${TAB_NAMES[key]} (${data.counts[key]})` : TAB_NAMES[key] }));
  const chefOnly = data.items.length > 0 && data.items.every((item) => item.kind === "PRIVATE_CHEF");
  return (
    <SetupScreen title={chefOnly ? "Your chef bookings" : TITLE} subtitle={chefOnly ? "Requests, quotes and booked occasions" : "Parties and private chef"} onBack={back}>
      {data.counts.NEW > 0 && tab !== "NEW" ? <Notice tone="wait" title={`${data.counts.NEW} new ${data.counts.NEW === 1 ? "request" : "requests"}`} action="Show them" onAction={() => setTab("NEW")}>Buyers wait for your quote. A request you don't answer in time closes by itself.</Notice> : null}
      <Chips label="Show" options={options} selected={[tab]} onToggle={(value) => setTab(value as BookingTab)} />
      {shown.length === 0 ? <Hint>{tab === "NEW" ? "No quote requests yet. Turn on party orders or add a chef package, and requests show here." : "Nothing here right now."}</Hint> : null}
      {shown.map((item) => (
        <Row
          key={item.id}
          title={item.occasion}
          lines={[
            `${KIND_NAMES[item.kind]} · ${item.buyer} · ${item.guests} guests`,
            `${shortDay(item.date)}, ${item.fromTime} · ${item.area}`,
            item.group === "NEW" && item.replyBy ? `Reply by ${new Date(item.replyBy).toLocaleString(undefined, { weekday: "short", hour: "2-digit", minute: "2-digit" })}` : null,
            item.group === "NEW" && item.budgetInCents ? `Budget ${money(item.budgetInCents, item.currency)}` : null,
          ]}
          pill={LOOK[item.group]}
          right={item.group === "BALANCE_DUE" ? money(item.balanceInCents, item.currency) : item.totalInCents ? money(item.totalInCents, item.currency) : undefined}
          onPress={() => router.push(`/(kitchen)/kitchen-booking?id=${encodeURIComponent(item.id)}` as never)}
        />
      ))}
    </SetupScreen>
  );
}
