import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";

import { RemoteImage } from "../ui/RemoteImage";
import { GREEN, LINE, MINT } from "./SheetHeader";

type Icon = React.ComponentProps<typeof Ionicons>["name"];

export interface HomeDeal {
  id: string;
  badge: string;
  icon: Icon;
  image?: string | null;
  title: string;
  /** What it costs now, and what it cost before. */
  price?: string;
  was?: string;
  body: string;
  onPress: () => void;
}

/** A flash sale, bundle or Eki offer: photo, name, price now and before. */
export function DealCard({ deal, width }: { deal: HomeDeal; width: number }) {
  return (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={[deal.badge, deal.title, deal.price, deal.was ? `was ${deal.was}` : null, deal.body].filter(Boolean).join(". ")} activeOpacity={0.85} onPress={deal.onPress} style={[styles.card, styles.deal, { width }]}>
      {deal.image ? <RemoteImage uri={deal.image} style={styles.dealImage} borderRadius={12} fallbackIcon={deal.icon} /> : <View style={[styles.dealImage, styles.tile]}><Ionicons name={deal.icon} size={28} color={GREEN} /></View>}
      <View style={styles.dealAbout}>
        <Text style={styles.badge}>{deal.badge}</Text>
        <Text style={styles.name} numberOfLines={2}>{deal.title}</Text>
        {deal.price ? (
          <View style={styles.prices}>
            <Text style={styles.price}>{deal.price}</Text>
            {deal.was ? <Text style={styles.was}>{deal.was}</Text> : null}
          </View>
        ) : null}
        {deal.body ? <Text style={styles.meta} numberOfLines={1}>{deal.body}</Text> : null}
      </View>
    </TouchableOpacity>
  );
}

function Rating({ rating, reviews }: { rating: number; reviews?: number }) {
  return (
    <View style={styles.rating}>
      <Ionicons name="star" size={13} color="#E5A100" />
      <Text style={styles.ratingText}>{`${rating.toFixed(1)} (${reviews ?? 0})`}</Text>
    </View>
  );
}

export function StoreCard({ name, about, image, rating, reviews, isNew, width, onPress }: { name: string; about: string; image?: string; rating: number; reviews?: number; isNew: boolean; width: number; onPress: () => void }) {
  return (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={[name, rating > 0 ? `rated ${rating.toFixed(1)}` : null, isNew ? "New store" : null, about].filter(Boolean).join(". ")} activeOpacity={0.85} onPress={onPress} style={[styles.card, { width }]}>
      <RemoteImage uri={image} fallbackName={name} style={styles.cover} borderRadius={12} />
      <Text style={[styles.name, styles.under]} numberOfLines={1}>{name}</Text>
      {about ? <Text style={styles.meta} numberOfLines={1}>{about}</Text> : null}
      <View style={styles.foot}>
        {rating > 0 ? <Rating rating={rating} reviews={reviews} /> : null}
        {isNew ? <Text style={styles.badge}>New store</Text> : null}
      </View>
    </TouchableOpacity>
  );
}

export function ProductCard({ name, price, image, rating, reviews, saved, width, onPress, onSave, onAdd }: { name: string; price: string; image?: string; rating: number; reviews?: number; saved: boolean; width: number; onPress: () => void; onSave: () => void; onAdd: () => void }) {
  return (
    <View style={[styles.card, { width }]}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${name}, ${price}`} activeOpacity={0.85} onPress={onPress}>
        <RemoteImage uri={image} style={styles.cover} borderRadius={12} />
        <Text style={[styles.name, styles.under]} numberOfLines={1}>{name}</Text>
        <View style={styles.priceRow}>
          <Text style={styles.price}>{price}</Text>
          {rating > 0 ? <Rating rating={rating} reviews={reviews} /> : null}
        </View>
      </TouchableOpacity>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={saved ? `Remove ${name} from favorites` : `Save ${name} to favorites`} activeOpacity={0.85} hitSlop={4} onPress={onSave} style={styles.heart}>
        <Ionicons name={saved ? "heart" : "heart-outline"} size={19} color={saved ? "#C93434" : GREEN} />
      </TouchableOpacity>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Add ${name} to cart`} activeOpacity={0.85} onPress={onAdd} style={styles.add}>
        <Text style={styles.addText}>Add to cart</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 10, borderRadius: 18, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: LINE },
  deal: { flexDirection: "row", gap: 12, alignItems: "center" },
  dealImage: { width: 92, height: 104, backgroundColor: MINT },
  tile: { borderRadius: 12, alignItems: "center", justifyContent: "center" },
  dealAbout: { flex: 1, gap: 3 },
  badge: { alignSelf: "flex-start", overflow: "hidden", paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, backgroundColor: MINT, color: GREEN, fontFamily: "Manrope-Bold", fontSize: 11, lineHeight: 16 },
  name: { color: "#1F2A26", fontFamily: "Manrope-Bold", fontSize: 15, lineHeight: 20 },
  under: { marginTop: 10 },
  prices: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", gap: 6 },
  priceRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 4, marginTop: 2 },
  price: { color: GREEN, fontFamily: "Manrope-Bold", fontSize: 17, lineHeight: 23 },
  was: { color: "#5F6B66", fontFamily: "Outfit-Regular", fontSize: 13, textDecorationLine: "line-through" },
  meta: { color: "#5F6B66", fontFamily: "Outfit-Regular", fontSize: 13, lineHeight: 18 },
  cover: { width: "100%", height: 116, backgroundColor: MINT },
  foot: { minHeight: 20, flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, marginTop: 6 },
  rating: { flexDirection: "row", alignItems: "center", gap: 4 },
  ratingText: { color: "#1F2A26", fontFamily: "Manrope-SemiBold", fontSize: 12 },
  heart: { position: "absolute", top: 14, right: 14, width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center", backgroundColor: "#FFFFFF" },
  add: { minHeight: 44, marginTop: 10, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: GREEN },
  addText: { color: "#FFFFFF", fontFamily: "Manrope-Bold", fontSize: 14 },
});
