import React from "react";
import { StyleSheet, Text, View } from "react-native";

/** A store's message as the buyer reads it. Used for the seller's preview and on the buyer's own screen. */
export function MessageCard({ from, title, message, fact, codeLine, button }: { from: string; title: string; message: string; fact: string | null; codeLine: string | null; button?: string }) {
  return (
    <View style={styles.card}>
      <Text style={styles.from}>{from}</Text>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.text}>{message}</Text>
      {fact ? <Text style={styles.fact}>{fact}</Text> : null}
      {codeLine ? <Text style={styles.fact}>{codeLine}</Text> : null}
      {button ? <View style={styles.button}><Text style={styles.buttonText}>{button}</Text></View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: "#FFFFFF", borderRadius: 16, borderWidth: 1, borderColor: "#ECECEC", padding: 16, gap: 8 },
  from: { color: "#687076", fontFamily: "Outfit-Medium", fontSize: 13 },
  title: { color: "#151E1B", fontFamily: "Manrope-Bold", fontSize: 18, lineHeight: 24 },
  text: { color: "#282828", fontFamily: "Outfit-Regular", fontSize: 15, lineHeight: 22 },
  fact: { color: "#076B51", fontFamily: "Outfit-Medium", fontSize: 14, lineHeight: 20 },
  button: { alignSelf: "flex-start", backgroundColor: "#E4F1EC", borderRadius: 12, paddingHorizontal: 16, paddingVertical: 10, marginTop: 4 },
  buttonText: { color: "#076B51", fontFamily: "Manrope-Bold", fontSize: 14 },
});
