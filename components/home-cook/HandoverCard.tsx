import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import type { MealLineDetail, OrderHandover, OrderLine } from "../../types/order";

/** When and where a meal order is handed over. The same words for the cook and the buyer. */
export function HandoverCard({ handover }: { handover: OrderHandover }) {
  const collecting = handover.kind === "COLLECTION";
  return (
    <View style={styles.box}>
      <Ionicons name={collecting ? "storefront-outline" : handover.kind === "COURIER" ? "cube-outline" : "bicycle-outline"} size={22} color="#076B51" />
      <View style={styles.flex}>
        <Text style={styles.label}>{handover.label}</Text>
        <Text style={styles.when}>{handover.when}</Text>
        {handover.group ? <Text style={styles.text}>{`Part of ${handover.group}`}</Text> : null}
        {handover.place ? <Text style={styles.place}>{handover.place}</Text> : null}
        {handover.address ? <Text style={styles.text}>{handover.address}</Text> : null}
        {handover.note ? <Text style={styles.text}>{handover.note}</Text> : null}
      </View>
    </View>
  );
}

/** Under a meal: what the buyer wrote and the allergens agreed when they ordered. */
export function MealLineNotes({ meal }: { meal: MealLineDetail }) {
  return (
    <View style={styles.notes}>
      {meal.note ? <Text style={styles.note}>{`Note for the cook: ${meal.note}`}</Text> : null}
      <Text style={styles.text}>{meal.allergens.length > 0 ? `Contains ${meal.allergens.join(", ")}` : "No listed allergens"}</Text>
      {meal.mayContain.length > 0 ? <Text style={styles.text}>{`May contain ${meal.mayContain.join(", ")}`}</Text> : null}
    </View>
  );
}

/** What to pack for a kit, for the whole line. */
export function KitLineNotes({ kit, quantity }: { kit: NonNullable<OrderLine["kit"]>; quantity: number }) {
  return (
    <View style={styles.notes}>
      {kit.map((part, index) => <Text key={index} style={styles.text}>{`${part.quantity * quantity} × ${part.title}${part.size ? `, ${part.size}` : ""}`}</Text>)}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  box: { flexDirection: "row", gap: 12, padding: 16, borderRadius: 16, backgroundColor: "#EAF6F2" },
  label: { color: "#076B51", fontFamily: "Manrope-Bold", fontSize: 14 },
  when: { color: "#282828", fontFamily: "Manrope-SemiBold", fontSize: 15, lineHeight: 22, marginTop: 2 },
  place: { color: "#282828", fontFamily: "Outfit-Medium", fontSize: 14, lineHeight: 20, marginTop: 2 },
  text: { color: "#4B5157", fontFamily: "Outfit-Regular", fontSize: 13, lineHeight: 19, marginTop: 2 },
  notes: { marginTop: 4 },
  note: { color: "#6B5200", fontFamily: "Outfit-Medium", fontSize: 13, lineHeight: 19 },
});
