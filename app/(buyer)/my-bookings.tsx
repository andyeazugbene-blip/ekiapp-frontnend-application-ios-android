import React, { useCallback, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";

import { Row, type PillTone } from "../../components/home-cook/KitchenRows";
import { Hint, SetupScreen } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { KIND_NAMES, myBookingsService, type BookingStatus, type MyBooking } from "../../services/bookingsService";
import { shortDay } from "../../services/kitchenService";
import { classifyFailure } from "../../utils/disputeHelpers";
import { goBackOrReplace } from "../../utils/navigation";
import { EmptyState } from "../../components/shared/PremiumBlocks";

const TITLE = "My bookings";
const LOOK: Record<BookingStatus, { text: string; tone: PillTone }> = {
  REQUESTED: { text: "Waiting for a quote", tone: "wait" },
  QUOTED: { text: "Quote to accept", tone: "wait" },
  BOOKED: { text: "Booked", tone: "good" },
  COMPLETED: { text: "Done", tone: "plain" },
  DECLINED: { text: "Declined", tone: "plain" },
  EXPIRED: { text: "Closed", tone: "plain" },
  CANCELLED: { text: "Cancelled", tone: "bad" },
  CLOSED: { text: "Closed", tone: "plain" },
};

/** Party food and private chef bookings. Quotes, payments and messages open on the booking's own page. */
export default function MyBookingsScreen() {
  const router = useRouter();
  const [items, setItems] = useState<MyBooking[] | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const load = useCallback(async () => {
    setFailure(null);
    try {
      setItems((await myBookingsService.list()).items);
    } catch (err) {
      setFailure(err);
    }
  }, []);
  useFocusEffect(useCallback(() => void load(), [load]));

  const back = () => goBackOrReplace(router, "/(buyer)/profile" as never);
  if (failure) return <SetupScreen title={TITLE} onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!items) return <SetupScreen title={TITLE} onBack={back}><LoadingState label="Loading..." /></SetupScreen>;
  return (
    <SetupScreen title={TITLE} subtitle="Parties and private chefs" onBack={back}>
      {items.length === 0 ? <EmptyState icon="calendar-outline" title="No bookings yet" body="When you ask a cook for a quote, it shows up here." actionLabel="Open Your kitchens" onAction={() => router.push("/(kitchens)/your-kitchens" as never)} /> : null}
      {items.map((item) => (
        <Row
          key={item.id}
          title={item.occasion}
          lines={[`${KIND_NAMES[item.kind]} with ${item.storeName}`, `${shortDay(item.date)}, ${item.fromTime} · ${item.reference}`]}
          pill={LOOK[item.status]}
          onPress={() => void WebBrowser.openBrowserAsync(item.url)}
        />
      ))}
      {items.length > 0 ? <Hint>Each booking opens its own page, where you pay, message the cook or cancel.</Hint> : null}
    </SetupScreen>
  );
}
