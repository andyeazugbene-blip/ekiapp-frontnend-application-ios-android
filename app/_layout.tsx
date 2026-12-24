import React, { useEffect } from "react";
import { Stack } from "expo-router";
import { useFonts } from "expo-font";
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from "@expo-google-fonts/inter";
import { StatusBar } from "expo-status-bar";
import { ActivityIndicator, Alert, Platform, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import * as Notifications from "expo-notifications";
import * as Updates from "expo-updates";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { StripeProvider } from "../components/providers/StripeProvider";
import { useAuthStore } from "../stores/authStore";
import { downloadUpdate, isRestarting } from "../utils/appUpdate";
import { notificationRoute } from "../utils/notificationRoute";
import { pushTokenService } from "../services/notificationService";
import { initMonitoring, wrapRootComponent } from "../services/monitoring";
import "../global.css";

// Initialized at module load, not inside an effect: the crash this was
// wired up to diagnose is thrown within ~4s of process launch, before the
// first effect would even run. Sentry must be live before then to catch it.
initMonitoring();

// Must be set before any notification arrives — runs at module init
Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    // Show banner, play sound, update badge on both iOS and Android
    // when the app is in the foreground.
    const data = notification.request.content.data;
    if (__DEV__) {
      console.log("[Push] Foreground notification received:", {
        title: notification.request.content.title,
        body: notification.request.content.body,
        data,
      });
    }
    return {
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
      shouldShowBanner: true,
      shouldShowList: true,
    };
  },
});

function RootLayout() {
  const [fontsLoaded] = useFonts({
    "JosefinSans-Bold": require("../assets/fonts/JosefinSans-Bold.ttf"),
    "JosefinSans-Medium": require("../assets/fonts/JosefinSans-Medium.ttf"),
    "JosefinSans-Regular": require("../assets/fonts/JosefinSans-Regular.ttf"),
    "JosefinSans-SemiBold": require("../assets/fonts/JosefinSans-SemiBold.ttf"),
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    "Manrope-Bold": require("../assets/fonts/Manrope-Bold.ttf"),
    "Manrope-ExtraBold": require("../assets/fonts/Manrope-ExtraBold.ttf"),
    "Manrope-Medium": require("../assets/fonts/Manrope-Medium.ttf"),
    "Manrope-Regular": require("../assets/fonts/Manrope-Regular.ttf"),
    "Manrope-SemiBold": require("../assets/fonts/Manrope-SemiBold.ttf"),
    "Outfit-Light": require("../assets/fonts/Outfit-Light.ttf"),
    "Outfit-Medium": require("../assets/fonts/Outfit-Medium.ttf"),
    "Outfit-Regular": require("../assets/fonts/Outfit-Regular.ttf"),
  });

  useEffect(() => {
    useAuthStore.getState().checkAuth().catch(() => {});
  }, []);

  // REVERTED (previous version called Updates.reloadAsync() here too —
  // that was a real regression, not a theoretical one: the background
  // check+fetch can resolve several seconds after launch, with NO way to
  // know whether the user has since started doing something (like
  // logging in). reloadAsync() tears down the entire JS runtime
  // immediately and unconditionally the moment it resolves — mid-login,
  // that reads as "the app kicks me out and I can't sign in", exactly
  // what got reported. Pre-fetching in the background is still safe and
  // still helps (the update is ready sooner), but APPLYING it stays on
  // the normal, safe trigger: the next time the user actually chooses to
  // close and reopen the app, never a surprise mid-session teardown.
  // Root cause of the reported crash found 19 Oct 2026 from a real device
  // .ips: it's expo-updates' own built-in native "Error Recovery" feature
  // (EXUpdatesErrorRecovery), not this effect. That mechanism intercepts
  // ANY fatal JS error thrown within ~10s of launch, independently checks
  // for a fix-forward OTA update, and — per Expo's own docs — deliberately
  // RE-THROWS the original error and crashes if no fix arrives in time.
  // The crashing thread was literally named "expo.controller.
  // errorRecoveryQueue", confirming this. Expo's documented mitigation is
  // "make sure the app checks for updates right after launch" — the exact
  // opposite of disabling this effect, so it stays on. The real unresolved
  // problem is whatever fatal JS error is being thrown during early launch
  // in the first place; this effect was never it.
  useEffect(() => {
    void downloadUpdate().then((ready) => {
      // A new install restarts by itself before its first screen (app/index.tsx).
      if (!ready || isRestarting()) return;
      // A downloaded update otherwise only applies after a full close and
      // reopen, which testers don't know to do. Ask rather than reload, so
      // nobody is thrown out mid-login (see the note above).
      Alert.alert(
        "Update ready",
        "A new version of Eki has been downloaded. Restart now to use it?",
        [
          { text: "Later", style: "cancel" },
          { text: "Restart", onPress: () => void Updates.reloadAsync().catch(() => {}) },
        ],
      );
    });
  }, []);

  // Create notification channels (Android) and categories (iOS).
  // Must be done before any notification is received.
  useEffect(() => {
    if (Platform.OS === "android") {
      Notifications.setNotificationChannelAsync("default", {
        name: "General",
        importance: Notifications.AndroidImportance?.HIGH ?? 4,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: "#076B51",
      }).catch(() => {});
      Notifications.setNotificationChannelAsync("orders", {
        name: "Orders",
        importance: Notifications.AndroidImportance?.HIGH ?? 4,
      }).catch(() => {});
      Notifications.setNotificationChannelAsync("payouts", {
        name: "Payouts",
        importance: Notifications.AndroidImportance?.HIGH ?? 4,
      }).catch(() => {});
      Notifications.setNotificationChannelAsync("messages", {
        name: "Messages",
        importance: Notifications.AndroidImportance?.HIGH ?? 4,
      }).catch(() => {});
    }
    if (Platform.OS === "ios") {
      // iOS notification categories allow notification actions and
      // ensure foreground alerts display correctly.
      Notifications.setNotificationCategoryAsync("default", [
        { identifier: "view", buttonTitle: "View", options: { opensAppToForeground: true } },
      ]).catch(() => {});
      Notifications.setNotificationCategoryAsync("orders", [
        { identifier: "view", buttonTitle: "View Order", options: { opensAppToForeground: true } },
      ]).catch(() => {});
      Notifications.setNotificationCategoryAsync("payouts", [
        { identifier: "view", buttonTitle: "View", options: { opensAppToForeground: true } },
      ]).catch(() => {});
      Notifications.setNotificationCategoryAsync("messages", [
        { identifier: "reply", buttonTitle: "Reply", options: { opensAppToForeground: true } },
      ]).catch(() => {});
    }
  }, []);

  // Register push token on app start (not just on login)
  // Handles TestFlight updates where push token may change
  useEffect(() => {
    const state = useAuthStore.getState();
    if (state.isAuthenticated && !state.isInitializing && state.user) {
      pushTokenService.registerPushToken().catch(() => {});
    }
    const unsub = useAuthStore.subscribe((state) => {
      if (state.isAuthenticated && !state.isInitializing && state.user) {
        pushTokenService.registerPushToken().catch(() => {});
      }
    });
    return () => unsub();
  }, []);


  useEffect(() => {
    // Log foreground notifications for debugging
    const receivedSub = Notifications.addNotificationReceivedListener(notification => {
      if (__DEV__) {
        console.log("[Push] Notification received while app is in foreground:", {
          title: notification.request.content.title,
          body: notification.request.content.body,
          data: notification.request.content.data,
        });
      }
    });

    // Handle notification taps - deep link to relevant screen. Shared by
    // both the live listener below (tap while the app is already running)
    // and getLastNotificationResponseAsync() (tap that COLD-STARTED the
    // app from fully killed) — addNotificationResponseReceivedListener
    // alone can race a cold start, since the native side may record the
    // tap before this listener is even attached. Both paths can report the
    // same response, so handleNotificationTap deduplicates by request and
    // action identifier before navigating.
    const handledTapIds = new Set<string>();
    const handleNotificationTap = (
      data: Record<string, unknown> | null | undefined,
      tapId?: string,
    ) => {
      if (!data) return;
      if (tapId) {
        if (handledTapIds.has(tapId)) return;
        handledTapIds.add(tapId);
        // Keep the in-memory guard bounded for long-running app sessions.
        if (handledTapIds.size > 50) {
          const oldestTapId = handledTapIds.values().next().value;
          if (oldestTapId) handledTapIds.delete(oldestTapId);
        }
      }
      try {
        const router = require("expo-router").router;
        const route = notificationRoute(data, useAuthStore.getState().user?.role);
        if (route) router.push(route);
      } catch {
        // Router not ready yet — ignore
      }
    };

    const responseSub = Notifications.addNotificationResponseReceivedListener(response => {
      const tapId = `${response.notification.request.identifier}:${response.actionIdentifier}`;
      handleNotificationTap(response.notification.request.content.data, tapId);
    });

    // Cold start: the app was fully killed and the user tapped a
    // notification to launch it. getLastNotificationResponseAsync() is
    // Expo's documented way to retrieve that tap — the live listener above
    // is not guaranteed to fire for it, since native can record the
    // response before this listener is attached.
    Notifications.getLastNotificationResponseAsync()
      .then(response => {
        if (response) {
          const tapId = `${response.notification.request.identifier}:${response.actionIdentifier}`;
          handleNotificationTap(response.notification.request.content.data, tapId);
        }
      })
      .catch(() => {});

    return () => {
      receivedSub.remove();
      responseSub.remove();
    };
  }, []);

  if (!fontsLoaded) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#F4F4F4" }}>
        <ActivityIndicator size="small" color="#076B51" />
      </View>
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ErrorBoundary>
        <StripeProvider>
          <StatusBar style="dark" />
          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen name="index" />
            <Stack.Screen name="(auth)" />
            <Stack.Screen name="launcher" />
            <Stack.Screen name="(buyer)" />
            <Stack.Screen name="(kitchens)" options={{ animation: "slide_from_right" }} />
            <Stack.Screen name="(vendor)" />
            <Stack.Screen name="(supplier)" />
            <Stack.Screen name="(admin)" />
            <Stack.Screen name="terms" options={{ animation: "slide_from_right" }} />
            <Stack.Screen name="privacy" options={{ animation: "slide_from_right" }} />
            <Stack.Screen name="support" options={{ animation: "slide_from_right" }} />
            <Stack.Screen name="how-eki-works" options={{ animation: "slide_from_right" }} />
            <Stack.Screen name="refund-policy" options={{ animation: "slide_from_right" }} />
            <Stack.Screen name="cookie-policy" options={{ animation: "slide_from_right" }} />
            <Stack.Screen name="subscription-policy" options={{ animation: "slide_from_right" }} />
            <Stack.Screen name="acceptable-use" options={{ animation: "slide_from_right" }} />
            <Stack.Screen name="vendor-agreement" options={{ animation: "slide_from_right" }} />
            <Stack.Screen name="vendor/subscription" options={{ animation: "slide_from_right" }} />
            <Stack.Screen name="(kitchen)" options={{ animation: "slide_from_right" }} />
            <Stack.Screen name="(vendor-onboarding)" options={{ animation: "slide_from_right" }} />
            <Stack.Screen name="(vendor-verification)" options={{ animation: "slide_from_right" }} />
            <Stack.Screen name="store/[slug]" options={{ animation: "slide_from_right" }} />
            <Stack.Screen name="product/[id]" />
            <Stack.Screen name="order/[id]" />
            <Stack.Screen name="chat/[id]" />
            <Stack.Screen name="invite/[code]" />
            <Stack.Screen name="supplier-invite" options={{ animation: "slide_from_right" }} />
            <Stack.Screen name="supplier-invitation/[token]" options={{ animation: "slide_from_right" }} />
          </Stack>
        </StripeProvider>
      </ErrorBoundary>
    </GestureHandlerRootView>
  );
}

export default wrapRootComponent(RootLayout);
