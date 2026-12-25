import React, { useCallback, useState } from "react";
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import * as ImagePicker from "expo-image-picker";
import Constants from "expo-constants";
import * as Updates from "expo-updates";
import { useAuthStore } from "../../stores/authStore";
import { goToStart } from "../../utils/startScreen";
import { uploadService } from "../../services/uploadService";
import { TAB_BAR_RESERVED_SPACE } from "../../components/layout/tabBarConstants";
import { useFeatureStore } from "../../stores/featureStore";
import { mealBoxService } from "../../services/mealBoxService";
import { communityBuyService } from "../../services/communityBuyService";
import { regularDeliveriesService } from "../../services/regularDeliveriesService";
import { myBookingsService } from "../../services/bookingsService";
import { BackButton } from "../../components/shared/BackButton";
import { GREEN, LINE, SheetHeader } from "../../components/buyer/SheetHeader";
import { SmallImage } from "../../components/ui/SmallImage";

interface MenuItem {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  action: "navigate" | "alert";
  target?: string;
}

const SELLING = "My business";
const SHOP = "Shop on Eki";

// Same helper as (vendor)/settings.tsx — lets anyone confirm on-device
// whether a given OTA update actually landed, instead of inferring it
// from whether a specific feature appears to work. This was previously
// only on the vendor Settings screen, so a buyer account checking here
// never had any way to see it.
function showAppVersionDetails() {
  const lines = [
    `App version: ${Constants.expoConfig?.version ?? "dev"}`,
    `Runtime version: ${Updates.runtimeVersion ?? "-"}`,
    `Channel: ${Updates.channel ?? "(none — dev/local build)"}`,
    Updates.isEmbeddedLaunch
      ? "Running the version built into the app (no OTA update applied)."
      : `OTA update ID: ${Updates.updateId ?? "-"}`,
    Updates.createdAt ? `Update published: ${Updates.createdAt.toLocaleString()}` : null,
  ].filter(Boolean);
  Alert.alert("App version", lines.join("\n"));
}

/** `kitchens`: the same screen on the bottom bar of "Your kitchens", so without a back button. */
export default function ProfileScreen({ kitchens = false }: { kitchens?: boolean }) {
  const router = useRouter();
  const { homeCook, giftCards, communityBuy, subscriptions, deals, referFriend } = useFeatureStore();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const updateProfile = useAuthStore((s) => s.updateProfile);
  const [copied, setCopied] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [nameValue, setNameValue] = useState(user?.name ?? "");
  const [savingName, setSavingName] = useState(false);
  // Shown only to buyers who have asked a cook for a party or a private chef.
  const [hasBookings, setHasBookings] = useState(false);
  const [hasMealBoxes, setHasMealBoxes] = useState(false);
  // Switched off in Admin: only people who already have one still see the way in.
  const [hasSubscriptions, setHasSubscriptions] = useState(false);
  const [hasGroups, setHasGroups] = useState(false);
  useFocusEffect(useCallback(() => {
    myBookingsService.list().then((result) => setHasBookings(result.items.length > 0)).catch(() => setHasBookings(false));
    mealBoxService.mine().then((result) => setHasMealBoxes(result.items.length > 0)).catch(() => setHasMealBoxes(false));
    if (!subscriptions) regularDeliveriesService.listMySubscriptions().then((items) => setHasSubscriptions(items.length > 0)).catch(() => setHasSubscriptions(false));
    if (!communityBuy) communityBuyService.listMyContributions().then((items) => setHasGroups(items.length > 0)).catch(() => setHasGroups(false));
  }, [subscriptions, communityBuy]));

  const handleLogout = async () => {
    await logout();
    goToStart(router);
  };

  const handleCopyEmail = async () => {
    if (!user?.email) return;
    try {
      await Clipboard.setStringAsync(user.email);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {}
  };

  const handlePickAvatar = async () => {
    if (uploadingAvatar) return;
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert("Permission needed", "Allow photo access to update your avatar.");
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.85,
    });
    if (result.canceled || !result.assets?.[0]?.uri) return;

    setUploadingAvatar(true);
    try {
      const asset = result.assets[0];
      const contentType = asset.mimeType ?? "image/jpeg";
      const fileName = `buyer-avatar-${Date.now()}.${contentType.includes("png") ? "png" : "jpg"}`;
      const avatar = await uploadService.uploadImage(asset.uri, fileName, contentType, "avatar");
      await updateProfile({ avatar });
    } catch (err) {
      Alert.alert("Avatar not updated", err instanceof Error ? err.message : "Please try again.");
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSaveName = async () => {
    const trimmed = nameValue.trim();
    if (!trimmed) { Alert.alert("Name required", "Please enter your name."); return; }
    setSavingName(true);
    try {
      await updateProfile({ name: trimmed });
      setEditingName(false);
    } catch (err) {
      Alert.alert("Update failed", err instanceof Error ? err.message : "Please try again.");
    } finally {
      setSavingName(false);
    }
  };

  const go = (icon: MenuItem["icon"], label: string, target: string): MenuItem => ({ icon, label, action: "navigate", target });
  // Figma G02: these seven, in this order. Everything else a buyer can do follows in its own group.
  const groups: { title: string; items: MenuItem[] }[] = [
    {
      title: "Your account",
      items: [
        go("receipt-outline", "My orders", kitchens ? "/(kitchens)/kitchens-orders" : "/(buyer)/orders"),
        go("storefront-outline", "Following", kitchens ? "/(kitchens)/kitchens-following" : "/(buyer)/following"),
        go("location-outline", "Saved addresses", "/(buyer)/saved-addresses"),
        go("card-outline", "Payment methods", "/(buyer)/payment-methods"),
        go("notifications-outline", "Notifications and contact", "/(buyer)/notifications"),
        go("chatbox-ellipses-outline", "Help", "/support"),
        user?.hasVendor ? go("storefront-outline", SELLING, "/(vendor)") : go("apps-outline", "My business · Start selling", "/launcher"),
      ],
    },
    kitchens ? {
      title: "Meals and events",
      items: [
        go("calendar-outline", "My bookings", "/(buyer)/my-bookings"),
        go("cube-outline", "Your regular meals", "/(buyer)/my-meal-boxes"),
        go("gift-outline", giftCards ? "Gift cards" : "Use a gift card", "/(buyer)/gift-cards"),
        go("ribbon-outline", "Stamp cards", "/(buyer)/rewards"),
        ...(referFriend ? [go("people-outline", "Refer a friend", "/(buyer)/referral-program")] : []),
        go("basket-outline", SHOP, "/(buyer)"),
      ],
    } : {
      title: "Shopping and rewards",
      items: [
        ...(homeCook ? [go("restaurant-outline", "Your kitchens", "/(kitchens)/your-kitchens")] : []),
        go("basket-outline", "Shop foodstuffs", "/(buyer)/explore"),
        ...(deals ? [go("pricetags-outline", "Deals and bundles", "/(buyer)/deals")] : []),
        ...(hasBookings ? [go("calendar-outline", "My bookings", "/(buyer)/my-bookings")] : []),
        ...(hasMealBoxes ? [go("cube-outline", "Your regular meals", "/(buyer)/my-meal-boxes")] : []),
        ...(subscriptions || hasSubscriptions ? [go("repeat-outline", "Foodstuff Subscription", "/(buyer)/regular-deliveries")] : []),
        ...(communityBuy ? [go("people-circle-outline", "Community Buy", "/(buyer)/community-buy")] : hasGroups ? [go("people-circle-outline", "My Community Buys", "/(buyer)/my-community-buys")] : []),
        go("heart-outline", "Favorites", "/(buyer)/favorites"),
        go("ribbon-outline", "Stamp cards", "/(buyer)/rewards"),
        ...(giftCards ? [] : [go("gift-outline", "Use a gift card", "/(buyer)/gift-cards")]),
        go("wallet-outline", "Wallet and rewards", "/(buyer)/wallet"),
        ...(referFriend ? [go("people-outline", "Refer a friend", "/(buyer)/referral-program")] : []),
      ],
    },
    {
      // Client decision (2026-09-22): in-app messaging replaces email as the primary way to reach support.
      title: "More",
      items: [
        ...(user?.hasVendor ? [go("apps-outline", "Supply or organise", "/launcher")] : []),
        go("chatbubble-ellipses-outline", "Messages", kitchens ? "/(kitchens)/kitchens-messages" : "/(buyer)/messages"),
        go("chatbubbles-outline", "Message support", "/(buyer)/contact-support"),
        go("warning-outline", "Report an issue", "/(buyer)/report-issue"),
        go("help-circle-outline", "How Eki works", "/how-eki-works"),
        { icon: "information-circle-outline", label: "App version", action: "alert" },
      ],
    },
    {
      title: "Terms and privacy",
      items: [
        go("shield-checkmark-outline", "Privacy Policy", "/privacy"),
        go("document-text-outline", "Terms & Conditions", "/terms"),
        go("card-outline", "Refund & Cancellation", "/refund-policy"),
        go("receipt-outline", "Billing & Services", "/subscription-policy"),
        go("finger-print-outline", "Cookie Policy", "/cookie-policy"),
        go("checkmark-circle-outline", "Acceptable Use", "/acceptable-use"),
        go("trash-outline", "Delete account", "/account-deletion"),
      ],
    },
  ];

  const handleItemPress = async (item: MenuItem) => {
    if (item.action === "alert") {
      if (item.label === "App version") showAppVersionDetails();
      return;
    }
    if (item.action === "navigate" && item.target) {
      if (item.label === SELLING) {
        // Community Buy Workstream 9 (universal account): Vendor access is
        // gated purely on hasVendor (see (vendor)/_layout.tsx) — this item
        // only shows when hasVendor is already true, so this is a pure
        // navigation + preference update now, no backend call.
        useAuthStore.getState().setLastDestination("sell");
        router.replace("/(vendor)" as any);
        return;
      }
      if (item.label === SHOP) { router.dismissTo(item.target as any); return; }
      // Another screen on the same bar is a move, not a new page to come back from.
      if (item.target.startsWith("/(kitchens)") && kitchens) { router.navigate(item.target as any); return; }
      router.push(item.target as any);
      return;
    }
  };

  const initials = user?.name
    ? user.name.split(" ").map((n) => n[0]).join("").toUpperCase().slice(0, 2)
    : "?";

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <ScrollView style={styles.page} contentContainerStyle={{ paddingBottom: kitchens ? TAB_BAR_RESERVED_SPACE + 40 : 40 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
      <SheetHeader title="Your account" left={kitchens ? null : <BackButton fallback="/(buyer)" />}>
        <View style={styles.profileRow}>
          <TouchableOpacity onPress={handlePickAvatar} activeOpacity={0.85} style={styles.avatar}>
            {user?.avatar ? (
              <SmallImage uri={user.avatar} style={styles.avatarImage} />
            ) : (
              <Text style={styles.avatarText}>{initials}</Text>
            )}
            <View style={styles.avatarEdit}>
              {uploadingAvatar ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Ionicons name="camera-outline" size={13} color="#FFFFFF" />
              )}
            </View>
          </TouchableOpacity>
          <View style={styles.profileInfo}>
            {editingName ? (
              <View style={styles.nameEditRow}>
                <TextInput
                  value={nameValue}
                  onChangeText={setNameValue}
                  style={styles.nameInput}
                  placeholder="Your name"
                  placeholderTextColor="rgba(255,255,255,0.5)"
                  autoFocus
                  returnKeyType="done"
                  onSubmitEditing={handleSaveName}
                />
                <TouchableOpacity onPress={handleSaveName} activeOpacity={0.8} disabled={savingName}>
                  {savingName
                    ? <ActivityIndicator size="small" color="#FFFFFF" />
                    : <Ionicons name="checkmark-circle" size={22} color="#FFFFFF" />}
                </TouchableOpacity>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel="Clear" onPress={() => { setEditingName(false); setNameValue(user?.name ?? ""); }} activeOpacity={0.8}>
                  <Ionicons name="close-circle-outline" size={22} color="rgba(255,255,255,0.7)" />
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity onPress={() => { setNameValue(user?.name ?? ""); setEditingName(true); }} activeOpacity={0.8} style={styles.nameRow}>
                <Text style={styles.profileName}>{user?.name ?? "User"}</Text>
                <Ionicons name="pencil-outline" size={14} color="rgba(255,255,255,0.7)" />
              </TouchableOpacity>
            )}
            {user?.email ? (
              <TouchableOpacity onPress={handleCopyEmail} activeOpacity={0.7} style={styles.emailRow}>
                <Text style={styles.profileEmail} numberOfLines={1}>{user.email}</Text>
                <Ionicons name={copied ? "checkmark-outline" : "copy-outline"} size={14} color="rgba(255,255,255,0.7)" />
              </TouchableOpacity>
            ) : null}
            {copied ? <Text style={styles.copiedText}>Copied to clipboard</Text> : null}
            {(user as any)?.phone || (user as any)?.country ? (
              <View style={styles.metaRow}>
                {(user as any)?.phone ? (
                  <View style={styles.metaItem}>
                    <Ionicons name="call-outline" size={12} color="rgba(255,255,255,0.7)" />
                    <Text style={styles.metaText}>{(user as any).phone}</Text>
                  </View>
                ) : null}
                {(user as any)?.country ? (
                  <View style={styles.metaItem}>
                    <Ionicons name="location-outline" size={12} color="rgba(255,255,255,0.7)" />
                    <Text style={styles.metaText}>{(user as any).country}</Text>
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>
        </View>
      </SheetHeader>

      <View style={styles.groups}>
        {groups.map((group, at) => (
          <View key={group.title}>
            {at > 0 ? <Text accessibilityRole="header" style={styles.groupTitle}>{group.title}</Text> : null}
            <View style={styles.card}>
              {group.items.map((item) => (
                <TouchableOpacity
                  key={item.label}
                  accessibilityRole="button"
                  onPress={() => void handleItemPress(item)}
                  activeOpacity={0.85}
                  style={styles.menuItem}
                >
                  <Ionicons name={item.icon} size={20} color={GREEN} />
                  <Text style={styles.menuLabel}>{item.label}</Text>
                  <Ionicons name="chevron-forward" size={18} color="#5F6B66" />
                </TouchableOpacity>
              ))}
            </View>
          </View>
        ))}

        <TouchableOpacity onPress={handleLogout} activeOpacity={0.85} style={styles.logoutButton}>
          <Ionicons name="log-out-outline" size={20} color="#B42318" />
          <Text style={styles.logoutText}>Log Out</Text>
        </TouchableOpacity>

        <Text style={styles.versionText}>{`Eki Marketplace · v${Constants.expoConfig?.version ?? "dev"}`}</Text>
      </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: GREEN },
  page: { flex: 1, backgroundColor: "#FFFFFF" },
  profileRow: { flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 20, marginTop: 12 },
  avatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: "rgba(255,255,255,0.2)",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  avatarImage: { width: "100%", height: "100%" },
  avatarEdit: {
    position: "absolute",
    right: -1,
    bottom: -1,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "#1A2E24",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "#076B51",
  },
  avatarText: { fontSize: 22, fontFamily: "Manrope-Bold", color: "#FFFFFF" },
  profileInfo: { flex: 1 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  nameEditRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 4 },
  nameInput: { flex: 1, fontSize: 16, fontFamily: "Manrope-Bold", color: "#FFFFFF", borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.4)", paddingVertical: 2 },
  profileName: { fontSize: 20, fontFamily: "Manrope-Bold", color: "#FFFFFF" },
  emailRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 },
  profileEmail: {
    fontSize: 14,
    fontFamily: "Outfit-Regular",
    color: "rgba(255,255,255,0.8)",
    maxWidth: 240,
  },
  copiedText: {
    fontSize: 11,
    fontFamily: "Outfit-Medium",
    color: "rgba(255,255,255,0.95)",
    marginTop: 2,
  },
  metaRow: { flexDirection: "row", gap: 14, marginTop: 6, flexWrap: "wrap" },
  metaItem: { flexDirection: "row", alignItems: "center", gap: 4 },
  metaText: { fontSize: 12, fontFamily: "Outfit-Regular", color: "rgba(255,255,255,0.7)" },
  groups: { paddingHorizontal: 20 },
  groupTitle: { marginBottom: 12, color: "#1F2A26", fontFamily: "Manrope-Bold", fontSize: 18 },
  card: { gap: 10, marginBottom: 28 },
  menuItem: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, paddingHorizontal: 16, borderRadius: 14, borderWidth: 1, borderColor: LINE },
  menuLabel: { flex: 1, fontSize: 16, fontFamily: "Outfit-Medium", color: "#1F2A26" },
  logoutButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    height: 52,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: LINE,
    gap: 8,
    marginBottom: 16,
  },
  logoutText: { fontSize: 16, fontFamily: "Manrope-Bold", color: "#B42318" },
  versionText: {
    fontSize: 12,
    fontFamily: "Outfit-Regular",
    color: "#5F6B66",
    textAlign: "center",
    marginTop: 8,
  },
});
