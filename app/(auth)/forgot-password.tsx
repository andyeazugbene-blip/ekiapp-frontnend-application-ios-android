import React, { useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { Input } from "../../components/ui/Input";
import { Button } from "../../components/ui/Button";
import { authService } from "../../services/authService";
import { BackButton } from "../../components/shared/BackButton";

type ScreenState = "idle" | "loading" | "success" | "error";

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const { role, email: knownEmail } = useLocalSearchParams<{ role?: string; email?: string }>();
  const [email, setEmail] = useState(knownEmail ?? "");
  const [emailError, setEmailError] = useState("");
  const [screenState, setScreenState] = useState<ScreenState>("idle");
  const [apiError, setApiError] = useState("");

  const submit = async () => {
    if (!email.trim()) {
      setEmailError("Email is required");
      return;
    }
    setScreenState("loading");
    setApiError("");
    try {
      await authService.forgotPassword(email.trim().toLowerCase());
      setScreenState("success");
    } catch (err) {
      setApiError(err instanceof Error && err.message ? err.message : "Something went wrong. Please try again.");
      setScreenState("error");
    }
  };

  return (
    <View style={styles.page}>
      <SafeAreaView edges={["top"]} style={styles.heroSafe}>
        <View style={styles.hero}>
          <BackButton fallback="/(auth)/login" style={{ marginBottom: 16 }} />
          <View style={styles.heroPill}>
            <Text style={styles.heroPillText}>Secure reset</Text>
          </View>
          <Text style={styles.heroTitle}>Reset your password</Text>
          <Text style={styles.heroBody}>Enter your account email and we will send a secure reset link.</Text>
        </View>
      </SafeAreaView>

      <ScrollView contentContainerStyle={styles.content}>
        {screenState === "success" ? (
          <View style={styles.panelSuccess}>
            <View style={styles.successIconWrap}>
              <Ionicons name="checkmark-circle" size={40} color="#076B51" />
            </View>
            <Text style={styles.successTitle}>Check your inbox</Text>
            <Text style={styles.successBody}>If {email.trim().toLowerCase()} has an Eki account, a link to choose a new password is on its way. It works for one hour. Look in your spam folder too.</Text>
            <TouchableOpacity onPress={() => setScreenState("idle")} activeOpacity={0.86} style={styles.successLinkWrap}>
              <Text style={styles.successLink}>Send again or use another email</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.panel}>
            <Text style={styles.panelTitle}>Forgot password?</Text>
            <Text style={styles.panelCaption}>We will send a secure reset link so you can get back in quickly.</Text>
            {apiError ? <Text style={styles.errorText}>{apiError}</Text> : null}
            <Input label="Email address" placeholder="you@example.com" keyboardType="email-address" autoCapitalize="none" value={email} onChangeText={(value) => { setEmail(value); setEmailError(""); setApiError(""); }} error={emailError} />
            <View style={{ marginTop: 8 }}>
              <Button title={screenState === "loading" ? "Sending..." : "Send Reset Link"} fullWidth loading={screenState === "loading"} onPress={submit} />
            </View>
          </View>
        )}

        <TouchableOpacity onPress={() => router.push({ pathname: "/(auth)/login", params: { role } })} activeOpacity={0.86} style={styles.footerLinkWrap}>
          {screenState === "loading" ? <ActivityIndicator size="small" color="#076B51" /> : <Text style={styles.footerLink}>Back to Sign In</Text>}
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#F7F8F7" },
  heroSafe: { backgroundColor: "#076B51" },
  hero: {
    backgroundColor: "#076B51",
    paddingHorizontal: 24,
    paddingTop: 10,
    paddingBottom: 28,
    borderBottomLeftRadius: 30,
    borderBottomRightRadius: 30,
  },
  heroPill: {
    alignSelf: "flex-start",
    minHeight: 30,
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.12)",
    paddingHorizontal: 12,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  heroPillText: { color: "#FFFFFF", fontSize: 11, fontFamily: "Manrope-Bold" },
  heroTitle: { color: "#FFFFFF", fontSize: 30, lineHeight: 36, fontFamily: "Manrope-Bold" },
  heroBody: { color: "rgba(255,255,255,0.72)", fontSize: 13, fontFamily: "Outfit-Regular", lineHeight: 19, marginTop: 10 },
  content: { paddingHorizontal: 20, paddingTop: 22, paddingBottom: 40 },
  panel: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 22,
    shadowColor: "#282828",
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.08,
    shadowRadius: 20,
    elevation: 6,
  },
  panelSuccess: {
    backgroundColor: "#FFFFFF",
    borderRadius: 20,
    padding: 26,
    alignItems: "center",
    shadowColor: "#282828",
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.08,
    shadowRadius: 20,
    elevation: 6,
  },
  panelTitle: { color: "#1F2A26", fontSize: 22, fontFamily: "Manrope-Bold" },
  panelCaption: { color: "#5F6B66", fontSize: 12, lineHeight: 17, fontFamily: "Manrope-SemiBold", marginTop: 6, marginBottom: 14 },
  errorText: { color: "#B42318", fontSize: 13, fontFamily: "Outfit-Regular", marginBottom: 12 },
  successIconWrap: {
    width: 74,
    height: 74,
    borderRadius: 24,
    backgroundColor: "#E7F4EE",
    alignItems: "center",
    justifyContent: "center",
  },
  successTitle: { color: "#1F2A26", fontSize: 24, fontFamily: "Manrope-Bold", marginTop: 18 },
  successBody: { color: "#5F6B66", fontSize: 13, fontFamily: "Outfit-Regular", textAlign: "center", lineHeight: 20, marginTop: 10 },
  successLinkWrap: { marginTop: 16 },
  successLink: { color: "#076B51", fontSize: 13, fontFamily: "Manrope-Bold" },
  footerLinkWrap: { marginTop: 18, alignItems: "center" },
  footerLink: { color: "#076B51", fontSize: 13, fontFamily: "Manrope-Bold" },
});
