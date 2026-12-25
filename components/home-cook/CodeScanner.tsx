import React, { useEffect, useState } from "react";
import { AppState, Linking, Platform, StyleSheet, Text, View } from "react-native";
import { requireOptionalNativeModule } from "expo";

import { KitchenButton } from "./KitchenRows";
import { Notice } from "./SetupUI";

type CameraModule = typeof import("expo-camera");

/**
 * An app installed before cameras were added has no camera part, and loading it
 * there would close the app. So it is looked for first, and only then loaded.
 */
export function canScanCodes(): boolean {
  if (Platform.OS === "web") return typeof navigator !== "undefined" && typeof navigator.mediaDevices?.getUserMedia === "function";
  return requireOptionalNativeModule("ExpoCamera") !== null;
}

/** A camera window that reads square codes. Each code is reported while `paused` is false. */
export function CodeScanner({ paused, label, why, onCode }: { paused: boolean; label: string; why: string; onCode: (text: string) => void }) {
  const [camera] = useState<CameraModule | null>(() => (canScanCodes() ? (require("expo-camera") as CameraModule) : null));
  if (!camera) return <Notice tone="info" title="Update Eki to scan">This version of the app can't use the camera. You can still type the code.</Notice>;
  return <Live camera={camera} paused={paused} label={label} why={why} onCode={onCode} />;
}

function Live({ camera, paused, label, why, onCode }: { camera: CameraModule; paused: boolean; label: string; why: string; onCode: (text: string) => void }) {
  const { CameraView, useCameraPermissions } = camera;
  const [permission, ask, refresh] = useCameraPermissions();
  const [broken, setBroken] = useState(false);
  // Coming back from the phone's settings, the answer may have changed.
  useEffect(() => {
    const watch = AppState.addEventListener("change", (state) => { if (state === "active") void refresh().catch(() => undefined); });
    return () => watch.remove();
  }, [refresh]);

  if (broken) return <Notice tone="bad" title="The camera didn't start">Type the code instead, or close this screen and try again.</Notice>;
  if (!permission) return <View style={styles.window} />;
  if (!permission.granted) {
    return (
      <>
        <Notice tone="info" title="Let Eki use your camera">{permission.canAskAgain ? why : `${why} The camera is off for Eki in your phone's settings.`}</Notice>
        {permission.canAskAgain ? <KitchenButton title="Turn on camera" line onPress={() => void ask().catch(() => setBroken(true))} /> : Platform.OS !== "web" ? <KitchenButton title="Open settings" line onPress={() => void Linking.openSettings().catch(() => undefined)} /> : null}
      </>
    );
  }
  return (
    <View style={styles.window} accessible accessibilityLabel={label}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        active={!paused}
        barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
        onBarcodeScanned={paused ? undefined : ({ data }) => onCode(data)}
        onMountError={() => setBroken(true)}
      />
      <View style={styles.frame} pointerEvents="none" />
      <View style={styles.strip} pointerEvents="none"><Text style={styles.text}>{label}</Text></View>
    </View>
  );
}

const styles = StyleSheet.create({
  window: { height: 340, borderRadius: 16, overflow: "hidden", backgroundColor: "#0B1F17", alignItems: "center", justifyContent: "center", marginBottom: 14 },
  frame: { width: 210, height: 210, borderRadius: 20, borderWidth: 3, borderColor: "#FFFFFF" },
  strip: { position: "absolute", left: 0, right: 0, bottom: 0, paddingVertical: 12, paddingHorizontal: 16, backgroundColor: "rgba(11,31,23,0.72)" },
  text: { color: "#FFFFFF", textAlign: "center", fontFamily: "Outfit-Medium", fontSize: 15 },
});
