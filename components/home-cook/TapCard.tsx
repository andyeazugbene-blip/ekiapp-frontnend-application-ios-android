import React, { useState } from "react";
import { NativeModules, Platform } from "react-native";

import type { TapCardProps } from "./TapCardReader";

/**
 * An app installed before card tapping was added has no card part, and loading
 * it there would close the app. So it is looked for first, and only then loaded.
 */
export const canTapCards = (): boolean => Platform.OS !== "web" && Boolean(NativeModules.StripeTerminalReactNative);

export function TapCard(props: TapCardProps) {
  const [Reader] = useState<React.ComponentType<TapCardProps> | null>(() => (canTapCards() ? (require("./TapCardReader") as { default: React.ComponentType<TapCardProps> }).default : null));
  return Reader ? <Reader {...props} /> : null;
}
