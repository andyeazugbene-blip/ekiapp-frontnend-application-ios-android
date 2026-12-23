import React, { useCallback, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";

import { Row, type PillTone } from "../../components/home-cook/KitchenRows";
import { Heading, Hint, LinkButton, Notice, SetupScreen } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { bookingsService, EXPERIENCE_KINDS, type EventDate, type Experience, type Venue } from "../../services/bookingsService";
import { money, shortDay } from "../../services/kitchenService";
import { classifyFailure } from "../../utils/disputeHelpers";

const TITLE = "Host your own dining experience";
export const VENUE_LOOK: Record<Venue["status"], { text: string; tone: PillTone }> = {
  NOT_STARTED: { text: "Not sent", tone: "plain" },
  SUBMITTED: { text: "Eki is checking", tone: "wait" },
  APPROVED: { text: "Approved", tone: "good" },
  CHANGES_NEEDED: { text: "Needs changes", tone: "bad" },
  DECLINED: { text: "Not approved", tone: "bad" },
};
export const DATE_LOOK = (entry: EventDate): { text: string; tone: PillTone } =>
  entry.status === "CANCELLED" ? { text: "Cancelled", tone: "bad" }
    : entry.status === "DRAFT" ? { text: "Not open yet", tone: "plain" }
      : entry.goAhead ? { text: "Going ahead", tone: "good" }
        : entry.seatsLeft === 0 ? { text: "Full", tone: "good" }
          : { text: `${entry.seatsLeft} seats left`, tone: "wait" };

/** E01 to E03: where you host, what you host, and the dates buyers can pick. */
export default function KitchenEventsScreen() {
  const router = useRouter();
  const [data, setData] = useState<{ venues: Venue[]; experiences: Experience[]; dates: EventDate[] } | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const load = useCallback(async () => {
    setFailure(null);
    try {
      const [venues, experiences] = await Promise.all([bookingsService.venues(), bookingsService.experiences()]);
      setData({ venues: venues.items, experiences: experiences.items, dates: experiences.sessions });
    } catch (err) {
      setFailure(err);
    }
  }, []);
  useFocusEffect(useCallback(() => void load(), [load]));

  const back = () => (router.canGoBack() ? router.back() : router.replace("/(vendor-onboarding)/kitchen-setup" as never));
  if (failure) return <SetupScreen title={TITLE} onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!data) return <SetupScreen title={TITLE} onBack={back}><LoadingState label="Loading..." /></SetupScreen>;

  const today = new Date().toISOString().slice(0, 10);
  const upcoming = data.dates.filter((entry) => entry.date >= today && entry.status !== "CANCELLED");
  const approved = data.venues.some((venue) => venue.status === "APPROVED");
  return (
    <SetupScreen title={TITLE} subtitle="Supper clubs, tasting menus, cooking classes and pop-up tables. You set the seats, date and price." onBack={back}>
      {data.venues.length === 0 ? <Notice tone="info" title="Start with where you'll host">Eki checks each place before you sell seats. It usually takes a day or two.</Notice> : null}
      {data.venues.length > 0 && !approved ? <Notice tone="wait" title="Waiting for a venue check">You can set up your event and dates now. Seats go on sale once a venue is approved.</Notice> : null}

      <Heading>Coming up</Heading>
      {upcoming.length === 0 ? <Hint>Dates you open show here, with seats sold and the guest list.</Hint> : null}
      {upcoming.map((entry) => (
        <Row
          key={entry.id}
          title={entry.title}
          lines={[`${shortDay(entry.date)}, ${entry.fromTime} to ${entry.toTime} · ${entry.venueName}`, `${entry.seatsPaid} of ${entry.capacity} seats paid${entry.minGuests > 1 ? ` · needs ${entry.minGuests}` : ""}`]}
          pill={DATE_LOOK(entry)}
          right={money(entry.priceInCents, entry.currency)}
          onPress={() => router.push(`/(kitchen)/kitchen-event-date?id=${encodeURIComponent(entry.id)}&experienceId=${encodeURIComponent(entry.experienceId)}` as never)}
        />
      ))}

      <Heading>Your events</Heading>
      {data.experiences.length === 0 ? <Hint>An event is what guests come for: the menu, the story and how long it lasts. Then you add dates.</Hint> : null}
      {data.experiences.map((entry) => (
        <Row
          key={entry.id}
          title={entry.title}
          lines={[EXPERIENCE_KINDS.find((kind) => kind.value === entry.kind)?.label, entry.missing.length ? `To do: ${entry.missing.join(", ")}` : null]}
          pill={entry.status === "LIVE" ? { text: "Live", tone: "good" } : entry.status === "PAUSED" ? { text: "Paused", tone: "wait" } : { text: "Not live", tone: "plain" }}
          onPress={() => router.push(`/(kitchen)/kitchen-experience?id=${encodeURIComponent(entry.id)}` as never)}
        />
      ))}
      <LinkButton title="Add an event" onPress={() => router.push("/(kitchen)/kitchen-experience" as never)} />

      <Heading>Where you host</Heading>
      {data.venues.map((venue) => (
        <Row
          key={venue.id}
          title={venue.name}
          lines={[`${venue.area} · up to ${venue.capacity} guests`, venue.status === "CHANGES_NEEDED" || venue.status === "DECLINED" ? venue.sellerNote : null]}
          pill={VENUE_LOOK[venue.status]}
          onPress={() => router.push(`/(kitchen)/kitchen-venue?id=${encodeURIComponent(venue.id)}` as never)}
        />
      ))}
      <LinkButton title="Add a place" onPress={() => router.push("/(kitchen)/kitchen-venue" as never)} />
    </SetupScreen>
  );
}
