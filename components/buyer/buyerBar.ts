import type { Tabs } from "expo-router";
import type { ComponentProps } from "react";
import { useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { TAB_BAR_GAP, TAB_BAR_HEIGHT } from "../layout/tabBarConstants";
import { GREEN, LINE, MINT } from "./SheetHeader";

type BarOptions = Extract<NonNullable<ComponentProps<typeof Tabs>["screenOptions"]>, { headerShown?: boolean }>;

/** The buyer's bottom bar: the same in the shop and in "Your kitchens". Figma: white, flat and full width. */
export function useBuyerBar(): BarOptions {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const under = Math.max(insets.bottom, TAB_BAR_GAP);
  return {
    headerShown: false,
    tabBarActiveTintColor: GREEN,
    tabBarInactiveTintColor: "#5F6B66",
    tabBarStyle: {
      position: "absolute",
      left: 0,
      right: 0,
      bottom: 0,
      height: TAB_BAR_HEIGHT + under,
      paddingTop: 6,
      paddingBottom: under,
      paddingHorizontal: 8,
      backgroundColor: "#FFFFFF",
      borderTopWidth: 1,
      borderTopColor: LINE,
      elevation: 0,
    },
    tabBarActiveBackgroundColor: MINT,
    tabBarItemStyle: { marginHorizontal: 2, borderRadius: 16, overflow: "hidden" },
    // "Messages" and "Community" would be cut off on the narrowest phones.
    tabBarLabelStyle: { marginHorizontal: 0, marginTop: 0, fontSize: width < 360 ? 9 : 10, lineHeight: 13, fontFamily: "Manrope-Bold" },
  };
}
