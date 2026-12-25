import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  useWindowDimensions,
  
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { usePathname, useRouter } from "expo-router";
import { useAuthStore } from "../../stores/authStore";
import { useFeatureStore, type BusinessView } from "../../stores/featureStore";
import { goToStart } from "../../utils/startScreen";
import { LastDestination, VendorProfile } from "../../types/auth";
import { TAB_BAR_RESERVED_SPACE } from "../layout/tabBarConstants";
import { SmallImage } from "../ui/SmallImage";

interface MenuEntry {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  label: string;
  route: string;
}

// Marketing / Payments & Wallet / Vendor Account / Community Buy / Messages
// are standalone top-level entries here rather than buried inside Settings —
// each routes to the existing screen that's already the canonical hub for
// that area (grow-sales, earnings, subscription-plans, the Community Buy
// Organised tab, and vendor messages), so there is no new page and no
// second entry point for the same feature.
const MENU_ITEMS: MenuEntry[] = [
  { icon: "eye-outline", label: "View orders", route: "/(vendor)/orders" },
  { icon: "megaphone-outline", label: "Marketing", route: "/(vendor)/grow-sales" },
  { icon: "wallet-outline", label: "Payments & Wallet", route: "/(vendor)/earnings" },
  { icon: "briefcase-outline", label: "Vendor Account", route: "/(vendor)/subscription-plans" },
  { icon: "people-circle-outline", label: "Community Buy", route: "/(buyer)/community-buy?tab=organised" },
  { icon: "chatbubble-ellipses-outline", label: "Messages", route: "/(vendor)/messages" },
  { icon: "link-outline", label: "Share store", route: "/(vendor)/promo-link" },
  { icon: "rocket-outline", label: "First Sale Campaign", route: "/(vendor)/first-sale-campaign" },
  { icon: "person-add-outline", label: "Invite a seller", route: "/(vendor)/referrals" },
  { icon: "cash-outline", label: "Withdraw payout", route: "/(vendor)/earnings" },
  { icon: "flash-outline", label: "Automation Center", route: "/(vendor)/automation-center" },
  { icon: "apps-outline", label: "Supply or organise", route: "/launcher" },
  { icon: "settings-outline", label: "Settings", route: "/(vendor)/settings" },
];

// What belongs to one side of the store only.
const FOODSTUFF_ITEMS: MenuEntry[] = [
  { icon: "cart-outline", label: "Add foodstuff", route: "/(vendor)/foodstuff-add" },
  { icon: "car-outline", label: "Edit delivery", route: "/(vendor)/delivery" },
];
const KITCHEN_ITEMS: MenuEntry[] = [
  { icon: "book-outline", label: "Your menu", route: "/(kitchen)/kitchen-menu" },
  { icon: "calendar-outline", label: "Calendar", route: "/(kitchen)/kitchen-calendar" },
];
/** Foodstuff tools that never belong in the kitchen's menu. */
const NOT_KITCHEN = ["Community Buy", "First Sale Campaign", "Supply or organise"];
const SIDES: { view: BusinessView; icon: MenuEntry["icon"]; label: string }[] = [
  { view: "FOODSTUFFS", icon: "basket-outline", label: "Foodstuffs" },
  { view: "HOME_COOK", icon: "restaurant-outline", label: "Home Cook" },
];

interface DrawerProps {
  /** The side of the store on screen. Null while Home Cook is closed. */
  view: BusinessView | null;
  visible: boolean;
  onClose: () => void;
}

function getGreeting(date: Date) {
  const h = date.getHours();
  if (h < 12) return "Good Morning";
  if (h < 17) return "Good Afternoon";
  return "Good Evening";
}

/**
 * Vendor side-menu — pixel-matched to the provided screenshot.
 *
 * Real data only:
 *  • Avatar  → useAuthStore().user.avatar
 *  • Name    → useAuthStore().user.name (first name only)
 *  • Greeting changes by device clock (Good Morning / Afternoon / Evening)
 *  • Active route highlight derived from usePathname()
 *  • Logout → useAuthStore().logout() (real backend call)
 *
 * Layout:
 *  • Wide left menu (figma_036) while the live dashboard shrinks and peeks on the right
 *  • Big translucent round close button on top-right
 *  • Active item has a translucent pill background; others are flat rows
 *  • Logout sits below a vertical gap to mirror the screenshot
 */
export function VendorDrawer({ visible, onClose, view }: DrawerProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, logout } = useAuthStore();
  const vendor = user as VendorProfile | null;
  const insets = useSafeAreaInsets();
  const screenWidth = useWindowDimensions().width;
  const drawerWidth = screenWidth * 0.72;

  const cooks = useFeatureStore((s) => s.cookFor !== null && s.cookFor === user?.id);
  const setSide = useFeatureStore((s) => s.setSide);
  const communityBuy = useFeatureStore((s) => s.communityBuy);

  const [mounted, setMounted] = useState(visible);
  const opacity = useRef(new Animated.Value(0)).current;
  const slide = useRef(new Animated.Value(-32)).current;

  useEffect(() => {
    if (visible) {
      setMounted(true);
      Animated.parallel([
        Animated.timing(opacity, { toValue: 1, duration: 220, useNativeDriver: true }),
        Animated.spring(slide, { toValue: 0, tension: 90, friction: 13, useNativeDriver: true }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(opacity, { toValue: 0, duration: 180, useNativeDriver: true }),
        Animated.timing(slide, { toValue: -32, duration: 180, useNativeDriver: true }),
      ]).start(({ finished }) => {
        if (finished) setMounted(false);
      });
    }
  }, [opacity, slide, visible]);

  const greeting = useMemo(() => getGreeting(new Date()), [visible]);

  if (!mounted) return null;

  const firstName = vendor?.name?.split(" ")[0] || "Vendor";

  const navigate = (route: string) => {
    onClose();
    setTimeout(() => router.push(route as any), 180);
  };

  const handleLogout = async () => {
    onClose();
    await logout();
    goToStart(router);
  };

  // Mirrors the buyer side's "Switch to Vendor" entry in (buyer)/profile.tsx —
  // every Eki account is universal, so a vendor can always switch back to
  // their buyer view. Pure navigation + preference update, no backend call.
  const handleSwitchToBuyer = () => {
    onClose();
    useAuthStore.getState().setLastDestination("buy" as LastDestination);
    setTimeout(() => router.replace("/(buyer)" as any), 180);
  };

  const items = [
    ...(view === "HOME_COOK" ? [] : FOODSTUFF_ITEMS),
    ...(view !== "FOODSTUFFS" && cooks ? KITCHEN_ITEMS : []),
    ...MENU_ITEMS.filter((item) => (view !== "HOME_COOK" || !NOT_KITCHEN.includes(item.label)) && (communityBuy || item.label !== "Community Buy")),
  ];

  const matchedRoute = MENU_ITEMS.find((m) => {
    if (m.route === "/(vendor)") {
      return pathname === "/" || pathname === "/(vendor)" || pathname === "/vendor";
    }
    return pathname?.includes(m.route.replace("/(vendor)", ""));
  })?.route;
  const activeRoute = matchedRoute ?? null;

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[StyleSheet.absoluteFill, { opacity, zIndex: 50, elevation: 50 }]}
    >
      {/* Solid green wash behind the panel only (drawer width). */}
      <Animated.View
        pointerEvents="box-none"
        style={[
          styles.panelWrap,
          { width: drawerWidth, transform: [{ translateX: slide }] },
        ]}
      >
        <LinearGradient
          colors={["#087356", "#079064", "#087554"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0.35 }}
          style={StyleSheet.absoluteFill}
        />

        <SafeAreaView edges={["top", "bottom"]} style={styles.panel}>
          {/* The whole menu scrolls (header, items, logout) so every entry is
              reachable on short screens / with large text — nothing is pinned
              or clipped. Horizontal padding lives on the content container so
              the scroll indicator/edges sit flush with the panel. */}
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            bounces
            keyboardShouldPersistTaps="handled"
          >
            {/* ── Header: avatar + greeting + close ─────────────────────── */}
            <View style={styles.profileRow}>
              <View style={styles.avatar}>
                {vendor?.avatar ? (
                  <SmallImage uri={vendor.avatar} style={styles.avatarImage} />
                ) : (
                  <View style={styles.avatarFallback}>
                    <Text style={styles.avatarInitial}>{firstName.charAt(0).toUpperCase()}</Text>
                  </View>
                )}
              </View>
              <View style={styles.profileText}>
                <Text style={styles.greeting}>{greeting}</Text>
                <Text style={styles.name} numberOfLines={1}>
                  {firstName}
                </Text>
              </View>
            </View>

            {/* ── Menu items ─────────────────────────────────────────────── */}
            <View style={styles.menuList}>
              {view === null ? null : (
                <View style={styles.sides}>
                  {SIDES.map((side) => (
                    <TouchableOpacity
                      key={side.view}
                      accessibilityLabel={side.label}
                      accessibilityRole="button"
                      accessibilityState={{ selected: view === side.view }}
                      activeOpacity={0.78}
                      onPress={() => { setSide(side.view); onClose(); }}
                      style={[styles.menuItem, view === side.view && styles.menuItemActive]}
                    >
                      <Ionicons name={side.icon} size={21} color="#FFFFFF" />
                      <Text style={[styles.menuLabel, styles.sideLabel]}>{side.label}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
              {items.map((item) => {
                const isActive = item.route === activeRoute;
                return (
                  <TouchableOpacity
                    key={item.label}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isActive }}
                    activeOpacity={0.78}
                    onPress={() => navigate(item.route)}
                    style={[styles.menuItem, isActive && styles.menuItemActive]}
                  >
                    <Ionicons name={item.icon} size={21} color="#FFFFFF" />
                    <Text style={styles.menuLabel}>{item.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* ── Switch to Buyer + Logout (extra spacing above) ──────────── */}
            <View style={styles.logoutWrap}>
              <TouchableOpacity
                accessibilityRole="button"
                activeOpacity={0.78}
                onPress={handleSwitchToBuyer}
                style={[styles.menuItem, { marginBottom: 11 }]}
              >
                <Ionicons name="repeat-outline" size={21} color="#FFFFFF" />
                <Text style={styles.menuLabel}>Switch to Buyer</Text>
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityRole="button"
                activeOpacity={0.78}
                onPress={handleLogout}
                style={styles.menuItem}
              >
                <Ionicons name="log-out-outline" size={21} color="#FFFFFF" />
                <Text style={styles.menuLabel}>Logout</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </SafeAreaView>
      </Animated.View>

      {/* Tap-outside-to-close (anywhere outside the drawer panel). */}
      <Pressable
        onPress={onClose}
        style={[
          styles.outsideTap,
          { left: drawerWidth },
        ]}
      />

      <TouchableOpacity
        accessibilityLabel="Close menu"
        accessibilityRole="button"
        activeOpacity={0.78}
        onPress={onClose}
        style={[styles.closeButton, { top: insets.top + 17 }]}
      >
        <Ionicons name="close" size={34} color="#FFFFFF" />
      </TouchableOpacity>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  panelWrap: {
    flex: 1,
    overflow: "hidden",
  },
  panel: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    // The floating vendor tab bar is drawn above this screen-level overlay,
    // so leave room to scroll the last entry (Logout) clear of it.
    paddingBottom: TAB_BAR_RESERVED_SPACE + 24,
  },

  // ── Profile header ─────────────────────────────────────────────────
  profileRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingTop: 17,
    paddingRight: 8,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    overflow: "hidden",
    backgroundColor: "rgba(255,255,255,0.10)",
  },
  avatarImage: { width: "100%", height: "100%" },
  avatarFallback: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.18)",
  },
  avatarInitial: {
    color: "#FFFFFF",
    fontFamily: "Manrope-Bold",
    fontSize: 22,
  },
  profileText: {
    marginLeft: 24,
    flex: 1,
  },
  greeting: {
    color: "#FFFFFF",
    fontFamily: "Outfit-Regular",
    fontSize: 16,
  },
  name: {
    color: "#FFFFFF",
    fontFamily: "Manrope-Bold",
    fontSize: 30,
    lineHeight: 38,
    marginTop: 1,
  },

  // Close button (absolute)
  closeButton: {
    position: "absolute",
    right: 20,
    zIndex: 5,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "rgba(255,255,255,0.13)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center",
  },

  // ── Menu list ──────────────────────────────────────────────────────
  menuList: {
    marginTop: 34,
    gap: 4,
  },
  sides: { gap: 4, paddingBottom: 12, marginBottom: 8, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.22)" },
  sideLabel: { fontFamily: "Manrope-Bold" },
  menuItem: {
    minHeight: 52,
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingVertical: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 18,
  },
  menuItemActive: {
    backgroundColor: "rgba(255,255,255,0.13)",
  },
  menuLabel: {
    flex: 1,
    color: "#FFFFFF",
    fontFamily: "Outfit-Regular",
    fontSize: 17,
    lineHeight: 24,
  },

  // ── Logout ─────────────────────────────────────────────────────────
  logoutWrap: { marginTop: 25 },

  // ── Outside tap area ───────────────────────────────────────────────
  outsideTap: {
    position: "absolute",
    top: 0,
    bottom: 0,
    right: 0,
    zIndex: 2,
  },
});
