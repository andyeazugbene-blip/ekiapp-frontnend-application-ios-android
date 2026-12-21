import { Ionicons } from "@expo/vector-icons";
import * as WebBrowser from "expo-web-browser";
import React, { useEffect, useState } from "react";
import { Image, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { kitchenService, money, type StoreMenuData } from "../../services/kitchenService";
import { PUBLIC_DOMAIN } from "../../utils/shareLinks";

const SHOWN = 4;

/**
 * A kitchen's meals on its store page. Shows nothing when this store sells no
 * meals. Choosing, dates and payment happen on the seller's own web page, so
 * every buyer gets the same live prices and times.
 */
export function StoreMenu({ storeSlug, onLoad }: { storeSlug: string; onLoad: (meals: number) => void }) {
  const [menu, setMenu] = useState<StoreMenuData | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setMenu(null);
    if (!storeSlug) return;
    let active = true;
    kitchenService
      .storeMenu(storeSlug)
      .then((answer) => { if (active) { setMenu(answer.menu); onLoad(answer.menu?.meals.length ?? 0); } })
      // An older server has no menus. The store works without this card.
      .catch(() => undefined);
    return () => { active = false; };
  }, [onLoad, storeSlug]);

  if (!menu) return null;

  const open = async (path: string) => {
    setError("");
    try {
      await WebBrowser.openBrowserAsync(`${PUBLIC_DOMAIN}/store/${encodeURIComponent(storeSlug)}${path}`);
    } catch {
      setError("We couldn't open the menu. Please try again.");
    }
  };

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Meals</Text>
      {menu.paused ? <Text style={styles.note}>This kitchen isn't taking new orders right now.</Text> : null}
      {menu.meals.slice(0, SHOWN).map((meal) => (
        <TouchableOpacity key={meal.id} accessibilityRole="link" activeOpacity={0.8} onPress={() => open(`/meal/${encodeURIComponent(meal.id)}`)} style={styles.row}>
          {meal.images[0] ? <Image source={{ uri: meal.images[0] }} style={styles.photo} /> : <View style={styles.photo} />}
          <View style={styles.about}>
            <Text style={styles.name} numberOfLines={2}>{meal.title}</Text>
            {meal.soldOut && !menu.paused
              ? <Text style={styles.off}>Sold out</Text>
              : <Text style={styles.price}>{meal.sizes.length > 1 ? "From " : ""}{money(meal.fromPriceInCents, menu.currency)}</Text>}
          </View>
          <Ionicons name="chevron-forward" size={18} color="#8A8F94" />
        </TouchableOpacity>
      ))}
      <TouchableOpacity accessibilityRole="link" activeOpacity={0.85} onPress={() => open("#meals")} style={styles.button}>
        <Text style={styles.buttonText}>{menu.meals.length > SHOWN ? `See all ${menu.meals.length} meals` : "Open the menu"}</Text>
      </TouchableOpacity>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: "#FFFFFF", borderRadius: 16, padding: 16, marginVertical: 14, borderWidth: 1, borderColor: "#E5EAE6" },
  title: { fontSize: 18, fontWeight: "700", color: "#111827" },
  note: { marginTop: 6, fontSize: 14, color: "#6B5200" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 72, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: "#EEF2EF" },
  photo: { width: 56, height: 56, borderRadius: 10, backgroundColor: "#EEF8EE" },
  about: { flex: 1, minWidth: 0 },
  name: { fontSize: 15, fontWeight: "600", color: "#111827" },
  price: { marginTop: 3, fontSize: 14, fontWeight: "700", color: "#076B51" },
  off: { marginTop: 3, fontSize: 13, fontWeight: "600", color: "#B42318" },
  button: { marginTop: 14, minHeight: 48, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "#076B51" },
  buttonText: { fontSize: 15, fontWeight: "700", color: "#FFFFFF" },
  error: { marginTop: 10, fontSize: 14, color: "#B42318" },
});
