import React, { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";

import { Card } from "../../components/home-cook/KitchenInputs";
import { Row } from "../../components/home-cook/KitchenRows";
import { Chips, Heading, Hint, LinkButton, Notice, SetupScreen } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { money } from "../../services/kitchenService";
import { kitService, type SideNumbers, type Sides, type SidesPeriod } from "../../services/kitService";
import { classifyFailure } from "../../utils/disputeHelpers";

const PERIODS = [{ value: "30d", label: "30 days" }, { value: "90d", label: "90 days" }, { value: "all", label: "All time" }];
const orders = (count: number) => `${count} ${count === 1 ? "order" : "orders"}`;

/** CX09: each side of the store on its own, and together. */
export default function KitchenSidesScreen() {
  const router = useRouter();
  const [period, setPeriod] = useState<SidesPeriod>("30d");
  const [data, setData] = useState<Sides | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const load = useCallback(async () => {
    setFailure(null);
    try { setData(await kitService.sides(period)); } catch (err) { setData(null); setFailure(err); }
  }, [period]);
  useFocusEffect(useCallback(() => void load(), [load]));
  const back = () => (router.canGoBack() ? router.back() : router.replace("/(vendor)" as never));

  const side = (title: string, numbers: SideNumbers, extra?: string) => (
    <Card key={title}>
      <Text style={styles.title} accessibilityRole="header">{title}</Text>
      <Text style={styles.amount}>{money(numbers.earningsMinor, data!.currency)}</Text>
      <Text style={styles.text}>{`${orders(numbers.orders)} · ${numbers.buyers} ${numbers.buyers === 1 ? "buyer" : "buyers"}`}</Text>
      {extra ? <Text style={styles.text}>{extra}</Text> : null}
    </Card>
  );

  return (
    <SetupScreen title="How each side is doing" onBack={back}>
      <Chips label="Period" options={PERIODS} selected={[period]} onToggle={(value) => setPeriod(value as SidesPeriod)} />
      {failure ? <FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /> : !data ? <LoadingState label="Loading..." /> : (
        <View style={styles.list}>
          {data.both.orders === 0 ? <Notice tone="info" title="No paid orders in this time">Your numbers appear after your first paid order.</Notice> : null}
          {side("Foodstuffs", data.foodstuffs)}
          {side("Home Cook", data.homeCook)}
          {side("Both", data.both, `${data.both.buyersOfBoth} ${data.both.buyersOfBoth === 1 ? "buyer buys" : "buyers buy"} from both sides`)}
          <Hint>What you keep from paid orders, before any withdrawal fee. Refunded orders aren't counted.</Hint>
          {data.otherCurrencyOrders > 0 ? <Hint>{`${orders(data.otherCurrencyOrders)} in another currency ${data.otherCurrencyOrders === 1 ? "isn't" : "aren't"} included.`}</Hint> : null}
          {data.kits.length > 0 ? <Heading>Kit or cooked?</Heading> : null}
          {data.kits.map((kit) => <Row key={kit.id} icon="basket-outline" title={kit.name} lines={[`Kit: ${orders(kit.kitOrders)}`, kit.dish && kit.dishOrders !== null ? `${kit.dish}, cooked: ${orders(kit.dishOrders)}` : null]} onPress={() => router.push(`/(kitchen)/kitchen-kit?id=${encodeURIComponent(kit.id)}` as never)} />)}
          <LinkButton title="View details" onPress={() => router.push("/(vendor)/analytics" as never)} />
        </View>
      )}
    </SetupScreen>
  );
}

const styles = StyleSheet.create({
  list: { gap: 14 },
  title: { color: "#1F2A26", fontFamily: "Manrope-Bold", fontSize: 15 },
  amount: { color: "#076B51", fontFamily: "Manrope-Bold", fontSize: 26 },
  text: { color: "#5F6B66", fontFamily: "Outfit-Regular", fontSize: 14, lineHeight: 20 },
});
