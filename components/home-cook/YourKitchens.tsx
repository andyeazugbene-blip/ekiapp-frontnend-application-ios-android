import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { shortDay } from "../../services/kitchenService";
import { getYourKitchens, type YourKitchens as Kitchens } from "../../services/followService";
import { foodStatusText } from "../../services/escrowStatus";
import { orderService } from "../../services/orderService";
import { vendorService } from "../../services/vendorService";
import { useAuthStore } from "../../stores/authStore";
import type { Order } from "../../types/order";
import type { VendorSummary } from "../../types/vendor";
import { ekiPath, openEkiLink, openEkiPage } from "../../utils/webPages";
import { TAB_BAR_RESERVED_SPACE } from "../layout/tabBarConstants";
import { RemoteImage } from "../ui/RemoteImage";
import { GREEN, LINE, MINT, SheetHeader } from "../buyer/SheetHeader";
import { BackButton } from "../shared/BackButton";

const OVER = new Set(["pending", "completed", "cancelled", "refunded", "delivered"]);
const ICON = { COOKING_DAY: "restaurant-outline", STALL: "storefront-outline", EVENT: "wine-outline", TOGETHER: "people-outline" } as const;

/** What the signed-in buyer follows, what is on the way and what they can order again. */
function useKitchens() {
  const userId = useAuthStore((s) => (s.isAuthenticated ? s.user?.id : undefined));
  const [data, setData] = useState<Kitchens | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    if (!userId) { setData(null); setOrders([]); return; }
    const [kitchens, mine] = await Promise.allSettled([getYourKitchens(), orderService.getBuyerOrders()]);
    setFailed(kitchens.status === "rejected");
    if (kitchens.status === "fulfilled") setData(kitchens.value);
    if (mine.status === "fulfilled") setOrders((mine.value ?? []).filter((order) => (order.side ?? "FOODSTUFF") !== "FOODSTUFF" && !OVER.has(order.status)).slice(0, 3));
  }, [userId]);
  useFocusEffect(useCallback(() => void load(), [load]));
  return { userId, data, orders, failed, retry: () => { setFailed(false); void load(); } };
}

/** Handbook 6a and Figma G01: a buyer's own kitchens, what they do next, orders on the way, and a way in by name or link. */
function YourKitchens() {
  const router = useRouter();
  const { userId, data, orders, failed, retry } = useKitchens();
  const [text, setText] = useState("");
  const [found, setFound] = useState<VendorSummary[] | null>(null);
  const [error, setError] = useState("");
  const asked = useRef("");

  const open = (path: string) => { setError(""); openEkiPage(path).catch(() => setError("We couldn't open this. Please try again.")); };
  const openLink = (path: string) => {
    setError("");
    openEkiLink(path, (slug) => router.push(`/store/${slug}` as never)).catch(() => setError("We couldn't open this. Please try again."));
  };

  useEffect(() => {
    const query = text.trim();
    asked.current = query;
    setError("");
    if (query.length < 2 || /[/:]/.test(query)) { setFound(null); return; }
    const timer = setTimeout(() => {
      vendorService.getAllVendors({ status: "active", search: query, limit: 8 }).then(
        (stores) => { if (asked.current === query) setFound(stores.filter((store) => store.storeName.toLowerCase().includes(query.toLowerCase()))); },
        () => { if (asked.current === query) { setFound(null); setError("We couldn't search. Check your connection and try again."); } },
      );
    }, 300);
    return () => clearTimeout(timer);
  }, [text]);

  const go = () => {
    const query = text.trim();
    const path = ekiPath(query);
    if (path) { setText(""); openLink(path); }
    else if (/[/:]/.test(query)) setError("This isn't an Eki store link. Check it and try again.");
    else if (found?.length === 1) router.push({ pathname: "/(buyer)/vendor-detail", params: { id: found[0].id } } as never);
  };

  return (
    <View>
      <SheetHeader title="Your kitchens" left={<BackButton fallback="/(buyer)" />} />
      <View style={styles.search}>
        <Ionicons name="search-outline" size={20} color="#5F6B66" />
        <TextInput value={text} onChangeText={setText} onSubmitEditing={go} placeholder="Enter a store name or paste a link" placeholderTextColor="#6F7C76" accessibilityLabel="Enter a store name or paste a link" autoCapitalize="none" autoCorrect={false} returnKeyType="go" style={styles.input} />
        {text ? <TouchableOpacity accessibilityRole="button" accessibilityLabel="Clear" hitSlop={10} onPress={() => setText("")}><Ionicons name="close-circle" size={18} color="#5F6B66" /></TouchableOpacity> : null}
      </View>

      <View style={styles.body}>
        {error ? <Text style={styles.error} accessibilityLiveRegion="polite">{error}</Text> : null}
        {ekiPath(text) ? <Pill text="Open this link" onPress={go} /> : null}
        {found ? (
          <View style={styles.rows}>
            {found.length === 0 ? <Text style={styles.plain}>{`No store called "${text.trim()}". Check the name, or paste the seller's link.`}</Text> : found.map((store) => (
              <Line key={store.id} image={store.avatar ?? store.coverImage ?? null} icon="storefront-outline" title={store.storeName} body={[store.city, store.country].filter(Boolean).join(", ")} onPress={() => router.push({ pathname: "/(buyer)/vendor-detail", params: { id: store.id } } as never)} />
            ))}
          </View>
        ) : null}
        <ScanCode />

        {!userId ? (
          <View style={styles.mint}>
            <Text style={styles.title}>See when your kitchens cook</Text>
            <Text style={styles.plain}>Sign in to follow kitchens, see your orders and order again.</Text>
            <Pill text="Sign in" onPress={() => router.push({ pathname: "/(auth)/login", params: { redirect: "/(kitchens)/your-kitchens" } } as never)} />
          </View>
        ) : null}
        {userId && !data && !failed ? <ActivityIndicator color="#076B51" style={styles.wait} /> : null}
        {failed && !data ? (
          <View style={styles.mint}>
            <Text style={styles.title}>We couldn't load your kitchens</Text>
            <Pill text="Try again" onPress={retry} />
          </View>
        ) : null}

        <Sections data={data} orders={orders} open={open} />
      </View>
    </View>
  );
}

/** Figma G01: how to open a store from the seller's printed code. */
function ScanCode() {
  const [help, setHelp] = useState(false);
  return (
    <>
      <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: help }} activeOpacity={0.8} onPress={() => setHelp(!help)} style={styles.scan}>
        <Ionicons name="qr-code-outline" size={18} color={GREEN} />
        <Text style={styles.scanText}>Scan a QR code</Text>
      </TouchableOpacity>
      {help ? <Text style={styles.plain}>Open your phone's camera and point it at the seller's code. Tap the link that appears and their store opens.</Text> : null}
    </>
  );
}

/** Upcoming from kitchens the buyer follows, orders on the way, and meals to order again. */
function Sections({ data, orders, open }: { data: Kitchens | null; orders: Order[]; open: (path: string) => void }) {
  const router = useRouter();
  const showUpcoming = data !== null && data.following > 0;
  return (
    <>
      {data?.kitchens?.length ? (
        <View style={styles.rows}>
          <View style={styles.head}>
            <Text style={styles.section} accessibilityRole="header">Kitchens you follow</Text>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="See every kitchen you follow" hitSlop={12} activeOpacity={0.8} onPress={() => router.push("/(kitchens)/kitchens-following" as never)}>
              <Text style={styles.scanText}>See all</Text>
            </TouchableOpacity>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.faces}>
            {data.kitchens.map((kitchen) => (
              <TouchableOpacity key={kitchen.vendorId} accessibilityRole="button" accessibilityLabel={kitchen.storeName} activeOpacity={0.8} onPress={() => router.push({ pathname: "/(buyer)/vendor-detail", params: { id: kitchen.vendorId } } as never)} style={styles.face}>
                {kitchen.image ? <RemoteImage uri={kitchen.image} style={styles.photo} borderRadius={36} fallbackIcon="restaurant-outline" fallbackBg={MINT} /> : <View style={[styles.photo, styles.icon]}><Ionicons name="restaurant-outline" size={26} color={GREEN} /></View>}
                <Text style={styles.faceName} numberOfLines={2}>{kitchen.storeName}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      ) : null}

      {showUpcoming ? (
        <View style={styles.rows}>
          <Text style={styles.section} accessibilityRole="header">Upcoming from kitchens you follow</Text>
          {data.upcoming.length === 0 ? <Text style={styles.plain}>Nothing planned yet. New cooking days show here.</Text> : data.upcoming.map((item) => (
            <Line key={item.key} image={item.image} icon={ICON[item.kind]} title={item.storeName} body={[item.title, shortDay(item.date)].join(" · ")} note={item.note} onPress={() => open(item.path)} />
          ))}
        </View>
      ) : null}

      {orders.length > 0 ? (
        <View style={styles.rows}>
          <Text style={styles.section} accessibilityRole="header">Your active orders</Text>
          {orders.map((order) => {
            const state = foodStatusText(order, true) ?? order.status.replace(/_/g, " ").replace(/^./, (first) => first.toUpperCase());
            return (
              <TouchableOpacity key={order.id} accessibilityRole="button" accessibilityLabel={[`Order ${order.orderNumber}`, state, order.vendorName].filter(Boolean).join(". ")} activeOpacity={0.8} onPress={() => router.push({ pathname: "/(buyer)/track-order", params: { orderId: order.id } } as never)} style={styles.card}>
                <Text style={styles.title} numberOfLines={1}>{`Order ${order.orderNumber}`}</Text>
                <Text style={styles.state}>{state}</Text>
                {order.vendorName ? <Text style={styles.plain} numberOfLines={1}>{order.vendorName}</Text> : null}
              </TouchableOpacity>
            );
          })}
        </View>
      ) : null}

      {data && data.again.length > 0 ? (
        <View style={styles.rows}>
          <Text style={styles.section} accessibilityRole="header">Order again</Text>
          {data.again.map((meal) => <Line key={meal.mealId} image={meal.image} icon="restaurant-outline" title={meal.title} body={meal.storeName} onPress={() => open(meal.path)} />)}
        </View>
      ) : null}

      {data?.following === 0 ? (
        <View style={styles.mint}>
          <Text style={styles.title}>No kitchens followed yet</Text>
          <Text style={styles.plain}>Follow a kitchen to see when they cook. Open a seller's link or scan their QR code to start.</Text>
        </View>
      ) : null}
    </>
  );
}

/** The home of "Your kitchens". Eki suggests no kitchens here: only what belongs to this buyer. */
export function YourKitchensHome() {
  const [turn, setTurn] = useState(0);
  return (
    <SafeAreaView style={styles.screen} edges={["top"]}>
      <ScrollView style={styles.page} contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} refreshControl={<RefreshControl refreshing={false} onRefresh={() => setTurn(turn + 1)} tintColor="#076B51" />}>
        <YourKitchens key={turn} />
      </ScrollView>
    </SafeAreaView>
  );
}

function Pill({ text, onPress }: { text: string; onPress: () => void }) {
  return <TouchableOpacity accessibilityRole="button" activeOpacity={0.85} onPress={onPress} style={styles.pill}><Text style={styles.pillText}>{text}</Text></TouchableOpacity>;
}

function Line({ image, icon, title, body, note, onPress }: { image: string | null; icon: React.ComponentProps<typeof Ionicons>["name"]; title: string; body: string; note?: string | null; onPress: () => void }) {
  return (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={[title, body, note].filter(Boolean).join(". ")} activeOpacity={0.8} onPress={onPress} style={styles.line}>
      {image ? <RemoteImage uri={image} style={styles.image} borderRadius={14} fallbackIcon={icon} fallbackBg={MINT} /> : <View style={[styles.image, styles.icon]}><Ionicons name={icon} size={28} color={GREEN} /></View>}
      <View style={styles.about}>
        <Text style={styles.title} numberOfLines={1}>{title}</Text>
        <Text style={styles.plain} numberOfLines={2}>{body}</Text>
        {note ? <Text style={styles.note} numberOfLines={1}>{note}</Text> : null}
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: GREEN },
  page: { flex: 1, backgroundColor: "#FFFFFF" },
  scroll: { paddingBottom: TAB_BAR_RESERVED_SPACE + 40 },
  search: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 52, marginHorizontal: 20, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, borderColor: LINE, backgroundColor: "#FFFFFF" },
  input: { flex: 1, minHeight: 50, color: "#1F2A26", fontFamily: "Outfit-Regular", fontSize: 15 },
  body: { paddingHorizontal: 20, paddingTop: 8, gap: 20 },
  error: { color: "#B42318", fontFamily: "Outfit-Regular", fontSize: 14 },
  scan: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 8, minHeight: 44 },
  scanText: { color: GREEN, fontFamily: "Manrope-Bold", fontSize: 15 },
  section: { color: "#1F2A26", fontFamily: "Manrope-Bold", fontSize: 18, lineHeight: 24 },
  rows: { gap: 12 },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  faces: { gap: 14, paddingRight: 20 },
  face: { width: 80, alignItems: "center", gap: 6 },
  photo: { width: 72, height: 72, borderRadius: 36 },
  faceName: { color: "#1F2A26", fontFamily: "Outfit-Medium", fontSize: 13, lineHeight: 17, textAlign: "center" },
  card: { paddingHorizontal: 16, paddingVertical: 14, gap: 2, borderRadius: 14, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: LINE },
  mint: { padding: 16, gap: 8, borderRadius: 14, backgroundColor: MINT },
  wait: { marginVertical: 24 },
  line: { flexDirection: "row", alignItems: "center", gap: 14 },
  image: { width: 84, height: 84, borderRadius: 14 },
  icon: { backgroundColor: MINT, alignItems: "center", justifyContent: "center" },
  about: { flex: 1, gap: 2 },
  title: { color: "#1F2A26", fontFamily: "Manrope-Bold", fontSize: 16, lineHeight: 22 },
  state: { color: GREEN, fontFamily: "Manrope-SemiBold", fontSize: 14, lineHeight: 20 },
  plain: { color: "#5F6B66", fontFamily: "Outfit-Regular", fontSize: 14, lineHeight: 20 },
  note: { color: "#5F6B66", fontFamily: "Outfit-Regular", fontSize: 13 },
  pill: { alignSelf: "flex-start", minHeight: 44, justifyContent: "center", paddingHorizontal: 20, borderRadius: 22, backgroundColor: GREEN },
  pillText: { color: "#FFFFFF", fontFamily: "Manrope-Bold", fontSize: 14 },
});
