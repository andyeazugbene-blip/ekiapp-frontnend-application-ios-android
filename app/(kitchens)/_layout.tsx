import { Ionicons } from "@expo/vector-icons";
import { Redirect, Tabs, useSegments } from "expo-router";
import React, { useEffect } from "react";
import { ActivityIndicator, View } from "react-native";

import { useBuyerBar } from "../../components/buyer/buyerBar";
import { useAuthStore } from "../../stores/authStore";
import { useFeatureStore } from "../../stores/featureStore";

/** Handbook 6a: the bar inside "Your kitchens". The shop keeps its own bar, with Cart and Wallet. */
const TABS: { name: string; title: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { name: "your-kitchens", title: "Home", icon: "home-outline" },
  { name: "kitchens-orders", title: "Orders", icon: "receipt-outline" },
  { name: "kitchens-following", title: "Following", icon: "heart-outline" },
  { name: "kitchens-messages", title: "Messages", icon: "chatbubble-ellipses-outline" },
  { name: "kitchens-account", title: "Account", icon: "person-outline" },
];

/** "Your kitchens": the buyer's own space for home cooked food, opened from the shop's home. Back from its home returns to the shop. */
export default function KitchensLayout() {
  const bar = useBuyerBar();
  const isInitializing = useAuthStore((s) => s.isInitializing);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const accountId = useAuthStore((s) => s.user?.id) ?? "guest";
  const homeCook = useFeatureStore((s) => s.homeCook);
  const known = useFeatureStore((s) => s.known);
  const load = useFeatureStore((s) => s.load);
  const segments = useSegments() as string[];
  useEffect(() => void load(), [load]);
  const screen = segments[1] ?? "your-kitchens";
  const here = segments[0] === "(kitchens)";

  if (isInitializing || (!homeCook && !known)) {
    return <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#FFFFFF" }}><ActivityIndicator color="#076B51" /></View>;
  }
  if (here && !homeCook) return <Redirect href="/(buyer)" />;
  if (here && !isAuthenticated && screen !== "your-kitchens") {
    return <Redirect href={{ pathname: "/(auth)/login", params: { redirect: `/(kitchens)/${screen}` } }} />;
  }
  return (
    <Tabs key={accountId} backBehavior="initialRoute" initialRouteName="your-kitchens" screenOptions={bar}>
      {TABS.map((tab) => (
        <Tabs.Screen key={tab.name} name={tab.name} options={{ title: tab.title, tabBarIcon: ({ color, size }) => <Ionicons name={tab.icon} size={size} color={color} /> }} />
      ))}
    </Tabs>
  );
}
