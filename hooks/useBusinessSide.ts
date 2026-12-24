import { useAuthStore } from "../stores/authStore";
import { useFeatureStore, type BusinessView } from "../stores/featureStore";

/**
 * The part of the business this seller is in. Foodstuffs and Home Cook are kept
 * apart: each has its own bottom bar and shows only its own orders and tools.
 * A side that isn't set up yet doesn't count, so nobody loses the bar they need.
 */
export function useBusinessSide(): BusinessView {
  const userId = useAuthStore((s) => s.user?.id);
  return useFeatureStore((s) => {
    if (!userId || s.cookFor !== userId) return "FOODSTUFFS";
    return s.foodstuffs ? s.side ?? "ALL" : "HOME_COOK";
  });
}
