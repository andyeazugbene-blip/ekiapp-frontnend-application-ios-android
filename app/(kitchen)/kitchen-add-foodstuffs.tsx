import React, { useState } from "react";
import { useRouter } from "expo-router";

import { Row } from "../../components/home-cook/KitchenRows";
import { Heading, Notice, SetupScreen } from "../../components/home-cook/SetupUI";
import { kitService } from "../../services/kitService";
import { reasonOf } from "../../services/kitchenToolsService";

/** CX07 for a cook: add Foodstuffs to the same store. */
export default function KitchenAddFoodstuffsScreen() {
  const router = useRouter();
  const [added, setAdded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const back = () => (router.canGoBack() ? router.back() : router.replace("/(vendor)" as never));
  const add = async () => {
    setBusy(true); setError(null);
    try { await kitService.addFoodstuffs(); setAdded(true); } catch (err) { setError(reasonOf(err, "We couldn't add Foodstuffs. Try again.")); } finally { setBusy(false); }
  };

  if (added) {
    return (
      <SetupScreen title="Foodstuffs added" onBack={back}>
        <Notice tone="good" title="Your store sells both now">Buyers see two sections as soon as your first foodstuff is on sale.</Notice>
        <Heading>What's next</Heading>
        <Row icon="basket-outline" title="Add your first foodstuff" lines={["Name, photo, weight, price and stock"]} onPress={() => router.push("/(vendor)/foodstuff-add" as never)} />
        <Row icon="car-outline" title="Set up foodstuff delivery" lines={["Where you send parcels and what it costs"]} onPress={() => router.push("/(vendor)/delivery" as never)} />
      </SetupScreen>
    );
  }
  return (
    <SetupScreen title="Sell foodstuff too?" subtitle="Your store, buyers and earnings stay the same." onBack={back} action="Add Foodstuffs" onAction={() => void add()} busy={busy} error={error}>
      <Row icon="storefront-outline" title="What stays the same" lines={["Your store link, buyers, reviews, earnings and membership"]} />
      <Row icon="cube-outline" title="What's new" lines={["Stock, weights and parcel delivery for packaged food and ingredients"]} />
      <Row icon="shield-checkmark-outline" title="Foodstuffs needs its own checks" lines={["Each listing follows Eki's foodstuff rules. Your kitchen approval doesn't change."]} />
    </SetupScreen>
  );
}
