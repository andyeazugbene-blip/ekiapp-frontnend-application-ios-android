import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";

import { apiClient } from "../services/api";

const KEY = "eki_features";

interface Features {
  /** Home Cook is open to buyers: home becomes "Your kitchens". */
  homeCook: boolean;
  /** Deals, popular foodstuff and new sellers may show on home. */
  sellerSuggestions: boolean;
  /** The account whose store has a kitchen, so its bottom bar has a calendar. */
  cookFor: string | null;
  load: () => Promise<void>;
  setCook: (userId: string, cooks: boolean) => void;
}

/** What is switched on. Remembered on the phone so the bottom bar doesn't change shape while the app opens. */
export const useFeatureStore = create<Features>((set, get) => {
  const save = () => {
    const { homeCook, sellerSuggestions, cookFor } = get();
    void AsyncStorage.setItem(KEY, JSON.stringify({ homeCook, sellerSuggestions, cookFor })).catch(() => undefined);
  };
  let remembered = false;
  return {
    homeCook: false,
    sellerSuggestions: true,
    cookFor: null,
    load: async () => {
      if (!remembered) {
        remembered = true;
        try {
          const saved = JSON.parse((await AsyncStorage.getItem(KEY)) ?? "{}") as Partial<Features>;
          set({ homeCook: saved.homeCook === true, sellerSuggestions: saved.sellerSuggestions !== false, cookFor: get().cookFor ?? saved.cookFor ?? null });
        } catch {
          // Nothing saved yet.
        }
      }
      try {
        const answer = await apiClient.get<{ homeCook?: boolean; sellerSuggestions?: boolean }>("/api/public/app-features");
        set({ homeCook: answer.homeCook === true, sellerSuggestions: answer.sellerSuggestions !== false });
        save();
      } catch {
        // Offline, or an older server: keep what we know.
      }
    },
    setCook: (userId, cooks) => {
      const next = cooks ? userId : null;
      if (get().cookFor === next) return;
      set({ cookFor: next });
      save();
    },
  };
});
