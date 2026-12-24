import React, { useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Modal, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { setCodePrompter } from "../../services/api";

/** Asks for the authenticator code whenever an admin action needs one. Mounted once, around the admin screens. */
export function AdminCodePrompt() {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const answer = useRef<((value: string | null) => void) | null>(null);

  const finish = (value: string | null) => {
    answer.current?.(value);
    answer.current = null;
    setOpen(false);
    setCode("");
  };

  useEffect(() => {
    setCodePrompter(() => new Promise((resolve) => {
      answer.current?.(null);
      answer.current = resolve;
      setCode("");
      setOpen(true);
    }));
    return () => {
      setCodePrompter(null);
      answer.current?.(null);
      answer.current = null;
    };
  }, []);

  const ready = code.trim().length >= 6;
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={() => finish(null)}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.overlay}>
        <View style={styles.card} accessibilityViewIsModal>
          <Text style={styles.title}>Confirm it's you</Text>
          <Text style={styles.text}>Enter the 6-digit code from your authenticator app, or a backup code.</Text>
          <TextInput
            style={styles.input}
            value={code}
            onChangeText={setCode}
            onSubmitEditing={() => ready && finish(code.trim())}
            placeholder="Code"
            placeholderTextColor="#6F7C76"
            accessibilityLabel="Authenticator code"
            autoFocus
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
          />
          <View style={styles.actions}>
            <TouchableOpacity onPress={() => finish(null)} accessibilityRole="button" style={[styles.button, styles.cancel]}>
              <Text style={[styles.buttonText, styles.cancelText]}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => finish(code.trim())} disabled={!ready} accessibilityRole="button" accessibilityState={{ disabled: !ready }} style={[styles.button, styles.confirm, !ready && styles.off]}>
              <Text style={styles.buttonText}>Confirm</Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.42)", alignItems: "center", justifyContent: "center", padding: 20 },
  card: { width: "100%", maxWidth: 420, backgroundColor: "#FFFFFF", borderRadius: 24, padding: 20 },
  title: { fontSize: 20, fontFamily: "Manrope-Bold", color: "#1F2A26" },
  text: { fontSize: 13, fontFamily: "Outfit-Regular", color: "#5F6B66", lineHeight: 19, marginTop: 8 },
  input: { height: 50, borderRadius: 12, backgroundColor: "#F1F4F2", paddingHorizontal: 14, fontSize: 16, fontFamily: "Outfit-Regular", color: "#1F2A26", marginTop: 16 },
  actions: { flexDirection: "row", gap: 10, marginTop: 16 },
  button: { flex: 1, height: 52, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  cancel: { borderWidth: 1, borderColor: "#E2E9E5" },
  confirm: { backgroundColor: "#076B51" },
  off: { opacity: 0.4 },
  buttonText: { fontSize: 16, fontFamily: "Manrope-Bold", color: "#FFFFFF" },
  cancelText: { color: "#1F2A26" },
});
