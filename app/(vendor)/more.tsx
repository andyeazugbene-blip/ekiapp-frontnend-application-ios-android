import React, { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";

import { KitchenEntry, useKitchen } from "../../components/home-cook/KitchenEntry";
import { Row } from "../../components/home-cook/KitchenRows";
import { Heading, LinkButton, SetupScreen } from "../../components/home-cook/SetupUI";
import { BreakNotice } from "../../components/vendor/StoreOptions";
import { useAuth } from "../../hooks/useAuth";
import { goToStart } from "../../utils/startScreen";
import { useAuthStore } from "../../stores/authStore";
import { useBusinessSide } from "../../hooks/useBusinessSide";

type Item = { icon: React.ComponentProps<typeof Row>["icon"]; title: string; body: string; route: string };

/** The rest of a kitchen's business, in the handbook's groups (6a: menu, buyers, store and business). */
export default function MoreScreen() {
  const router = useRouter();
  const kitchen = useKitchen();
  const { logout } = useAuth();
  const [leaving, setLeaving] = useState(false);
  // Home Cook is its own space: foodstuff tools are in Foodstuffs and All business.
  const foodstuffs = useBusinessSide() !== "HOME_COOK" && kitchen?.categories?.foodstuffs !== false;
  const has = (...methods: string[]) => methods.some((method) => (kitchen?.kitchen?.methods as string[] | undefined)?.includes(method));

  const groups: { title: string; items: Item[] }[] = [
    {
      title: "Your menu and services",
      items: [
        { icon: "restaurant-outline", title: "Your menu", body: "Meals, sizes, extras and meal boxes", route: "/(kitchen)/kitchen-menu" },
        ...(foodstuffs ? [{ icon: "cube-outline", title: "Foodstuffs", body: "Your listings and stock", route: "/(vendor)/foodstuff" } as Item] : []),
        ...(has("PRIVATE_CHEF") ? [{ icon: "person-outline", title: "Chef packages", body: "Your profile, days and packages", route: "/(kitchen)/kitchen-chef" } as Item] : []),
        ...(has("DINING_EXPERIENCE") ? [{ icon: "wine-outline", title: "Experiences", body: "Places, events and seats", route: "/(kitchen)/kitchen-events" } as Item] : []),
        { icon: "cart-outline", title: "Shopping list", body: "What to buy, and what a day cost", route: "/(kitchen)/kitchen-shopping" },
      ],
    },
    {
      title: "Your buyers",
      items: [
        { icon: "people-outline", title: "Your buyers", body: "Who bought, and what", route: "/(vendor)/buyers" },
        { icon: "chatbubble-ellipses-outline", title: "Messages", body: "Enquiries, orders and Eki support", route: "/(vendor)/messages" },
      ],
    },
    {
      title: "Money",
      items: [
        { icon: "wallet-outline", title: "Earnings", body: "Pending, available and payouts", route: "/(vendor)/earnings" },
        ...(foodstuffs && kitchen?.categories?.homeCook?.status === "APPROVED" ? [{ icon: "stats-chart-outline", title: "How each side is doing", body: "Foodstuffs and Home Cook, apart and together", route: "/(kitchen)/kitchen-sides" } as Item] : []),
        { icon: "ribbon-outline", title: "Membership", body: "Your plan and allowance", route: "/(vendor)/membership" },
      ],
    },
    {
      title: "Your store",
      items: [
        { icon: "link-outline", title: "Store link and QR code", body: "Share it, choose what opens first, or take a break", route: "/(vendor)/share-store-link" },
        { icon: "eye-outline", title: "Preview store", body: "What buyers see", route: "/(vendor)/store-preview" },
        { icon: "create-outline", title: "Store profile", body: "Name, photos and description", route: "/(vendor)/edit-store-profile" },
        { icon: "bag-handle-outline", title: "Collection and delivery", body: "How buyers get their food", route: "/(kitchen)/kitchen-hours" },
        ...(foodstuffs ? [{ icon: "car-outline", title: "Foodstuff delivery", body: "Areas and prices", route: "/(vendor)/delivery" } as Item] : []),
        { icon: "settings-outline", title: "Settings", body: "Account, notifications and help", route: "/(vendor)/settings" },
      ],
    },
  ];

  return (
    <SetupScreen title="More" subtitle="Your menu, buyers, money and store" tab>
      <BreakNotice />
      <KitchenEntry state={kitchen} />
      {groups.map((group) => (
        <View key={group.title} style={styles.group}>
          <Heading>{group.title}</Heading>
          {group.items.map((item) => <Row key={item.title} icon={item.icon} title={item.title} lines={[item.body]} onPress={() => router.push(item.route as never)} />)}
        </View>
      ))}
      <LinkButton title="Switch to buying" onPress={() => { useAuthStore.getState().setLastDestination("buy"); router.replace("/(buyer)" as never); }} />
      <LinkButton title={leaving ? "Signing out..." : "Sign out"} onPress={() => { if (leaving) return; setLeaving(true); void logout().finally(() => { setLeaving(false); goToStart(router); }); }} />
    </SetupScreen>
  );
}

const styles = StyleSheet.create({ group: { gap: 10 } });
