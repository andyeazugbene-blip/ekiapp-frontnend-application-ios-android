import { useCallback } from "react";
import { AppState } from "react-native";
import { useFocusEffect } from "expo-router";

/** Repeats `work` while `on`, only when this screen is in front and the app is open. Never two at once. */
export function useVisiblePolling(work: () => Promise<unknown>, everyMs: number, on: boolean): void {
  useFocusEffect(useCallback(() => {
    if (!on) return;
    let running = false;
    const timer = setInterval(() => {
      if (running || AppState.currentState !== "active") return;
      running = true;
      void work().catch(() => undefined).finally(() => { running = false; });
    }, everyMs);
    return () => clearInterval(timer);
  }, [everyMs, on, work]));
}
