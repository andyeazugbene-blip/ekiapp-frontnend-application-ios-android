import React, { useCallback, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";

import { Row, type PillTone } from "../../components/home-cook/KitchenRows";
import { Hint, SetupScreen } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { money, shortDay } from "../../services/kitchenService";
import { EVERY, mealBoxService, type MyMealBox } from "../../services/mealBoxService";
import { classifyFailure } from "../../utils/disputeHelpers";
import { goBackOrReplace } from "../../utils/navigation";
import { EmptyState } from "../../components/shared/PremiumBlocks";

const TITLE = "Your regular meals";
const lookOf = (box: MyMealBox): { text: string; tone: PillTone } => {
  if (box.needsCard) return { text: "Update your card", tone: "bad" };
  if (box.status === "PAUSED") return { text: "Paused", tone: "wait" };
  return box.status === "CANCELLED" ? { text: "Cancelled", tone: "plain" } : { text: "Active", tone: "good" };
};

/** U03: every meal box this buyer gets. Skipping, pausing, cancelling and cards are on each box's own page. */
export default function MyMealBoxesScreen() {
  const router = useRouter();
  const [items, setItems] = useState<MyMealBox[] | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const load = useCallback(async () => {
    setFailure(null);
    try {
      setItems((await mealBoxService.mine()).items);
    } catch (err) {
      setFailure(err);
    }
  }, []);
  useFocusEffect(useCallback(() => void load(), [load]));

  const back = () => goBackOrReplace(router, "/(buyer)/profile" as never);
  if (failure) return <SetupScreen title={TITLE} onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!items) return <SetupScreen title={TITLE} onBack={back}><LoadingState label="Loading..." /></SetupScreen>;
  const open = async (box: MyMealBox) => {
    await WebBrowser.openBrowserAsync(box.url);
    void load();
  };
  return (
    <SetupScreen title={TITLE} subtitle="Meal boxes from your favourite cooks" onBack={back}>
      {items.length === 0 ? <EmptyState icon="cube-outline" title="No meal boxes yet" body="When you subscribe to a cook's meal box, it shows up here." actionLabel="Open Your kitchens" onAction={() => router.push("/(kitchens)/your-kitchens" as never)} /> : null}
      {items.map((box) => (
        <Row
          key={box.id}
          icon="cube-outline"
          title={box.title}
          lines={[box.storeName, `${money(box.totalInCents, box.currency)} ${EVERY[box.frequency]}`, box.nextOn ? `Next box: ${shortDay(box.nextOn)}` : null]}
          pill={lookOf(box)}
          onPress={() => void open(box)}
        />
      ))}
      {items.length > 0 ? <Hint>Open a box to skip one, change the day, pause, cancel or use another card.</Hint> : null}
    </SetupScreen>
  );
}
