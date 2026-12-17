import { useEffect, useRef } from "react";
import { AppState } from "react-native";

/**
 * Runs `onReturn` when the person comes back to the app, for flows that finish
 * in the browser (Stripe). Screen focus alone misses this: the screen stays
 * focused while the browser is in front.
 */
export function useReturnToApp(onReturn: () => void) {
  const latest = useRef(onReturn);
  latest.current = onReturn;

  useEffect(() => {
    let previous = AppState.currentState;
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active" && previous !== "active") latest.current();
      previous = next;
    });
    return () => subscription.remove();
  }, []);
}
