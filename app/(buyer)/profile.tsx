import React, { useCallback, useState } from "react";
import { ActivityIndicator, Alert, Image, Linking, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import * as ImagePicker from "expo-image-picker";
import Constants from "expo-constants";
import * as Updates from "expo-updates";
import { useAuthStore } from "../../stores/authStore";
import { uploadService } from "../../services/uploadService";
import { TAB_BAR_RESERVED_SPACE } from "../../components/layout/tabBarConstants";
import { useFeatureStore } from "../../stores/featureStore";
import { goBackOrReplace } from "../../utils/navigation";
import { mealBoxService } from "../../services/mealBoxService";
import { myBookingsService } from "../../services/bookingsService";

interface MenuItem {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  action: "navigate" | "copy" | "external" | "alert";
  target?: string;
}

const HELP_URL = "https://culinarytales.app/support";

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

export default function ProfileScreen() {
  const router = useRouter();
  // In the bottom bar once Home Cook is open, so there is nothing to go back to.
  const tab = useFeatureStore((state) => state.homeCook);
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
  useFocusEffect(useCallback(() => {
    myBookingsService.list().then((result) => setHasBookings(result.items.length > 0)).catch(() => setHasBookings(false));
    mealBoxService.mine().then((result) => setHasMealBoxes(result.items.length > 0)).catch(() => setHasMealBoxes(false));
  }, []));

  const handleLogout = async () => {
    await logout();
    router.replace("/(buyer)" as any);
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

  const items: MenuItem[] = [
    { icon: "receipt-outline", label: "My Orders", action: "navigate", target: "/(buyer)/orders" },
    ...(hasBookings ? [{ icon: "calendar-outline", label: "My Bookings", action: "navigate", target: "/(buyer)/my-bookings" } as MenuItem] : []),
    ...(hasMealBoxes ? [{ icon: "cube-outline", label: "Your Regular Meals", action: "navigate", target: "/(buyer)/my-meal-boxes" } as MenuItem] : []),
    { icon: "repeat-outline", label: "Foodstuff Subscription", action: "navigate", target: "/(buyer)/regular-deliveries" },
    { icon: "people-circle-outline", label: "Community Buy", action: "navigate", target: "/(buyer)/community-buy" },
    { icon: "notifications-outline", label: "Notifications", action: "navigate", target: "/(buyer)/notifications" },
    { icon: "wallet-outline", label: "Wallet & Rewards", action: "navigate", target: "/(buyer)/wallet" },
    { icon: "heart-outline", label: "Favorites", action: "navigate", target: "/(buyer)/favorites" },
    { icon: "storefront-outline", label: "Following", action: "navigate", target: "/(buyer)/following" },
    { icon: "ribbon-outline", label: "Stamp cards", action: "navigate", target: "/(buyer)/rewards" },
    { icon: "chatbubble-ellipses-outline", label: "Messages", action: "navigate", target: "/(buyer)/messages" },
    { icon: "people-outline", label: "Refer a Friend", action: "navigate", target: "/(buyer)/referral-program" },
    { icon: "apps-outline", label: "Sell, supply or organise", action: "navigate", target: "/launcher" },
    ...(user?.hasVendor ? [{ icon: "storefront-outline", label: "Switch to Vendor", action: "navigate", target: "/(vendor)" } as MenuItem] : []),
    { icon: "warning-outline", label: "Report an issue", action: "navigate", target: "/(buyer)/report-issue" },
    // Client decision (2026-09-22): in-app messaging replaces email as the
    // primary support entry point here, so support doesn't have to work
    // out of an inbox — a real, threaded conversation the buyer can keep
    // reading replies to inside the app.
    { icon: "chatbubble-ellipses-outline", label: "Message support", action: "navigate", target: "/(buyer)/contact-support" },
    { icon: "help-circle-outline", label: "How Eki Works", action: "navigate", target: "/how-eki-works" },
    { icon: "shield-checkmark-outline", label: "Privacy Policy", action: "navigate", target: "/privacy" },
    { icon: "document-text-outline", label: "Terms & Conditions", action: "navigate", target: "/terms" },
    { icon: "card-outline", label: "Refund & Cancellation", action: "navigate", target: "/refund-policy" },
    { icon: "receipt-outline", label: "Billing & Services", action: "navigate", target: "/subscription-policy" },
    { icon: "finger-print-outline", label: "Cookie Policy", action: "navigate", target: "/cookie-policy" },
    { icon: "checkmark-circle-outline", label: "Acceptable Use", action: "navigate", target: "/acceptable-use" },
    { icon: "chatbox-ellipses-outline", label: "Help & Support", action: "navigate", target: "/support" },
    { icon: "information-circle-outline", label: "App version", action: "alert" },
    { icon: "trash-outline", label: "Delete Account", action: "navigate", target: "/account-deletion" },
  ];

  const handleItemPress = async (item: MenuItem) => {
    if (item.action === "alert") {
      if (item.label === "App version") showAppVersionDetails();
      return;
    }
    if (item.action === "navigate" && item.target) {
      if (item.label === "Switch to Vendor") {
        // Community Buy Workstream 9 (universal account): Vendor access is
        // gated purely on hasVendor (see (vendor)/_layout.tsx) — this item
        // only shows when hasVendor is already true, so this is a pure
        // navigation + preference update now, no backend call.
        useAuthStore.getState().setLastDestination("sell");
        router.replace("/(vendor)" as any);
        return;
      }
      router.push(item.target as any);
      return;
    }
    if (item.action === "external" && item.target) {
      const can = await Linking.canOpenURL(item.target).catch(() => false);
      if (can) Linking.openURL(item.target).catch(() => {});
      else Alert.alert("Cannot open link", item.target);
      return;
    }
  };

  const initials = user?.name
    ? user.name.split(" ").map((n) => n[0]).join("").toUpperCase().slice(0, 2)
    : "?";

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <View style={styles.header}>
        {tab ? null : (
          <TouchableOpacity onPress={() => goBackOrReplace(router, "/(buyer)" as any)} activeOpacity={0.85} style={styles.backButton}>
            <Ionicons name="arrow-back" size={22} color="#076B51" />
          </TouchableOpacity>
        )}
        <View style={styles.profileRow}>
          <TouchableOpacity onPress={handlePickAvatar} activeOpacity={0.85} style={styles.avatar}>
            {user?.avatar ? (
              <Image source={{ uri: user.avatar }} style={styles.avatarImage} />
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
                <TouchableOpacity onPress={() => { setEditingName(false); setNameValue(user?.name ?? ""); }} activeOpacity={0.8}>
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
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={[styles.scrollContent, tab && { paddingBottom: TAB_BAR_RESERVED_SPACE + 40 }]} showsVerticalScrollIndicator={false}>
        <View style={styles.card}>
          {items.map((item, index) => (
            <TouchableOpacity
              key={item.label}
              onPress={() => handleItemPress(item)}
              activeOpacity={0.85}
              style={[styles.menuItem, index < items.length - 1 && styles.menuBorder]}
            >
              <View style={styles.menuIcon}>
                <Ionicons name={item.icon} size={20} color="#076B51" />
              </View>
              <Text style={styles.menuLabel}>{item.label}</Text>
              <Ionicons name="chevron-forward" size={18} color="#858585" />
            </TouchableOpacity>
          ))}
        </View>

        <TouchableOpacity onPress={handleLogout} activeOpacity={0.85} style={styles.logoutButton}>
          <Ionicons name="log-out-outline" size={20} color="#FB6363" />
          <Text style={styles.logoutText}>Log Out</Text>
        </TouchableOpacity>

        <Text style={styles.versionText}>Eki Marketplace · v1.0.1</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F4F4F4" },
  header: {
    backgroundColor: "#076B51",
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 30,
    borderBottomLeftRadius: 35,
    borderBottomRightRadius: 35,
  },
  backButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 18,
  },
  profileRow: { flexDirection: "row", alignItems: "center", gap: 14 },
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
  avatarText: { fontSize: 22, fontWeight: "700", color: "#FFFFFF" },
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
  scrollContent: { paddingHorizontal: 16, paddingTop: 20, paddingBottom: 40 },
  card: { backgroundColor: "#FFFFFF", borderRadius: 24, padding: 8, marginBottom: 16 },
  menuItem: { flexDirection: "row", alignItems: "center", paddingVertical: 14, paddingHorizontal: 12 },
  menuBorder: { borderBottomWidth: 1, borderBottomColor: "#F4F4F4" },
  menuIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: "rgba(7,107,81,0.1)",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 14,
  },
  menuLabel: { flex: 1, fontSize: 16, fontFamily: "Outfit-Medium", color: "#282828" },
  logoutButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    height: 56,
    borderRadius: 14,
    backgroundColor: "#FFFFFF",
    gap: 8,
    marginBottom: 16,
  },
  logoutText: { fontSize: 16, fontFamily: "Manrope-SemiBold", color: "#FB6363" },
  versionText: {
    fontSize: 12,
    fontFamily: "Outfit-Regular",
    color: "#A0A0A0",
    textAlign: "center",
    marginTop: 8,
  },
});
