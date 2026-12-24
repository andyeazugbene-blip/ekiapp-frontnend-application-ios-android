import { Ionicons } from "@expo/vector-icons";
import * as WebBrowser from "expo-web-browser";
import React, { useEffect, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { demandService } from "../../services/demandService";
import { kitchenService, money, shortDay, type PublicStall, type PublicTogether, type StoreMenuData } from "../../services/kitchenService";
import { PUBLIC_DOMAIN } from "../../utils/shareLinks";
import { webOrderService } from "../../services/webOrderService";
import { useAuthStore } from "../../stores/authStore";
import { SmallImage } from "../ui/SmallImage";

const SHOWN = 4;

/**
 * A kitchen's meals on its store page. Shows nothing when this store sells no
 * meals. Choosing, dates and payment happen on the seller's own web page, so
 * every buyer gets the same live prices and times.
 */
export function StoreMenu({ storeSlug, onLoad }: { storeSlug: string; onLoad: (meals: number) => void }) {
  const [menu, setMenu] = useState<StoreMenuData | null>(null);
  const [stalls, setStalls] = useState<PublicStall[]>([]);
  const [together, setTogether] = useState<PublicTogether[]>([]);
  const [error, setError] = useState("");
  const [waiting, setWaiting] = useState<Record<string, "busy" | "on">>({});

  useEffect(() => {
    setMenu(null);
    setStalls([]);
    setTogether([]);
    if (!storeSlug) return;
    let active = true;
    kitchenService
      .storeMenu(storeSlug)
      .then((answer) => { if (active) { setMenu(answer.menu); setStalls(answer.stalls ?? []); setTogether(answer.together ?? []); onLoad(answer.menu?.meals.length ?? 0); } })
      // An older server has no menus. The store works without this card.
      .catch(() => undefined);
    return () => { active = false; };
  }, [onLoad, storeSlug]);

  if (!menu && stalls.length + together.length === 0) return null;

  const open = async (path: string) => {
    setError("");
    try {
      // A signed-in buyer's order there counts as placed in the app, so the app
      // welcome offer can apply. The pass rides in the fragment, which browsers never send.
      const pass = useAuthStore.getState().isAuthenticated ? await webOrderService.handoff().then((answer) => answer.token).catch(() => "") : "";
      await WebBrowser.openBrowserAsync(`${PUBLIC_DOMAIN}/store/${encodeURIComponent(storeSlug)}${path}${pass ? `${path.includes("#") ? "&" : "#"}app=${encodeURIComponent(pass)}` : ""}`);
    } catch {
      setError("We couldn't open the menu. Please try again.");
    }
  };

  // Signed-in buyers get one email when the meal is back. Anyone else confirms an email on the meal's web page.
  const tellMe = async (mealId: string) => {
    setError("");
    setWaiting((now) => ({ ...now, [mealId]: "busy" }));
    try {
      await demandService.joinMealAlert(mealId);
      setWaiting((now) => ({ ...now, [mealId]: "on" }));
    } catch (err) {
      setWaiting((now) => { const next = { ...now }; delete next[mealId]; return next; });
      const code = (err as { code?: string; status?: number })?.code;
      if (code === "AVAILABLE_NOW") { setError("Good news: it's back. Open the meal to order."); return; }
      await open(`/meal/${encodeURIComponent(mealId)}`);
    }
  };

  return (
    <View style={styles.card}>
      {menu ? (
        <>
          <Text style={styles.title}>Meals</Text>
          {menu.kitchen?.registered ? <Text style={styles.trust}>Registered food business</Text> : null}
          {menu.kitchen?.ratingUrl ? <Text accessibilityRole="link" onPress={() => void WebBrowser.openBrowserAsync(menu.kitchen!.ratingUrl!).catch(() => undefined)} style={[styles.trust, styles.link]}>See our food hygiene rating</Text> : null}
          {menu.paused ? <Text style={styles.note}>This kitchen isn't taking new orders right now.</Text> : null}
          {!menu.paused && menu.earlyAccess ? <Text style={styles.note}>{`A new cooking day opens to everyone ${menu.earlyAccess.opensAtText}. Follow this kitchen to order now.`}</Text> : null}
          {menu.meals.slice(0, SHOWN).map((meal) => (
            <TouchableOpacity key={meal.id} accessibilityRole="link" activeOpacity={0.8} onPress={() => open(`/meal/${encodeURIComponent(meal.id)}`)} style={styles.row}>
              {meal.images[0] ? <SmallImage uri={meal.images[0]} style={styles.photo} /> : <View style={styles.photo} />}
              <View style={styles.about}>
                <Text style={styles.name} numberOfLines={2}>{meal.title}</Text>
                {meal.soldOut && !menu.paused
                  ? <Text style={styles.off}>Sold out</Text>
                  : <Text style={styles.price}>{meal.sizes.length > 1 ? "From " : ""}{money(meal.fromPriceInCents, menu.currency)}</Text>}
                {meal.soldOut && !menu.paused ? (
                  waiting[meal.id] === "on"
                    ? <Text style={styles.waiting}>We'll email you once when it's back</Text>
                    : <TouchableOpacity accessibilityRole="button" disabled={waiting[meal.id] === "busy"} onPress={() => void tellMe(meal.id)} style={styles.tell}>
                        <Text style={styles.tellText}>{waiting[meal.id] === "busy" ? "One moment..." : "Join waitlist"}</Text>
                      </TouchableOpacity>
                ) : null}
              </View>
              <Ionicons name="chevron-forward" size={18} color="#5F6B66" />
            </TouchableOpacity>
          ))}
          <TouchableOpacity accessibilityRole="link" activeOpacity={0.85} onPress={() => open("#meals")} style={styles.button}>
            <Text style={styles.buttonText}>{menu.meals.length > SHOWN ? `See all ${menu.meals.length} meals` : "Open the menu"}</Text>
          </TouchableOpacity>
          {(menu.boxes ?? []).length > 0 ? <Text style={[styles.title, styles.next]}>Regular meal boxes</Text> : null}
          {(menu.boxes ?? []).map((box) => (
            <TouchableOpacity key={box.id} accessibilityRole="link" activeOpacity={0.8} onPress={() => open(`/box/${encodeURIComponent(box.id)}`)} style={styles.row}>
              <View style={styles.about}>
                <Text style={styles.name} numberOfLines={2}>{box.title}</Text>
                <Text style={styles.price}>{`${money(box.priceInCents, box.currency)} ${box.every}`}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#5F6B66" />
            </TouchableOpacity>
          ))}
        </>
      ) : null}
      {together.length > 0 ? <Text style={[styles.title, menu && styles.next]}>Cooking together</Text> : null}
      {together.map((day) => (
        <TouchableOpacity key={day.id} accessibilityRole="link" activeOpacity={0.8} onPress={() => void WebBrowser.openBrowserAsync(`${PUBLIC_DOMAIN}/together/${encodeURIComponent(day.id)}`).catch(() => setError("We couldn't open this. Please try again."))} style={styles.row}>
          <View style={styles.about}>
            <Text style={styles.name} numberOfLines={2}>{`With ${day.with}`}</Text>
            <Text style={styles.price}>{shortDay(day.date)}</Text>
            <Text style={styles.plain}>Two menus, one payment</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#5F6B66" />
        </TouchableOpacity>
      ))}
      {stalls.length > 0 ? <Text style={[styles.title, (menu || together.length > 0) && styles.next]}>Find us at</Text> : null}
      {stalls.map((stall) => (
        <TouchableOpacity key={stall.id} accessibilityRole="link" activeOpacity={0.8} onPress={() => void WebBrowser.openBrowserAsync(`${PUBLIC_DOMAIN}/stall/${encodeURIComponent(stall.id)}`).catch(() => setError("We couldn't open this. Please try again."))} style={styles.row}>
          <View style={styles.about}>
            <Text style={styles.name} numberOfLines={2}>{stall.name}</Text>
            <Text style={styles.price}>{`${shortDay(stall.date)}, ${stall.from} to ${stall.to}`}</Text>
            <Text style={styles.plain}>{stall.phase === "PREORDER" ? "Pre-order and skip the queue" : stall.phase === "OPEN" ? "Open now. Order from your phone" : "See what they're selling"}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#5F6B66" />
        </TouchableOpacity>
      ))}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: "#FFFFFF", borderRadius: 16, padding: 16, marginVertical: 14, borderWidth: 1, borderColor: "#E2E9E5" },
  title: { fontSize: 18, fontFamily: "Manrope-Bold", color: "#1F2A26" },
  next: { marginTop: 18 },
  note: { marginTop: 6, fontSize: 14, fontFamily: "Outfit-Regular", color: "#8A5A00" },
  trust: { marginTop: 6, fontSize: 14, fontFamily: "Manrope-SemiBold", color: "#076B51" },
  link: { textDecorationLine: "underline", paddingVertical: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 72, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: "#E2E9E5" },
  photo: { width: 56, height: 56, borderRadius: 10, backgroundColor: "#EEF8EE" },
  about: { flex: 1, minWidth: 0 },
  name: { fontSize: 15, fontFamily: "Manrope-SemiBold", color: "#1F2A26" },
  price: { marginTop: 3, fontSize: 14, fontFamily: "Manrope-Bold", color: "#076B51" },
  plain: { marginTop: 3, fontSize: 13, fontFamily: "Outfit-Regular", color: "#5F6B66" },
  off: { marginTop: 3, fontSize: 13, fontFamily: "Manrope-SemiBold", color: "#B42318" },
  button: { marginTop: 14, minHeight: 52, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: "#076B51" },
  buttonText: { fontSize: 16, fontFamily: "Manrope-Bold", color: "#FFFFFF" },
  error: { marginTop: 10, fontSize: 14, fontFamily: "Outfit-Regular", color: "#B42318" },
  tell: { alignSelf: "flex-start", marginTop: 6, minHeight: 36, paddingHorizontal: 12, borderRadius: 18, borderWidth: 1, borderColor: "#076B51", justifyContent: "center" },
  tellText: { fontSize: 13, fontFamily: "Manrope-Bold", color: "#076B51" },
  waiting: { marginTop: 6, fontSize: 13, fontFamily: "Manrope-SemiBold", color: "#076B51" },
});
