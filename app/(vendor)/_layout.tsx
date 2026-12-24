import React, { useEffect } from "react";
import { ActivityIndicator, View, useWindowDimensions } from "react-native";
import { Redirect, Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { ColorValue, Platform, StyleSheet, Text, View as RNView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { TAB_BAR_HEIGHT, TAB_BAR_GAP } from "../../components/layout/tabBarConstants";
import { homeCookService } from "../../services/homeCookService";
import { useFeatureStore } from "../../stores/featureStore";
import { useAuthStore } from "../../stores/authStore";
import { CloseWhenLeft } from "../../components/shared/CloseWhenLeft";
import { EdgeSwipeBack } from "../../components/layout/EdgeSwipeBack";

const SHOP_TAB_SCREENS = ["orders", "foodstuff", "buyers", "earnings"] as const;
const KITCHEN_TAB_SCREENS = [...SHOP_TAB_SCREENS, "calendar", "grow-sales", "more"] as const;
/** The screens people come back to all the time. Everything else closes when they go back from it. */
const STAY_OPEN = ["index", ...KITCHEN_TAB_SCREENS];

type Icon = keyof typeof Ionicons.glyphMap;
interface TabItem { name: string; title: string; icon: Icon; outline: Icon; twoLines?: boolean }
const SHOP_TABS: TabItem[] = [
  { name: "index", title: "Dashboard", icon: "grid", outline: "grid-outline" },
  { name: "orders", title: "Orders", icon: "bag-handle", outline: "bag-handle-outline" },
  { name: "foodstuff", title: "Foodstuff", icon: "cart", outline: "cart-outline" },
  { name: "buyers", title: "Buyers", icon: "people", outline: "people-outline" },
  { name: "earnings", title: "Earnings", icon: "wallet", outline: "wallet-outline" },
];
/** Handbook 6a. A seller with only foodstuffs keeps the bar above. */
const KITCHEN_TABS: TabItem[] = [
  { name: "index", title: "Home", icon: "home", outline: "home-outline" },
  { name: "orders", title: "Orders & bookings", icon: "bag-handle", outline: "bag-handle-outline", twoLines: true },
  { name: "calendar", title: "Calendar", icon: "calendar", outline: "calendar-outline" },
  { name: "grow-sales", title: "Grow", icon: "trending-up", outline: "trending-up-outline" },
  { name: "more", title: "More", icon: "menu", outline: "menu-outline" },
];

export default function VendorLayout() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const isInitializing = useAuthStore((s) => s.isInitializing);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const role = useAuthStore((s) => s.user?.role);
  const hasVendor = useAuthStore((s) => s.user?.hasVendor === true);
  const userId = useAuthStore((s) => s.user?.id);
  const cooks = useFeatureStore((s) => Boolean(userId) && s.cookFor === userId);
  const setCook = useFeatureStore((s) => s.setCook);
  const loadFeatures = useFeatureStore((s) => s.load);
  useEffect(() => {
    if (!userId || !hasVendor) return;
    void loadFeatures();
    // A store opened from a notification never passes the dashboard, so ask here too.
    homeCookService.state().then((state) => setCook(userId, state.enabled && Boolean(state.categories?.homeCook)), () => undefined);
  }, [hasVendor, loadFeatures, setCook, userId]);

  if (isInitializing) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#F9F9F9" }}>
        <ActivityIndicator color="#076B51" />
      </View>
    );
  }

  if (!isAuthenticated) {
    return <Redirect href={{ pathname: "/(auth)/login", params: { role: "vendor" } }} />;
  }

  // Community Buy Workstream 1: gate on capability (a real Vendor row),
  // not on role — opening a store no longer flips role away from
  // "buyer" (backend vendors.service.ts createVendor), so this used to
  // bounce a buyer-with-a-store back to /(buyer) unless something had
  // pre-emptively called switchRole() first (the exact bug patched
  // earlier this session in role-select.tsx/(buyer)/index.tsx). No store
  // at all is still the only real reason to keep someone out. Supplier
  // Centre used to live here with a hasVendor bypass — real-device testing
  // showed that still left it wrapped in this Tabs navigator's own chrome
  // for a Vendor+SupplierAccount user, so it now lives in its own
  // independent route group (app/(supplier)/) instead of being special-
  // cased here at all.
  if (!hasVendor) {
    return <Redirect href="/(buyer)" />;
  }

  if (role === "admin") {
    return <Redirect href="/(admin)" />;
  }

  return (
    <EdgeSwipeBack tabScreens={cooks ? KITCHEN_TAB_SCREENS : SHOP_TAB_SCREENS}>
    <Tabs
      backBehavior="fullHistory"
      screenLayout={({ route, navigation, children }) => <CloseWhenLeft route={route} navigation={navigation} keep={STAY_OPEN}>{children}</CloseWhenLeft>}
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
          paddingHorizontal: 0,
        },
        tabBarLabelStyle: {
          marginHorizontal: 0,
          // "Messages" and "Community" would be cut off on the narrowest phones.
          fontSize: width < 360 ? 9 : 10,
          lineHeight: 13,
          fontFamily: "Manrope-Bold",
          marginTop: 0,
        },
      }}
    >
      {(cooks ? KITCHEN_TABS : SHOP_TABS).map((tab) => (
        <Tabs.Screen
          key={tab.name}
          name={tab.name}
          options={{
            href: undefined,
            title: tab.title,
            tabBarLabel: tab.twoLines
              ? ({ color }) => <Text style={[iconStyles.twoLines, { color }]} numberOfLines={2}>{tab.title}</Text>
              : undefined,
            tabBarIcon: ({ color, focused }) => <TabIcon focused={focused} color={color} name={tab.icon} outline={tab.outline} />,
          }}
        />
      ))}
      {cooks
        ? ["foodstuff", "buyers", "earnings"].map((name) => <Tabs.Screen key={name} name={name} options={{ href: null }} />)
        : ["calendar", "grow-sales", "more"].map((name) => <Tabs.Screen key={name} name={name} options={{ href: null, tabBarStyle: { display: "none" } }} />)}

      <Tabs.Screen name="first-sale-campaign" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="referrals" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="messages" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="contact-support" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="settings" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="payout-account" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="edit-store-profile" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="edit-personal-profile" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="markets" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="activation" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="buyers-profile" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="analytics" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="app-welcome-offer" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="cook-customers" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="trade-prices" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="loyalty" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="early-access" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="first-order-offer" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="review-cards" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="seasons" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="season" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="campaigns" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="campaign" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="coupon-history" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="create-discount" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="create-bundle" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="bundle-history" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="create-flash-sale" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="flash-sale-history" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="send-offer" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="promo-link" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="share-store-link" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="payout-mode" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="withdraw-payout" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="payout-requested" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="payout-history" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="subscription-plans" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="escrow-guide" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="plan-free" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="plan-growth" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="plan-pro" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="payment-details" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="plan-active" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="paywall-limit" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="membership" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="foodstuff-detail" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="foodstuff-add" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="foodstuff-edit" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="delivery" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="delivery-zone" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="delivery-tracking" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="order-detail" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="message-chat" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="notifications" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="publish-check" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="store-preview" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="mark-shipped" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="dispute-detail" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="delivery-proof" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="order-completed" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="upgrade-prompt" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="automation-center" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="automation-detail" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="automation-activity" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="notification-permission" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="regular-deliveries" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="regular-delivery-offer-edit" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="regular-delivery-subscriber-detail" options={{ href: null, tabBarStyle: { display: "none" } }} />
      <Tabs.Screen name="regular-delivery-insights" options={{ href: null, tabBarStyle: { display: "none" } }} />
    </Tabs>
    </EdgeSwipeBack>
  );
}

function TabIcon({
  focused,
  color,
  name,
  outline,
}: {
  focused: boolean;
  color: ColorValue;
  name: keyof typeof Ionicons.glyphMap;
  outline: keyof typeof Ionicons.glyphMap;
}) {
  return (
    <RNView style={iconStyles.wrap}>
      <Ionicons name={focused ? name : outline} size={22} color={color} />
      {focused ? <RNView style={[iconStyles.dot, { backgroundColor: color }]} /> : null}
    </RNView>
  );
}

const iconStyles = StyleSheet.create({
  twoLines: { fontSize: 9, lineHeight: 10, fontFamily: "Manrope-Bold", textAlign: "center" },
  wrap: {
    alignItems: "center",
    justifyContent: "center",
    minHeight: 26,
  },
  dot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    marginTop: Platform.OS === "ios" ? 2 : 1,
  },
});
