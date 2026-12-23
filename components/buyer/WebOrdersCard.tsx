import React, { useCallback, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { orderService } from "../../services/orderService";
import { useAuthStore } from "../../stores/authStore";

/**
 * Orders placed on the website with this account's email, before the account
 * proved the email is theirs. They join My Orders once the emailed code is in.
 */
export function WebOrdersCard({ onLinked }: { onLinked: () => void }) {
  const email = useAuthStore((s) => s.user?.email);
  const [waiting, setWaiting] = useState(0);
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useFocusEffect(
    useCallback(() => {
      let active = true;
      orderService
        .countWebOrdersWaiting()
        .then((count) => { if (active) setWaiting(count); })
        .catch(() => undefined);
      return () => { active = false; };
    }, []),
  );

  if (waiting === 0) return null;

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  };
  const send = () => run(async () => {
    await orderService.sendWebOrdersCode();
    setCode("");
    setCodeSent(true);
  });
  const confirm = () => run(async () => {
    await orderService.confirmWebOrders(code);
    setWaiting(0);
    onLinked();
  });

  const ready = !codeSent || code.length === 6;
  return (
    <View style={styles.card}>
      <Text style={styles.title}>{waiting === 1 ? "1 web order used your email" : `${waiting} web orders used your email`}</Text>
      <Text style={styles.body}>
        {codeSent ? `Enter the 6-digit code we sent to ${email}.` : "Check it's you and we'll add it to My Orders."}
      </Text>
      {codeSent ? (
        <TextInput
          value={code}
          onChangeText={(text) => setCode(text.replace(/\D/g, "").slice(0, 6))}
          placeholder="6-digit code"
          placeholderTextColor="#6B7280"
          accessibilityLabel="6-digit code"
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="one-time-code"
          style={styles.input}
        />
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <TouchableOpacity
        onPress={codeSent ? confirm : send}
        disabled={busy || !ready}
        activeOpacity={0.86}
        accessibilityRole="button"
        style={[styles.button, (busy || !ready) && styles.buttonOff]}
      >
        {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.buttonText}>{codeSent ? "Add to My Orders" : "Email me a code"}</Text>}
      </TouchableOpacity>
      {codeSent ? (
        <TouchableOpacity onPress={send} disabled={busy} accessibilityRole="button" style={styles.resend}>
          <Text style={styles.resendText}>Send a new code</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: "#FFFFFF", borderRadius: 24, padding: 20, marginBottom: 16 },
  title: { fontSize: 16, fontFamily: "Manrope-Bold", color: "#282828" },
  body: { fontSize: 14, lineHeight: 20, fontFamily: "Outfit-Regular", color: "#5E6965", marginTop: 4 },
  input: { marginTop: 14, height: 50, borderRadius: 12, borderWidth: 1, borderColor: "#C9D3CF", paddingHorizontal: 14, fontSize: 18, fontFamily: "Manrope-SemiBold", color: "#282828" },
  error: { marginTop: 10, fontSize: 13, fontFamily: "Outfit-Regular", color: "#B42318" },
  button: { marginTop: 14, height: 48, borderRadius: 12, backgroundColor: "#076B51", alignItems: "center", justifyContent: "center" },
  buttonOff: { opacity: 0.55 },
  buttonText: { fontSize: 15, fontFamily: "Manrope-SemiBold", color: "#FFFFFF" },
  resend: { minHeight: 44, alignItems: "center", justifyContent: "center" },
  resendText: { fontSize: 14, fontFamily: "Manrope-SemiBold", color: "#076B51" },
});
