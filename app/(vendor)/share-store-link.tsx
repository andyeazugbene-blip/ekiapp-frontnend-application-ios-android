import React, { useCallback, useMemo } from "react";
import {
  Alert,
  Linking,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Clipboard from "expo-clipboard";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useVendorProfile } from "../../hooks/useVendorProfile";
import * as WebBrowser from "expo-web-browser";
import QRCode from "react-native-qrcode-svg";

import { getPublicStoreUrl, toCompactStoreSlug, withSharePlace } from "../../utils/shareLinks";
import { publicStoreService } from "../../services/publicStoreService";
import { ShareResultsCard } from "../../components/vendor/ShareResultsCard";
import { goBackOrReplace } from "../../utils/navigation";

export default function ShareStoreLinkScreen() {
  const router = useRouter();
  // Gate on hasVendor (capability), not role — a buyer+seller dual-capability
  // account (e.g. an admin demo account) stays role="buyer".
  const { vendor } = useVendorProfile();
  const isVerified = vendor?.verificationStatus === "verified";

  const storeSlug = toCompactStoreSlug(vendor?.storeSlug ?? vendor?.storeName);
  const baseStoreUrl = getPublicStoreUrl({
    storeSlug,
    storeName: vendor?.storeName,
  });
  const storePreviewParams = useMemo(
    () => ({ pathname: "/store/[slug]", params: { slug: storeSlug, preview: "1" } } as any),
    [storeSlug],
  );

  const withSource = useCallback(
    (source: Parameters<typeof withSharePlace>[1]) => withSharePlace(baseStoreUrl, source),
    [baseStoreUrl],
  );

  const shareMessage = useCallback(
    (source: Parameters<typeof withSharePlace>[1]) => `Shop from ${vendor?.storeName ?? "my Eki store"} on Eki.\n${withSource(source)}`,
    [vendor?.storeName, withSource],
  );

  const shareWithNativeSheet = async (source: "instagram" | "more") => {
    const result = await Share.share({ message: shareMessage(source) });
    // A dismissed share sheet is not evidence that the vendor shared their
    // store. Only emit the reminder stop signal after the native API reports
    // a completed share action; the authenticated backend checks ownership.
    if (result.action === Share.sharedAction && storeSlug) {
      void publicStoreService.recordVendorShare(storeSlug, source).catch(() => {
        // Analytics must not interrupt the native share flow.
      });
    }
  };

  const handleCopy = async () => {
    await Clipboard.setStringAsync(withSource("copy"));
    Alert.alert("Copied", "Your store link is ready to send.");
  };

  const handleWhatsApp = async () => {
    const target = `https://wa.me/?text=${encodeURIComponent(shareMessage("whatsapp"))}`;
    try {
      await Linking.openURL(target);
    } catch {
      await Share.share({ message: shareMessage("whatsapp") });
    }
  };

  const handleInstagram = async () => {
    await shareWithNativeSheet("instagram");
  };

  const handleSms = async () => {
    const separator = "body=";
    const target = `sms:?${separator}${encodeURIComponent(shareMessage("sms"))}`;
    try {
      await Linking.openURL(target);
    } catch {
      await Share.share({ message: shareMessage("sms") });
    }
  };

  const handleMore = async () => {
    await shareWithNativeSheet("more");
  };

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.topBar}>
          <View style={styles.brandPill}>
            <Text style={styles.brandPillText}>eki</Text>
          </View>
          <Text style={styles.topTitle}>My Store</Text>
          <TouchableOpacity
            onPress={() => goBackOrReplace(router, "/(vendor)/grow-sales" as any)}
            activeOpacity={0.85}
            style={styles.moreButton}
          >
            <Ionicons name="arrow-back" size={18} color="#0A6C52" />
          </TouchableOpacity>
        </View>

        <View style={styles.storeCard}>
          <View style={{ flex: 1 }}>
            <Text style={styles.storeName}>{vendor?.storeName ?? "Your store"}</Text>
            <Text style={styles.storeMeta}>
              {[vendor?.city, vendor?.country].filter(Boolean).join(", ") || "Vendor"} {"  \u00B7  "} {isVerified ? "Verified" : "Not verified yet"}
            </Text>
          </View>
          <TouchableOpacity
            onPress={() => router.push("/(vendor)/edit-store-profile" as any)}
            activeOpacity={0.85}
            style={styles.editButton}
          >
            <Text style={styles.editButtonText}>Edit</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>{isVerified ? "Your web store link" : "Your web store isn't live yet"}</Text>
          <Text style={styles.cardBody}>
            {isVerified
              ? "Buyers can order directly from your public store and track their order without waiting for DMs."
              : "Complete verification and your published foodstuff becomes visible at this link."}
          </Text>

          <View style={styles.linkRow}>
            <Text style={styles.linkText} numberOfLines={1}>
              {baseStoreUrl}
            </Text>
            <TouchableOpacity onPress={handleCopy} activeOpacity={0.85} style={styles.copyButton}>
              <Text style={styles.copyButtonText}>Copy</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.shareGrid}>
            <ShareButton label="WhatsApp" tone="green" icon="logo-whatsapp" onPress={handleWhatsApp} />
            <ShareButton label="Instagram" tone="pink" icon="logo-instagram" onPress={handleInstagram} />
            <ShareButton label="SMS" tone="darkGreen" icon="chatbox-ellipses-outline" onPress={handleSms} />
            <ShareButton label="More" tone="gray" icon="share-social-outline" onPress={handleMore} />
          </View>
        </View>

        <View style={styles.secondaryRow}>
          <TouchableOpacity onPress={() => router.push(storePreviewParams)} activeOpacity={0.85} style={styles.previewCard}>
            <View style={styles.previewIconWrap}>
              <Ionicons name="phone-portrait-outline" size={20} color="#0A6C52" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.previewTitle}>Store preview</Text>
              <Text style={styles.previewBody}>Open the buyer-facing store page and verify the live slug.</Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => router.push("/(vendor)/analytics" as any)}
            activeOpacity={0.85}
            style={styles.previewCard}
          >
            <View style={styles.previewIconWrap}>
              <Ionicons name="bar-chart-outline" size={20} color="#0A6C52" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.previewTitle}>View analytics</Text>
              <Text style={styles.previewBody}>See link clicks, checkout starts, orders, and top products.</Text>
            </View>
          </TouchableOpacity>
        </View>

        {storeSlug ? (
          <View style={styles.qrCard}>
            <View style={styles.qrBox} accessible accessibilityRole="image" accessibilityLabel="QR code that opens your store">
              <QRCode value={withSource("qr")} size={132} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>Your QR code</Text>
              <Text style={styles.cardBody}>Buyers scan it to open your store. Print it on labels, bags or a poster.</Text>
              <TouchableOpacity accessibilityRole="button" activeOpacity={0.85} style={styles.qrButton} onPress={() => void WebBrowser.openBrowserAsync(`${baseStoreUrl.split("?")[0]}/card/qr`).catch(() => undefined)}>
                <Text style={styles.qrButtonText}>Download QR code</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}

        <ShareResultsCard />

        <TouchableOpacity
          onPress={() => router.push("/(vendor)/analytics" as any)}
          activeOpacity={0.85}
          style={styles.primaryCta}
        >
          <Text style={styles.primaryCtaText}>Open analytics</Text>
          <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

function ShareButton({
  label,
  icon,
  tone,
  onPress,
}: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  tone: "green" | "pink" | "darkGreen" | "gray";
  onPress: () => void;
}) {
  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.85} style={[styles.shareButton, styles[`shareButton_${tone}`]]}>
      <Ionicons name={icon} size={16} color="#FFFFFF" />
      <Text style={styles.shareButtonText}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  qrCard: { flexDirection: "row", alignItems: "center", gap: 16, backgroundColor: "#FFFFFF", borderRadius: 18, borderWidth: 1, borderColor: "#E7ECEA", padding: 16, marginBottom: 12 },
  qrButton: { minHeight: 44, borderRadius: 22, borderWidth: 1, borderColor: "#076B51", alignItems: "center", justifyContent: "center", paddingHorizontal: 12, marginTop: 10 },
  qrButtonText: { color: "#076B51", fontSize: 14, fontFamily: "Manrope-Bold" },
  qrBox: { padding: 8, borderRadius: 12, backgroundColor: "#FFFFFF" },
  container: { flex: 1, backgroundColor: "#F6F7F6" },
  content: { paddingHorizontal: 16, paddingBottom: 28 },
  topBar: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 14 },
  brandPill: {
    minWidth: 40,
    height: 30,
    borderRadius: 8,
    backgroundColor: "#134E3B",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  brandPillText: { color: "#FFFFFF", fontSize: 13, fontFamily: "Manrope-Bold" },
  topTitle: { flex: 1, color: "#202124", fontSize: 16, fontFamily: "Manrope-Bold" },
  moreButton: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E7ECEA",
    alignItems: "center",
    justifyContent: "center",
  },
  storeCard: {
    borderRadius: 18,
    backgroundColor: "#174F3D",
    padding: 18,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    marginBottom: 12,
  },
  storeName: { color: "#FFFFFF", fontSize: 22, lineHeight: 28, fontFamily: "Manrope-Bold" },
  storeMeta: { color: "#D6E9E1", fontSize: 13, lineHeight: 18, fontFamily: "Outfit-Regular", marginTop: 4 },
  editButton: {
    minWidth: 78,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.5)",
    alignItems: "center",
    justifyContent: "center",
  },
  editButtonText: { color: "#FFFFFF", fontSize: 14, fontFamily: "Manrope-Bold" },
  card: {
    borderRadius: 18,
    backgroundColor: "#FFFFFF",
    padding: 16,
    borderWidth: 1,
    borderColor: "#E7ECEA",
    marginBottom: 12,
  },
  cardTitle: { color: "#202124", fontSize: 16, fontFamily: "Manrope-Bold" },
  cardBody: { color: "#7A8188", fontSize: 13, lineHeight: 18, fontFamily: "Outfit-Regular", marginTop: 6 },
  linkRow: {
    marginTop: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  linkText: {
    flex: 1,
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: "#F2FAF5",
    borderWidth: 1,
    borderColor: "#E0EEE7",
    paddingHorizontal: 12,
    paddingVertical: 14,
    color: "#0A6C52",
    fontSize: 13,
    fontFamily: "Outfit-Medium",
  },
  copyButton: {
    minWidth: 72,
    height: 48,
    borderRadius: 12,
    backgroundColor: "#174F3D",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
  },
  copyButtonText: { color: "#FFFFFF", fontSize: 14, fontFamily: "Manrope-Bold" },
  shareGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 14 },
  shareButton: {
    width: "47%",
    height: 44,
    borderRadius: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  shareButton_green: { backgroundColor: "#22C55E" },
  shareButton_pink: { backgroundColor: "#E1306C" },
  shareButton_darkGreen: { backgroundColor: "#174F3D" },
  shareButton_gray: { backgroundColor: "#6B7280" },
  shareButtonText: { color: "#FFFFFF", fontSize: 13, fontFamily: "Manrope-Bold" },
  secondaryRow: { gap: 10, marginBottom: 12 },
  previewCard: {
    borderRadius: 18,
    backgroundColor: "#FFFFFF",
    padding: 16,
    borderWidth: 1,
    borderColor: "#E7ECEA",
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  previewIconWrap: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: "#EEF8F3",
    alignItems: "center",
    justifyContent: "center",
  },
  previewTitle: { color: "#202124", fontSize: 15, fontFamily: "Manrope-Bold" },
  previewBody: { color: "#7A8188", fontSize: 12, lineHeight: 17, fontFamily: "Outfit-Regular", marginTop: 4 },
  primaryCta: {
    height: 52,
    borderRadius: 16,
    backgroundColor: "#174F3D",
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
  },
  primaryCtaText: { color: "#FFFFFF", fontSize: 15, fontFamily: "Manrope-Bold" },
});
