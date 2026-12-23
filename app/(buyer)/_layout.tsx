import React, { useEffect } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { Redirect, Tabs, useSegments } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useCartStore } from "../../stores/cartStore";
import { onlyKitchens, useFeatureStore } from "../../stores/featureStore";
import { useAuthStore } from "../../stores/authStore";
import { TAB_BAR_HEIGHT, TAB_BAR_GAP } from "../../components/layout/tabBarConstants";
import { EdgeSwipeBack } from "../../components/layout/EdgeSwipeBack";

const SHOP_TAB_SCREENS = ["community-buy", "messages", "cart", "wallet"] as const;
const KITCHEN_TAB_SCREENS = [...SHOP_TAB_SCREENS, "orders", "following", "profile"] as const;

interface TabItem { name: string; title: string; icon: keyof typeof Ionicons.glyphMap }
/** Community Buy keeps a short label: the full name would be cut off at this width. */
const SHOP_TABS: TabItem[] = [
  { name: "index", title: "Home", icon: "home-outline" },
  { name: "community-buy", title: "Community", icon: "people-outline" },
  { name: "messages", title: "Messages", icon: "chatbubble-ellipses-outline" },
  { name: "cart", title: "Cart", icon: "cart-outline" },
  { name: "wallet", title: "Wallet", icon: "wallet-outline" },
];
/** Handbook 6a: the buyer's bar when home shows only their own kitchens. */
const KITCHEN_TABS: TabItem[] = [
  { name: "index", title: "Home", icon: "home-outline" },
  { name: "orders", title: "Orders", icon: "receipt-outline" },
  { name: "following", title: "Following", icon: "heart-outline" },
  { name: "messages", title: "Messages", icon: "chatbubble-ellipses-outline" },
  { name: "profile", title: "Account", icon: "person-outline" },
];

function CartBadge() {
  const items = useCartStore((s) => s.items);
  const totalItems = items.reduce((sum, item) => sum + item.quantity, 0);
  if (totalItems === 0) return null;
  return (
    <View style={{ position: "absolute", top: -3, right: -5, minWidth: 16, height: 16, borderRadius: 8, backgroundColor: "#FB6363", alignItems: "center", justifyContent: "center", paddingHorizontal: 4 }}>
      <Text style={{ color: "#FFFFFF", fontSize: 9, fontWeight: "800" }}>{totalItems > 9 ? "9+" : totalItems}</Text>
    </View>
  );
}

/** What someone can see before they have an account. Everything else asks them to sign in, then returns. */
const GUEST_SCREENS = new Set(["index", "explore", "product-detail", "vendor-detail"]);

export default function BuyerLayout() {
  const insets = useSafeAreaInsets();
  const isInitializing = useAuthStore((s) => s.isInitializing);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const role = useAuthStore((s) => s.user?.role);
  const accountId = useAuthStore((s) => s.user?.id) ?? "guest";
  const segments = useSegments() as string[];
  const kitchensOnly = useFeatureStore(onlyKitchens);
  const loadFeatures = useFeatureStore((s) => s.load);
  useEffect(() => void loadFeatures(), [loadFeatures]);
  const screen = segments[1] ?? "index";

  if (isInitializing) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#F9F9F9" }}>
        <ActivityIndicator color="#076B51" />
      </View>
    );
  }

  // This layout stays mounted while the app moves elsewhere, so only act on its own screens.
  if (!isAuthenticated && segments[0] === "(buyer)" && !GUEST_SCREENS.has(screen)) {
    return <Redirect href={{ pathname: "/(auth)/login", params: { redirect: `/(buyer)/${screen}` } }} />;
  }



  return (
    <EdgeSwipeBack tabScreens={kitchensOnly ? KITCHEN_TAB_SCREENS : SHOP_TAB_SCREENS}>
    <Tabs
      // A different account (or signing out) starts every tab fresh, so no screen keeps the last person's data.
      key={accountId}
      backBehavior="history"
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: "#076B51",
        tabBarInactiveTintColor: "#9AA3A0",
        tabBarStyle: {
          position: "absolute",
          left: 14,
          right: 14,
          bottom: Math.max(insets.bottom, TAB_BAR_GAP),
          height: TAB_BAR_HEIGHT,
          paddingTop: 4,
          paddingBottom: 4,
          backgroundColor: "#FFFFFF",
          borderTopWidth: 0,
          borderRadius: 24,
          shadowColor: "#000",
          shadowOffset: { width: 0, height: 8 },
          shadowOpacity: 0.12,
          shadowRadius: 18,
          elevation: 14,
        },
        tabBarItemStyle: {
          paddingVertical: 0,
        },
        tabBarLabelStyle: {
          fontSize: 10,
          lineHeight: 13,
          fontFamily: "Manrope-Bold",
          marginTop: 0,
        },
      }}
    >
      {(kitchensOnly ? KITCHEN_TABS : SHOP_TABS).map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            href: undefined,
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
      {/* Still one tap away from home or the account page, and still with the bottom bar. */}
      {kitchensOnly
        ? ["community-buy", "cart", "wallet"].map((name) => <Tabs.Screen key={name} name={name} options={{ href: null }} />)
        : ["orders", "following", "profile"].map((name) => <Tabs.Screen key={name} name={name} options={{ href: null, tabBarStyle: { display: "none" } }} />)}
      <Tabs.Screen name="explore" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="checkout" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="order-confirmation" options={{ href: null, tabBarStyle: { display: "none" } }} />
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
