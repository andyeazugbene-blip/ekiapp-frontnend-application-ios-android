import React, { useCallback, useRef, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";

import { useAllowancePrompt } from "../../components/home-cook/AllowancePrompt";
import { useKitchen } from "../../components/home-cook/KitchenEntry";
import { ErrorText, Heading, Hint, SetupScreen } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { useBusinessSide } from "../../hooks/useBusinessSide";
import { kitchenService, money, type Meal } from "../../services/kitchenService";
import { membershipService, type MembershipStatus } from "../../services/membershipService";
import { classifyFailure } from "../../utils/disputeHelpers";
import { SmallImage } from "../../components/ui/SmallImage";

const LOOK = {
  LIVE: { text: "On your menu", color: "#076B51", bg: "#E7F4EE" },
  PAUSED: { text: "Hidden", color: "#8A5A00", bg: "#FFF6E0" },
  DRAFT: { text: "Draft", color: "#5F6B66", bg: "#EFEFEF" },
} as const;

export default function KitchenMenuScreen() {
  const router = useRouter();
  const [meals, setMeals] = useState<Meal[] | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [plan, setPlan] = useState<MembershipStatus["listings"] | null>(null);
  const loaded = useRef(false);
  const kitchen = useKitchen();
  const allowance = useAllowancePrompt();

  const load = useCallback(async () => {
    try {
      const { items } = await kitchenService.meals();
      loaded.current = true;
      setFailure(null);
      setMeals(items);
      membershipService.status().then((status) => setPlan(status.listings), () => undefined);
    } catch (err) {
      if (!loaded.current) setFailure(err);
    }
  }, []);
  useFocusEffect(useCallback(() => void load(), [load]));

  const back = () => (router.canGoBack() ? router.back() : router.replace("/(vendor-onboarding)/kitchen-setup" as never));
  const open = (id?: string) => router.push((id ? `/(kitchen)/kitchen-meal?id=${encodeURIComponent(id)}` : "/(kitchen)/kitchen-meal") as never);
  const flip = async (meal: Meal) => {
    setError(null);
    setBusy(meal.id);
    try {
      const next = await kitchenService.setMealStatus(meal.id, meal.status === "LIVE" ? "PAUSED" : "LIVE");
      setMeals((current) => current?.map((entry) => (entry.id === next.id ? next : entry)) ?? null);
      membershipService.status().then((status) => setPlan(status.listings), () => undefined);
    } catch (err) {
      if (allowance.caught(err)) {
        allowance.again.current = () => void flip(meal);
        // It is already saved, only not on the menu.
        allowance.keepDraft.current = () => undefined;
        return;
      }
      setError(err instanceof Error ? err.message : "We couldn't change this meal. Try again.");
    } finally {
      setBusy(null);
    }
  };

  const business = useBusinessSide();
  const methods = (kitchen?.kitchen?.methods ?? []) as string[];
  const others = [
    ...(kitchen?.categories?.foodstuffs && business !== "HOME_COOK" ? [{ title: "Foodstuffs", route: "/(vendor)/foodstuff" }] : []),
    ...(methods.includes("PRIVATE_CHEF") ? [{ title: "Chef packages", route: "/(kitchen)/kitchen-chef" }] : []),
    ...(methods.includes("DINING_EXPERIENCE") ? [{ title: "Experiences", route: "/(kitchen)/kitchen-events" }] : []),
  ];

  if (failure) return <SetupScreen title="Your menu and services" onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!meals) return <SetupScreen title="Your menu and services" onBack={back}><LoadingState label="Loading..." /></SetupScreen>;

  return (
    <SetupScreen title="Your menu and services" subtitle={meals.length ? `${meals.filter((meal) => meal.status === "LIVE").length} of ${meals.length} on your menu` : undefined} onBack={back} action={meals.length ? "Add a meal" : "Add your first meal"} onAction={() => open()}>
      {allowance.prompt}
      {others.length > 0 ? (
        <View style={styles.tabs}>
          <View style={[styles.tab, styles.tabOn]} accessible accessibilityRole="button" accessibilityState={{ selected: true }}><Text style={[styles.tabText, styles.tabTextOn]}>Meals</Text></View>
          {others.map((tab) => (
            <TouchableOpacity key={tab.title} accessibilityRole="button" activeOpacity={0.85} onPress={() => router.push(tab.route as never)} style={styles.tab}><Text style={styles.tabText}>{tab.title}</Text></TouchableOpacity>
          ))}
        </View>
      ) : null}
      {plan && plan.limit > 0 ? <Hint>{`${plan.used} of ${plan.limit} free listings live`}</Hint> : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
      {meals.length === 0 ? (
        <View style={styles.empty}>
          <Ionicons name="restaurant-outline" size={40} color="#076B51" />
          <Heading>Add your first meal</Heading>
          <Hint>Start with one dish you're known for. You can add more once your store is open.</Hint>
        </View>
      ) : null}
      {meals.map((meal) => {
        const look = LOOK[meal.status];
        return (
          <View key={meal.id} style={styles.card}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${meal.title}. ${look.text}. Edit`} activeOpacity={0.85} onPress={() => open(meal.id)} style={styles.top}>
              {meal.images[0] ? <SmallImage uri={meal.images[0]} style={styles.photo} /> : <View style={[styles.photo, styles.noPhoto]}><Ionicons name="image-outline" size={22} color="#5F6B66" /></View>}
              <View style={styles.flex}>
                <Text style={styles.title} numberOfLines={2}>{meal.title}</Text>
                <Text style={styles.price}>{`${meal.sizes.length > 1 ? "From " : ""}${money(meal.fromPriceInCents, meal.currency)}${meal.stock !== null ? ` · ${meal.stock} ready` : ""}`}</Text>
                <View style={[styles.badge, { backgroundColor: look.bg }]}><Text style={[styles.badgeText, { color: look.color }]}>{look.text}</Text></View>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#5F6B66" />
            </TouchableOpacity>
            {meal.status !== "LIVE" && meal.missing.length > 0 ? (
              <Text style={styles.missing}>{`To finish: ${meal.missing.join(", ")}`}</Text>
            ) : (
              <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${meal.status === "LIVE" ? "Hide" : "Show"} ${meal.title}`} disabled={busy !== null} onPress={() => void flip(meal)} style={styles.flip}>
                <Text style={styles.flipText}>{busy === meal.id ? "Saving..." : meal.status === "LIVE" ? "Hide from buyers" : "Put on your menu"}</Text>
              </TouchableOpacity>
            )}
          </View>
        );
      })}
    </SetupScreen>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tab: { minHeight: 44, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1, borderColor: "#E2E9E5", backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center" },
  tabOn: { backgroundColor: "#076B51", borderColor: "#076B51" },
  tabText: { color: "#1F2A26", fontFamily: "Manrope-SemiBold", fontSize: 14 },
  tabTextOn: { color: "#FFFFFF" },
  flex: { flex: 1 },
  empty: { alignItems: "center", gap: 8, paddingVertical: 48 },
  card: { backgroundColor: "#FFFFFF", borderRadius: 16, borderWidth: 1, borderColor: "#E2E9E5", overflow: "hidden" },
  top: { flexDirection: "row", alignItems: "center", gap: 14, padding: 14 },
  photo: { width: 72, height: 72, borderRadius: 12, backgroundColor: "#F1F4F2" },
  noPhoto: { alignItems: "center", justifyContent: "center" },
  title: { color: "#1F2A26", fontFamily: "Manrope-Bold", fontSize: 15 },
  price: { color: "#5F6B66", fontFamily: "Outfit-Regular", fontSize: 13, marginTop: 2 },
  badge: { alignSelf: "flex-start", borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4, marginTop: 6 },
  badgeText: { fontFamily: "Outfit-Medium", fontSize: 12 },
  missing: { color: "#8A5A00", backgroundColor: "#FFF6E0", fontFamily: "Outfit-Regular", fontSize: 13, lineHeight: 18, paddingHorizontal: 14, paddingVertical: 10 },
  flip: { minHeight: 44, alignItems: "center", justifyContent: "center", borderTopWidth: 1, borderTopColor: "#E2E9E5" },
  flipText: { color: "#076B51", fontFamily: "Manrope-SemiBold", fontSize: 14 },
});
