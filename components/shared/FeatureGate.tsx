import React from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";

import { useFeatureStore, type AppSwitch } from "../../stores/featureStore";
import { PageHeader } from "./PageHeader";

interface Closed {
  title: string;
  icon: React.ComponentProps<typeof Ionicons>["name"];
  text: string;
  /** Where people find what they already have. */
  own?: { label: string; to: string }[];
}

const CLOSED: Record<AppSwitch, Closed> = {
  giftCards: { title: "Gift cards", icon: "gift-outline", text: "We aren't selling gift cards right now. Cards you already have still work.", own: [{ label: "Your gift cards", to: "/(buyer)/gift-cards" }] },
  communityBuy: {
    title: "Community Buy", icon: "people-outline", text: "Nobody can start or join a group order right now. Groups already running carry on.",
    own: [{ label: "Groups you joined", to: "/(buyer)/my-community-buys" }, { label: "Groups you organise", to: "/(buyer)/community-buy-organiser" }],
  },
  subscriptions: { title: "Foodstuff Subscription", icon: "repeat-outline", text: "We aren't taking new subscriptions right now. The ones you have carry on.", own: [{ label: "Your subscriptions", to: "/(buyer)/regular-deliveries" }] },
  deals: { title: "Deals and bundles", icon: "pricetags-outline", text: "There are no deals to show right now." },
  referFriend: { title: "Refer a friend", icon: "person-add-outline", text: "Inviting friends is paused right now. Credit you earned stays in your wallet." },
};

/** Screens that start something new. Screens for what people already have are never listed. */
const SCREENS: Record<string, AppSwitch> = {
  "gift-card-detail": "giftCards",
  "community-buy": "communityBuy",
  "community-buy-quantity": "communityBuy",
  "community-buy-review": "communityBuy",
  "community-buy-payment": "communityBuy",
  "community-buy-organiser-campaign": "communityBuy",
  "community-buy-offer-campaign": "communityBuy",
  "regular-deliveries-browse": "subscriptions",
  "regular-delivery-offer": "subscriptions",
  deals: "deals",
  "referral-program": "referFriend",
  "invite-friend": "referFriend",
};
/** These two also open a campaign the organiser already has. */
const OPENS_OWN = ["community-buy-organiser-campaign", "community-buy-offer-campaign"];

/** Shows a short note instead of a screen Admin has switched off, however someone got there. */
export function FeatureGate({ route, children }: { route: { name: string; params?: object }; children: React.ReactNode }) {
  const router = useRouter();
  const feature = SCREENS[route.name] as AppSwitch | undefined;
  const on = useFeatureStore((s) => !feature || s[feature]);
  const own = OPENS_OWN.includes(route.name) && Boolean((route.params as { id?: string } | undefined)?.id);
  if (!feature || on || own) return <>{children}</>;

  const closed = CLOSED[feature];
  return (
    <View style={styles.page}>
      <PageHeader title={closed.title} back="/(buyer)" />
      <View style={styles.body}>
        <View style={styles.icon}><Ionicons name={closed.icon} size={30} color="#076B51" /></View>
        <Text style={styles.title}>Not available right now</Text>
        <Text style={styles.text}>{closed.text}</Text>
        {closed.own?.map((link) => (
          <TouchableOpacity key={link.to} accessibilityRole="button" activeOpacity={0.86} style={styles.link} onPress={() => router.push(link.to as never)}>
            <Text style={styles.linkText}>{link.label}</Text>
          </TouchableOpacity>
        ))}
        <TouchableOpacity accessibilityRole="button" activeOpacity={0.86} style={styles.button} onPress={() => router.replace("/(buyer)" as never)}>
          <Text style={styles.buttonText}>Back to the shop</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#F7F8F7" },
  body: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 32, paddingBottom: 80, gap: 10 },
  icon: { width: 64, height: 64, borderRadius: 20, backgroundColor: "#E7F4EE", alignItems: "center", justifyContent: "center", marginBottom: 6 },
  title: { fontSize: 20, fontFamily: "Manrope-Bold", color: "#1F2A26", textAlign: "center" },
  text: { fontSize: 15, lineHeight: 22, fontFamily: "Outfit-Regular", color: "#5F6B66", textAlign: "center", maxWidth: 330, marginBottom: 6 },
  button: { width: "100%", maxWidth: 330, height: 48, borderRadius: 14, backgroundColor: "#076B51", alignItems: "center", justifyContent: "center" },
  buttonText: { fontSize: 15, fontFamily: "Manrope-SemiBold", color: "#FFFFFF" },
  link: { width: "100%", maxWidth: 330, height: 48, borderRadius: 14, borderWidth: 1, borderColor: "#D5E3DB", backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center" },
  linkText: { fontSize: 15, fontFamily: "Manrope-SemiBold", color: "#076B51" },
});
