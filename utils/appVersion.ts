import { Platform } from "react-native";
import * as Application from "expo-application";

export interface OldestBuild { ios: number; android: number }

const STORE_LINK = {
  ios: "https://apps.apple.com/app/id6776307497",
  android: "https://play.google.com/store/apps/details?id=com.ekiapp.mobile",
} as const;

/** The build the store installed. An over-the-air update never changes it. */
function installedBuild(): number | null {
  const build = Number(Application.nativeBuildVersion);
  return Number.isInteger(build) && build > 0 ? build : null;
}

/** The store to update from when Admin no longer allows this build, or null when it is fine. An unknown build is never blocked. */
export function updateNeededFrom(oldest: OldestBuild): string | null {
  if (Platform.OS !== "ios" && Platform.OS !== "android") return null;
  const build = installedBuild();
  return build !== null && build < oldest[Platform.OS] ? STORE_LINK[Platform.OS] : null;
}
