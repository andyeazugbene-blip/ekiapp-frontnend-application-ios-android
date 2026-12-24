import React, { useCallback, useState, useEffect } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useRouter, useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { TAB_BAR_RESERVED_SPACE } from "../../components/layout/tabBarConstants";
import { useBusinessSide } from "../../hooks/useBusinessSide";
import { goBackOrReplace } from "../../utils/navigation";
import { FloatingCard, IconAvatar, PremiumHeader, premiumStyles } from "../../components/shared/PremiumBlocks";
import { homeCookService } from "../../services/homeCookService";
import { marketingService } from "../../services/marketingService";
import { usePlanLimits } from "../../hooks/usePlanLimits";

const GRID_TOOLS = [
  {
    icon: "pricetag-outline",
    title: "Create coupon",
    subtitle: "Share a real promo code",
    route: "/(vendor)/create-discount",
    tone: "success",
    planFeature: "discounts",
  },
  {
    icon: "cube-outline",
    title: "Create bundle",
    subtitle: "Sell foodstuff together",
    route: "/(vendor)/create-bundle",
    tone: "success",
    planFeature: "bundles",
  },
  {
    icon: "flash-outline",
    title: "Flash sale",
    subtitle: "Time-limited price drop",
    route: "/(vendor)/create-flash-sale",
    tone: "warning",
    planFeature: "flashSales",
  },
  {
    icon: "megaphone-outline",
    title: "Bring back your buyers",
    subtitle: "Buyers, followers, quiet buyers",
    route: "/(vendor)/campaigns",
    tone: "success",
  },
  {
    icon: "notifications-outline",
    title: "Bring buyers back automatically",
    subtitle: "Win-back, reorder, unfinished baskets",
    route: "/(vendor)/automation-center",
    tone: "info",
  },
  {
    icon: "chatbubble-ellipses-outline",
    title: "Private offer",
    subtitle: "Send one deal in chat",
    route: "/(vendor)/send-offer",
    tone: "success",
  },
  {
    icon: "bar-chart-outline",
    title: "View analytics",
    subtitle: "Public store activity",
    route: "/(vendor)/analytics",
    tone: "info",
  },
  {
    icon: "share-social-outline",
    title: "Share store link",
    subtitle: "Get direct sales",
    route: "/(vendor)/share-store-link",
    tone: "success",
  },
  {
    icon: "phone-portrait-outline",
    title: "App welcome offer",
    subtitle: "Bring web buyers to the app",
    route: "/(vendor)/app-welcome-offer",
    tone: "info",
  },
  {
    icon: "ribbon-outline",
    title: "Reward your regulars",
    subtitle: "A stamp card for repeat buyers",
    route: "/(vendor)/loyalty",
    tone: "success",
  },
  {
    icon: "flash-outline",
    title: "Early access",
    subtitle: "Followers order first",
    route: "/(vendor)/early-access",
    tone: "info",
  },
  {
    icon: "gift-outline",
    title: "First-order offer",
    subtitle: "Win new buyers, within a budget",
    route: "/(vendor)/first-order-offer",
    tone: "success",
  },
  {
    icon: "calendar-outline",
    title: "Plan a seasonal menu",
    subtitle: "Christmas, Eid, Easter pre-orders",
    route: "/(vendor)/seasons",
    tone: "info",
  },
  {
    icon: "chatbubble-ellipses-outline",
    title: "Share a review",
    subtitle: "Share what buyers said",
    route: "/(vendor)/review-cards",
    tone: "success",
  },
] as const;
/** M01: what a cook does first, in the handbook's order. The other tools follow. */
const COOK_TOOLS = [
  { icon: "megaphone-outline", title: "Tell buyers you're cooking", subtitle: "One message to your buyers", route: "/(vendor)/campaign", tone: "success" },
  { icon: "share-social-outline", title: "Share your cooking day", subtitle: "Pick a day, get a card and link", route: "/(kitchen)/kitchen-calendar", tone: "success" },
  { icon: "help-circle-outline", title: "Ask buyers what to cook", subtitle: "A quick vote on your dishes", route: "/(kitchen)/kitchen-demand", tone: "info" },
  { icon: "people-outline", title: "Bring back your buyers", subtitle: "Buyers, followers, quiet buyers", route: "/(vendor)/campaigns", tone: "success" },
  { icon: "pricetag-outline", title: "Create an offer", subtitle: "Give buyers a reason to order", route: "/(vendor)/create-discount", tone: "success", planFeature: "discounts" },
  { icon: "time-outline", title: "Buyers waiting", subtitle: "Who wants a sold-out meal", route: "/(kitchen)/kitchen-demand", tone: "info" },
  { icon: "bar-chart-outline", title: "Your results", subtitle: "Views, orders and sales", route: "/(vendor)/analytics", tone: "info" },
] as const;
/** Meals and foodstuffs have their own offers, so with both sides on screen each one says which it is. */
const MEAL_OFFER = { icon: "pricetag-outline", title: "Create an offer", subtitle: "Give buyers a reason to order", route: "/(kitchen)/kitchen-offers", tone: "success" } as const;
const MEAL_OFFER_OF_TWO = { ...MEAL_OFFER, title: "Offer on meals" } as const;
const FOODSTUFF_OFFER = { icon: "pricetags-outline", title: "Offer on foodstuffs", subtitle: "A code for your listings", route: "/(vendor)/create-discount", tone: "success", planFeature: "discounts" } as const;
/** These work on foodstuffs only, or on cooking days only. */
const FOODSTUFF_ROUTES: readonly string[] = ["/(vendor)/create-discount", "/(vendor)/create-bundle", "/(vendor)/create-flash-sale", "/(vendor)/send-offer", "/(vendor)/first-order-offer"];
const COOKING_ROUTES: readonly string[] = ["/(vendor)/early-access"];
const COOK_ROUTES: readonly string[] = [...COOK_TOOLS.map((tool) => tool.route), "/(vendor)/share-store-link"];
/** Shown only to sellers of foodstuffs, once Home Cook is open. */
const COOKS_TOOL = { icon: "restaurant-outline", title: "Cooks who buy from you", subtitle: "Trade prices and your link", route: "/(vendor)/cook-customers", tone: "info" } as const;

type Tool = (typeof GRID_TOOLS)[number] | (typeof COOK_TOOLS)[number] | typeof COOKS_TOOL | typeof MEAL_OFFER | typeof MEAL_OFFER_OF_TWO | typeof FOODSTUFF_OFFER;

const MANAGE_LINKS = [
  { icon: "pricetag-outline", title: "Coupons", route: "/(vendor)/coupon-history" },
  { icon: "cube-outline", title: "Bundles", route: "/(vendor)/bundle-history" },
  { icon: "flash-outline", title: "Flash Sales", route: "/(vendor)/flash-sale-history" },
] as const;

type ActivityKind = "Discount" | "Bundle" | "Flash Sale";

interface ActivityItem {
  id: string;
  kind: ActivityKind;
  name: string;
  usedCount: number;
  createdAt: string;
  route: string;
}

export default function GrowSalesScreen() {
  const router = useRouter();
  const [activity, setActivity] = useState<ActivityItem[]>([]);
  const [loadingActivity, setLoadingActivity] = useState(true);
  const { limits } = usePlanLimits({ refreshOnFocus: true });

  const loadActivity = useCallback(() => {
    setLoadingActivity(true);
    Promise.all([
      marketingService.listDiscounts().catch(() => []),
      marketingService.listBundles().catch(() => []),
      marketingService.listFlashSales().catch(() => []),
    ])
      .then(([discounts, bundles, flashSales]) => {
        const merged: ActivityItem[] = [
          ...discounts.map((d) => ({ id: d.id, kind: "Discount" as const, name: d.code ?? "Discount", usedCount: 0, createdAt: d.createdAt, route: "/(vendor)/coupon-history" })),
          ...bundles.map((b) => ({ id: b.id, kind: "Bundle" as const, name: b.name || "Bundle", usedCount: b.quantitySold, createdAt: b.createdAt, route: "/(vendor)/bundle-history" })),
          ...flashSales.map((f) => ({ id: f.id, kind: "Flash Sale" as const, name: f.currency ? `Flash sale (${f.currency})` : "Flash sale", usedCount: 0, createdAt: f.createdAt, route: "/(vendor)/flash-sale-history" })),
        ].sort((a, b) => Date.parse(b.createdAt || "") - Date.parse(a.createdAt || ""));
        setActivity(merged.slice(0, 6));
      })
      .finally(() => setLoadingActivity(false));
  }, []);

  useFocusEffect(loadActivity);
  const side = useBusinessSide();
  const tab = side !== "FOODSTUFFS";
  const kitchenOnly = side === "HOME_COOK";
  const [sellsToCooks, setSellsToCooks] = useState(false);
  useEffect(() => {
    homeCookService.state().then((state) => setSellsToCooks(state.enabled && Boolean(state.categories?.foodstuffs))).catch(() => undefined);
  }, []);

  const card = (tool: Tool) => {
    // Only lock on a real answer: while limits load the server still decides.
    const locked = "planFeature" in tool && limits != null && !limits[tool.planFeature];
    return (
      <TouchableOpacity
        key={tool.title}
        onPress={() => router.push((locked ? "/(vendor)/upgrade-prompt" : tool.route === "/(vendor)/campaign" ? `${tool.route}?fresh=${Date.now()}` : tool.route) as any)}
        activeOpacity={0.85}
        style={styles.gridItem}
        accessibilityRole="button"
        accessibilityLabel={locked ? `${tool.title}. Upgrade to unlock` : tool.title}
      >
        <FloatingCard style={styles.gridCard}>
          {locked ? (
            <View style={styles.lockBadge}>
              <Ionicons name="lock-closed" size={12} color="#FFFFFF" />
            </View>
          ) : null}
          <IconAvatar icon={tool.icon as any} tone={tool.tone} size={48} />
          <Text style={styles.gridLabel}>{tool.title}</Text>
          <Text style={styles.gridSubtitle}>{locked ? "Upgrade to unlock" : tool.subtitle}</Text>
        </FloatingCard>
      </TouchableOpacity>
    );
  };

  return (
    <View style={premiumStyles.page}>
      <PremiumHeader
        title="Grow your sales"
        subtitle="Bring back past buyers and get more orders"
        onBack={tab ? undefined : () => goBackOrReplace(router, "/(vendor)" as any)}
      />

      <ScrollView style={{ flex: 1 }} contentContainerStyle={[premiumStyles.scrollContent, tab && { paddingBottom: TAB_BAR_RESERVED_SPACE + 48 }]} showsVerticalScrollIndicator={false}>
        <View style={[premiumStyles.block, { gap: 14 }]}>
          {tab ? (
            <>
              <View style={styles.grid}>{COOK_TOOLS.flatMap((tool): Tool[] => (tool.route !== "/(vendor)/create-discount" ? [tool] : kitchenOnly ? [MEAL_OFFER] : [MEAL_OFFER_OF_TWO, FOODSTUFF_OFFER])).map(card)}</View>
              <FloatingCard style={styles.linkCard}>
                <Text style={styles.linkText}>Share your store link to start building your buyer list.</Text>
                <TouchableOpacity onPress={() => router.push("/(vendor)/share-store-link" as any)} activeOpacity={0.88} style={styles.sendOfferButton} accessibilityRole="button">
                  <Text style={styles.sendOfferText}>Share my store</Text>
                </TouchableOpacity>
              </FloatingCard>
            </>
          ) : null}

          <Text style={styles.sectionTitle}>Marketing campaigns</Text>

          <View style={styles.grid}>
            {[...GRID_TOOLS, ...(sellsToCooks && !kitchenOnly ? [COOKS_TOOL] : [])].filter((tool) => (!tab || !COOK_ROUTES.includes(tool.route)) && !(kitchenOnly ? FOODSTUFF_ROUTES : side === "FOODSTUFFS" ? COOKING_ROUTES : []).includes(tool.route)).map(card)}
          </View>

          {kitchenOnly ? null : (
          <>
          <TouchableOpacity onPress={() => router.push("/(vendor)/send-offer" as any)} activeOpacity={0.88} style={styles.sendOfferButton}>
            <Text style={styles.sendOfferText}>Send offer to buyers</Text>
            <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
          </TouchableOpacity>

          <Text style={styles.sectionTitle}>Manage existing</Text>
          <FloatingCard style={{ padding: 4 }}>
            {MANAGE_LINKS.map((link, index) => (
              <TouchableOpacity
                key={link.title}
                onPress={() => router.push(link.route as any)}
                activeOpacity={0.85}
                style={[styles.manageRow, index < MANAGE_LINKS.length - 1 && styles.manageRowDivider]}
              >
                <IconAvatar icon={link.icon as any} tone="success" size={36} />
                <Text style={styles.manageLabel}>{link.title}</Text>
                <Ionicons name="chevron-forward" size={16} color="#5F6B66" />
              </TouchableOpacity>
            ))}
          </FloatingCard>

          <Text style={styles.sectionTitle}>Recent marketing activity</Text>
          {loadingActivity ? (
            <ActivityIndicator color="#076B51" style={{ marginVertical: 12 }} />
          ) : activity.length === 0 ? (
            <FloatingCard style={styles.emptyActivityCard}>
              <Text style={styles.emptyActivityText}>You have not created a marketing campaign yet.</Text>
            </FloatingCard>
          ) : (
            <View style={{ gap: 8 }}>
              {activity.map((item) => (
                <TouchableOpacity key={`${item.kind}-${item.id}`} onPress={() => router.push(item.route as any)} activeOpacity={0.85}>
                  <FloatingCard style={styles.activityRow}>
                    <IconAvatar
                      icon={item.kind === "Bundle" ? "cube-outline" : item.kind === "Flash Sale" ? "flash-outline" : "pricetag-outline"}
                      tone="success"
                      size={36}
                    />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.activityTitle}>{item.name}</Text>
                      <Text style={styles.activitySubtitle}>
                        {item.kind} · {item.usedCount} used · {new Date(item.createdAt).toLocaleDateString()}
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color="#5F6B66" />
                  </FloatingCard>
                </TouchableOpacity>
              ))}
            </View>
          )}

          </>
          )}

          <LinearGradient colors={["#2C2C2C", "#000000"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.tipCard}>
            <Text style={styles.tipTitle}>Marketing tip</Text>
            <Text style={styles.tipBody}>
              {kitchenOnly ? "Tell buyers about your next cooking day a few days before, while there is still time to order." : "Coupon codes and direct buyer messages work best when the offer is short and the expiry is clear."}
            </Text>
          </LinearGradient>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  sectionTitle: { fontSize: 18, fontFamily: "Manrope-Bold", color: "#1F2A26" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 12, justifyContent: "space-between" },
  gridItem: { width: "48%" },
  lockBadge: { position: "absolute", top: 10, right: 10, width: 24, height: 24, borderRadius: 12, backgroundColor: "#12221A", alignItems: "center", justifyContent: "center" },
  gridCard: { alignItems: "center", justifyContent: "center", minHeight: 150, gap: 4 },
  gridLabel: { fontSize: 13, fontFamily: "Manrope-Bold", color: "#1F2A26", textAlign: "center", marginTop: 6 },
  gridSubtitle: { fontSize: 11, fontFamily: "Outfit-Regular", color: "#5F6B66", textAlign: "center" },
  sendOfferButton: { minHeight: 52, borderRadius: 14, backgroundColor: "#076B51", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  sendOfferText: { fontSize: 16, fontFamily: "Manrope-Bold", color: "#FFFFFF" },
  linkCard: { gap: 12 },
  linkText: { fontSize: 14, fontFamily: "Outfit-Regular", color: "#5F6B66", lineHeight: 20 },
  tipCard: { borderRadius: 24, padding: 20 },
  tipTitle: { fontSize: 16, fontFamily: "Manrope-Bold", color: "#FFFFFF", marginBottom: 6 },
  tipBody: { fontSize: 13, fontFamily: "Outfit-Regular", color: "rgba(255,255,255,0.75)", lineHeight: 19 },
  emptyActivityCard: { alignItems: "center", paddingVertical: 20 },
  emptyActivityText: { fontSize: 13, fontFamily: "Outfit-Regular", color: "#5F6B66", textAlign: "center" },
  manageRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 10 },
  manageRowDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "#E2E9E5" },
  manageLabel: { flex: 1, fontSize: 14, fontFamily: "Manrope-SemiBold", color: "#1F2A26" },
  activityRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 },
  activityTitle: { fontSize: 13.5, fontFamily: "Manrope-SemiBold", color: "#1F2A26" },
  activitySubtitle: { fontSize: 11.5, fontFamily: "Outfit-Regular", color: "#5F6B66", marginTop: 2 },
});
