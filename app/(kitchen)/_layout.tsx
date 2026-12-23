import { Stack } from "expo-router";

/** A cook's own tools. Sellers who only have Foodstuffs never get a link here. */
export default function KitchenLayout() {
  return <Stack screenOptions={{ headerShown: false, animation: "slide_from_right" }} />;
}
