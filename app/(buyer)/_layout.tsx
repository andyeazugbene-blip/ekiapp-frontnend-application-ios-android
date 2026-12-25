import React, { useEffect } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { Redirect, Tabs, useSegments } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useCartStore } from "../../stores/cartStore";
import { useFeatureStore } from "../../stores/featureStore";
import { useAuthStore } from "../../stores/authStore";
import { useBuyerBar } from "../../components/buyer/buyerBar";
import { FeatureGate } from "../../components/shared/FeatureGate";
import { CloseWhenLeft } from "../../components/shared/CloseWhenLeft";
import { EdgeSwipeBack } from "../../components/layout/EdgeSwipeBack";

const SHOP_TAB_SCREENS = ["community-buy", "messages", "cart", "wallet"] as const;
/** The screens people come back to all the time. Everything else closes when they go back from it. */
const STAY_OPEN = ["index", "explore", "orders", "following", "profile", ...SHOP_TAB_SCREENS];

interface TabItem { name: string; title: string; icon: keyof typeof Ionicons.glyphMap }
/** Community Buy keeps a short label: the full name would be cut off at this width. */
const SHOP_TABS: TabItem[] = [
  { name: "index", title: "Home", icon: "home-outline" },
  { name: "community-buy", title: "Community", icon: "people-outline" },
  { name: "messages", title: "Messages", icon: "chatbubble-ellipses-outline" },
  { name: "cart", title: "Cart", icon: "cart-outline" },
  { name: "wallet", title: "Wallet", icon: "wallet-outline" },
];
function CartBadge() {
  const items = useCartStore((s) => s.items);
  const totalItems = items.reduce((sum, item) => sum + item.quantity, 0);
  if (totalItems === 0) return null;
  return (
    <View style={{ position: "absolute", top: -3, right: -5, minWidth: 16, height: 16, borderRadius: 8, backgroundColor: "#B42318", alignItems: "center", justifyContent: "center", paddingHorizontal: 4 }}>
      <Text style={{ color: "#FFFFFF", fontSize: 9, fontFamily: "Manrope-Bold" }}>{totalItems > 9 ? "9+" : totalItems}</Text>
    </View>
  );
}

/** What someone can see before they have an account. Everything else asks them to sign in, then returns. */
const GUEST_SCREENS = new Set(["index", "explore", "product-detail", "vendor-detail"]);

export default function BuyerLayout() {
  const bar = useBuyerBar();
  const isInitializing = useAuthStore((s) => s.isInitializing);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const accountId = useAuthStore((s) => s.user?.id) ?? "guest";
  const segments = useSegments() as string[];
  const loadFeatures = useFeatureStore((s) => s.load);
  const communityBuy = useFeatureStore((s) => s.communityBuy);
  useEffect(() => void loadFeatures(), [loadFeatures]);
  const screen = segments[1] ?? "index";

  if (isInitializing) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#F1F4F2" }}>
        <ActivityIndicator color="#076B51" />
      </View>
    );
  }

  // This layout stays mounted while the app moves elsewhere, so only act on its own screens.
  if (!isAuthenticated && segments[0] === "(buyer)" && !GUEST_SCREENS.has(screen)) {
    return <Redirect href={{ pathname: "/(auth)/login", params: { redirect: `/(buyer)/${screen}` } }} />;
  }

  return (
    <EdgeSwipeBack tabScreens={SHOP_TAB_SCREENS}>
    <Tabs
      // A different account (or signing out) starts every tab fresh, so no screen keeps the last person's data.
      key={accountId}
      backBehavior="fullHistory"
      screenLayout={({ route, navigation, children }) => <CloseWhenLeft route={route} navigation={navigation} keep={STAY_OPEN}><FeatureGate route={route}>{children}</FeatureGate></CloseWhenLeft>}
      screenOptions={bar}
    >
      {SHOP_TABS.map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            href: tab.name === "community-buy" && !communityBuy ? null : undefined,
            title: tab.title,
            tabBarIcon: ({ color, size }) => (
              <View>
                <Ionicons name={tab.icon} size={size} color={color} />
                {tab.name === "cart" ? <CartBadge /> : null}
              </View>
            ),
          }}
        />
      ))}
      <Tabs.Screen name="orders" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="following" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="profile" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="explore" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="checkout" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="product-detail" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="vendor-detail" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="message-chat" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="track-order" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="report-issue" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="dispute-detail" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="contact-support" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="delivery-unavailable" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="referral-program" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="invite-friend" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="reward-history" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="my-bookings" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="saved-addresses" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="payment-methods" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="my-meal-boxes" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="rewards" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="favorites" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="gift-card-detail" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="gift-cards" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="leave-review" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="deals" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="notifications" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="regular-deliveries" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="regular-deliveries-browse" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="regular-delivery-offer" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="regular-delivery-detail" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="community-buy-campaign" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="community-buy-organiser" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="community-buy-organiser-campaign" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="community-buy-offer-campaign" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="community-buy-organiser-payouts" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="my-community-buys" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="community-buy-support-cases" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="community-buy-how-it-works" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="community-buy-quantity" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="community-buy-review" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="community-buy-payment" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="community-buy-contribution-confirmed" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="community-buy-share" options={{ href: null, tabBarStyle: { display: "none" } }} />
    </Tabs>
    </EdgeSwipeBack>
  );
}
