import React, { useCallback, useEffect, useState } from "react";
import { Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";

import { Pill, Row } from "../../components/home-cook/KitchenRows";
import { SetupScreen } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { loyaltyService, type LoyaltyCard } from "../../services/webOrderService";
import { classifyFailure } from "../../utils/disputeHelpers";
import { goBackOrReplace } from "../../utils/navigation";
import { EmptyState } from "../../components/shared/PremiumBlocks";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

function Stamps({ have, need }: { have: number; need: number }) {
  return (
    <View accessible accessibilityLabel={`${have} of ${need} stamps`} style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
      {Array.from({ length: need }, (_, index) => (
        <View key={index} style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: "#076B51", backgroundColor: index < have ? "#076B51" : "transparent" }} />
      ))}
    </View>
  );
}

/** Handbook M15 "Your rewards with [Kitchen]": stamps, the next reward and its terms. Rewards apply by themselves at checkout. */
export default function RewardsScreen() {
  const router = useRouter();
  const { store } = useLocalSearchParams<{ store?: string }>();
  const [cards, setCards] = useState<LoyaltyCard[] | null>(null);
  const [failure, setFailure] = useState<unknown>(null);

  const load = useCallback(() => {
    setFailure(null);
    const request = store
      ? loyaltyService.forStore(store).then((answer) => (answer.card ? [answer.card] : []))
      : loyaltyService.mine().then((answer) => answer.items);
    request.then(setCards).catch(setFailure);
  }, [store]);
  useEffect(load, [load]);

  const back = () => goBackOrReplace(router, "/(buyer)" as any);
  if (failure) return <SetupScreen title="Your rewards" onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={load} /></SetupScreen>;
  if (!cards) return <SetupScreen title="Your rewards" onBack={back}><LoadingState label="Loading your rewards…" /></SetupScreen>;
  const title = store && cards[0] ? `Your rewards with ${cards[0].storeName}` : "Your rewards";

  return (
    <SetupScreen title={title} onBack={back}>
      {cards.length === 0 ? <EmptyState icon="gift-outline" title="No stamp cards yet" body="Sellers with a reward show it here once you've finished an order with them." /> : null}
      {cards.map((card) => (
        <View key={card.vendorId} style={{ marginBottom: 18 }}>
          <Row
            icon="ribbon-outline"
            title={card.storeName}
            lines={[`${card.stamps} of ${card.needed} finished orders`, `Next reward: ${card.reward}`]}
            onPress={() => router.push(`/store/${card.storeSlug}` as any)}
          />
          <Stamps have={card.stamps} need={card.needed} />
          {card.open ? (
            <View style={{ marginTop: 10, flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Pill text="Ready to use" tone="good" />
              <Text style={{ color: "#1F2A26", flexShrink: 1 }}>{`${card.open.offer} your next order, until ${day(card.open.expiresAt)}. It comes off at checkout by itself.`}</Text>
            </View>
          ) : null}
          <Text style={{ color: "#5F6B66", fontSize: 12, fontFamily: "Outfit-Regular", marginTop: 8 }}>
            {`A stamp for each finished order${card.minimum ? ` of ${card.minimum} or more` : ""}. A reward lasts ${card.rewardDays} days and is a discount, not cash. A refunded order loses its stamp.`}
          </Text>
        </View>
      ))}
    </SetupScreen>
  );
}
