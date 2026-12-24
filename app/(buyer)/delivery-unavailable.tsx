import React from "react";
import { Alert, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { openConversationThread } from "../../utils/messaging";
import { PageHeader } from "../../components/shared/PageHeader";

export default function DeliveryUnavailableScreen() {
  const router = useRouter();
  const { vendorUserId, vendorName, vendorAvatar } = useLocalSearchParams<{
    vendorUserId?: string;
    vendorName?: string;
    vendorAvatar?: string;
  }>();

  const handleMessageVendor = () => {
    if (!vendorUserId) {
      Alert.alert("Message unavailable", "This vendor cannot receive messages at the moment. Please try again later or contact support.");
      return;
    }
    openConversationThread({
      participantId: vendorUserId,
      participantName: vendorName || "Vendor",
      participantAvatar: vendorAvatar,
      participantRole: "vendor",
    })
      .then(() => router.push("/(buyer)/message-chat" as any))
      .catch((err) => {
        Alert.alert("Message unavailable", err instanceof Error ? err.message : "Could not open the conversation.");
      });
  };

  return (
    <SafeAreaView style={styles.container} edges={[]}>
      <PageHeader title="Delivery unavailable" back="/(buyer)/cart" />

      <View style={styles.content}>
        <View style={styles.iconWrap}>
          <Ionicons name="location-outline" size={48} color="#5F6B66" />
        </View>
        <Text style={styles.title}>Delivery Unavailable</Text>
        <Text style={styles.subtitle}>Sorry, this vendor doesn't deliver to your location yet. Try a different vendor or check back later.</Text>

        <TouchableOpacity
          onPress={() => router.push({ pathname: "/(buyer)/explore", params: { view: "vendors" } } as any)}
          activeOpacity={0.85}
          style={styles.primaryButton}
        >
          <Text style={styles.primaryButtonText}>Browse Other Vendors</Text>
        </TouchableOpacity>

        <TouchableOpacity onPress={handleMessageVendor} activeOpacity={0.85} style={styles.secondaryButton}>
          <Text style={styles.secondaryButtonText}>Message Vendor</Text>
        </TouchableOpacity>

        <TouchableOpacity onPress={() => router.push("/(buyer)" as any)} activeOpacity={0.85} style={styles.tertiaryButton}>
          <Text style={styles.tertiaryButtonText}>Go Home</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F7F8F7" },
  content: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 24 },
  iconWrap: { width: 96, height: 96, borderRadius: 48, backgroundColor: "#F1F4F2", alignItems: "center", justifyContent: "center", marginBottom: 24 },
  title: { fontSize: 22, fontFamily: "Manrope-Bold", color: "#1F2A26", textAlign: "center" },
  subtitle: { fontSize: 14, fontFamily: "Outfit-Regular", color: "#5F6B66", textAlign: "center", marginTop: 10, lineHeight: 21 },
  primaryButton: { width: "100%", height: 52, borderRadius: 14, backgroundColor: "#076B51", alignItems: "center", justifyContent: "center", marginTop: 32 },
  primaryButtonText: { fontSize: 16, fontFamily: "Manrope-Bold", color: "#FFFFFF" },
  secondaryButton: { width: "100%", height: 52, borderRadius: 14, borderWidth: 1, borderColor: "#076B51", alignItems: "center", justifyContent: "center", marginTop: 12 },
  secondaryButtonText: { fontSize: 16, fontFamily: "Manrope-Bold", color: "#076B51" },
  tertiaryButton: { height: 44, alignItems: "center", justifyContent: "center", marginTop: 8 },
  tertiaryButtonText: { fontSize: 14, fontFamily: "Manrope-SemiBold", color: "#5F6B66" },
});
