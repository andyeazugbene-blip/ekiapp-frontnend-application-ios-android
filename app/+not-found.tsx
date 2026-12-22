import React from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";

/** An address the app doesn't know, such as an old link. */
export default function NotFoundScreen() {
  const router = useRouter();
  return (
    <View style={styles.screen}>
      <Ionicons name="search-outline" size={48} color="#076B51" />
      <Text style={styles.title} accessibilityRole="header">We can't find this page</Text>
      <Text style={styles.body}>The link may be old, or the page may have moved.</Text>
      <TouchableOpacity accessibilityRole="button" activeOpacity={0.86} onPress={() => router.replace("/" as never)} style={styles.button}>
        <Text style={styles.buttonText}>Go to Eki home</Text>
      </TouchableOpacity>
      <TouchableOpacity accessibilityRole="button" activeOpacity={0.8} onPress={() => router.push("/support" as never)} style={styles.link}>
        <Text style={styles.linkText}>Contact support</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: "center", justifyContent: "center", padding: 28, gap: 10, backgroundColor: "#F9F9F9" },
  title: { marginTop: 8, fontSize: 21, fontFamily: "Manrope-Bold", color: "#282828", textAlign: "center" },
  body: { fontSize: 15, lineHeight: 21, fontFamily: "Outfit-Regular", color: "#4B5157", textAlign: "center" },
  button: { minHeight: 50, marginTop: 14, paddingHorizontal: 28, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: "#076B51" },
  buttonText: { fontSize: 15, fontFamily: "Manrope-SemiBold", color: "#FFFFFF" },
  link: { minHeight: 44, justifyContent: "center" },
  linkText: { fontSize: 15, fontFamily: "Manrope-SemiBold", color: "#076B51" },
});
