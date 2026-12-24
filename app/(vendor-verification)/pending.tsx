import React, { useCallback, useEffect, useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator, Alert, Linking } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useReturnToApp } from "../../hooks/useReturnToApp";
import { vendorService, type VendorIdentityStatus } from "../../services/vendorService";
import { useAuthStore } from "../../stores/authStore";

const POLL_MS = 8000;

export default function VerificationPendingScreen() {
  const router = useRouter();
  const [retrying, setRetrying] = useState(false);
  const [step, setStep] = useState<VendorIdentityStatus["step"] | null>(null);

  // Stripe finishes in the browser, so check on return and while waiting.
  const check = useCallback(async () => {
    const status = await vendorService.getStripeVerificationStatus().catch(() => null);
    if (!status) return;
    setStep(status.step);
    if (status.step === "verified") {
      void useAuthStore.getState().checkAuth().catch(() => null);
      router.replace("/(vendor-verification)/approved" as any);
    } else if (status.step === "needs_input") {
      router.replace("/(vendor-verification)/rejected" as any);
    }
  }, [router]);

  useFocusEffect(useCallback(() => { void check(); }, [check]));
  useReturnToApp(() => void check());
  useEffect(() => {
    if (step !== "processing") return;
    const timer = setInterval(() => void check(), POLL_MS);
    return () => clearInterval(timer);
  }, [step, check]);

  const processing = step === "processing";

  const onVerifyAgain = async () => {
    if (retrying) return;
    setRetrying(true);
    try {
      const session = await vendorService.createStripeVerificationSession();
      await Linking.openURL(session.url);
    } catch (err: any) {
      Alert.alert("Verification Error", err?.message ?? "Could not start verification. Please try again.");
    } finally {
      setRetrying(false);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      {/* green dashboard peek */}
      <View style={styles.dashboardPeek}>
        <Text style={styles.peekTitle}>Get your first order</Text>
        <Text style={styles.peekSub}>Complete the steps below to start selling</Text>
      </View>

      <View style={styles.cardWrap}>
        <View style={styles.card}>
          <View style={styles.iconSquare}>
            <Ionicons name="time-outline" size={30} color="#076B51" />
          </View>

          <Text style={styles.title}>{processing ? "Stripe Is Checking Your ID" : "Finish Your Identity Check"}</Text>
          <Text style={styles.body}>
            {processing
              ? "This usually takes a few minutes. You can leave this screen; we'll tell you when it's done."
              : "Complete the check in the Stripe page that opened, then come back here. If you closed it, you can carry on below."}
          </Text>

          {processing ? null : <TouchableOpacity
            style={[styles.primaryButton, retrying && { opacity: 0.55 }]}
            onPress={onVerifyAgain}
            activeOpacity={0.8}
            disabled={retrying}
          >
            {retrying ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.primaryButtonText}>Continue Identity Check</Text>
            )}
          </TouchableOpacity>}

          <TouchableOpacity
            style={styles.secondaryButton}
            onPress={() => router.replace("/(vendor)" as any)}
            activeOpacity={0.8}
          >
            <Text style={styles.secondaryButtonText}>Go to Dashboard</Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close"
          style={styles.closeButton}
          onPress={() => router.replace("/(vendor)" as any)}
          activeOpacity={0.8}
        >
          <Ionicons name="close" size={20} color="#282828" />
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#EBEBEB" },
  dashboardPeek: {
    backgroundColor: "#076B51",
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 28,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
  },
  peekTitle: { fontSize: 22, fontFamily: "Manrope-Bold", color: "#FFFFFF" },
  peekSub: { fontSize: 13, fontFamily: "Outfit-Regular", color: "rgba(255,255,255,0.75)", marginTop: 4 },
  cardWrap: {
    flex: 1,
    paddingHorizontal: 24,
    justifyContent: "center",
    alignItems: "center",
  },
  card: {
    width: "100%",
    backgroundColor: "#FFFFFF",
    borderRadius: 28,
    padding: 28,
    alignItems: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.08,
    shadowRadius: 24,
    elevation: 6,
  },
  iconSquare: {
    width: 64,
    height: 64,
    borderRadius: 18,
    backgroundColor: "#E8F4ED",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 20,
  },
  title: {
    fontSize: 20,
    fontFamily: "Manrope-Bold",
    color: "#1A1A1A",
    textAlign: "center",
    marginBottom: 10,
  },
  body: {
    fontSize: 14,
    fontFamily: "Outfit-Regular",
    color: "#6F7478",
    textAlign: "center",
    lineHeight: 22,
    marginBottom: 28,
  },
  primaryButton: {
    width: "100%",
    height: 52,
    borderRadius: 14,
    backgroundColor: "#076B51",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 12,
  },
  primaryButtonText: {
    fontSize: 15,
    fontFamily: "Manrope-SemiBold",
    color: "#FFFFFF",
  },
  secondaryButton: {
    width: "100%",
    height: 52,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: "#076B51",
    alignItems: "center",
    justifyContent: "center",
  },
  secondaryButtonText: {
    fontSize: 15,
    fontFamily: "Manrope-SemiBold",
    color: "#076B51",
  },
  closeButton: {
    marginTop: 20,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
});
