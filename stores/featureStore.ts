import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";

import { apiClient } from "../services/api";

const KEY = "eki_features";

/** Which part of their business a seller is looking at. */
export type BusinessView = "ALL" | "FOODSTUFFS" | "HOME_COOK";

interface Features {
  /** Home Cook is open to buyers. */
  homeCook: boolean;
  /** The full buyer home and bottom bar: deals, popular foodstuff, Community Buy, stores, Cart and Wallet. */
  sellerSuggestions: boolean;
  /** The account whose store has a kitchen, so its bottom bar has a calendar. */
  cookFor: string | null;
  /** The side the seller last opened, or picked on the first screen. Null: whatever they sell. */
  side: BusinessView | null;
  load: () => Promise<void>;
  setCook: (userId: string, cooks: boolean) => void;
  setSide: (side: BusinessView | null) => void;
}

/** Only the buyer's own kitchens: Admin turned the full buyer home off. */
export const onlyKitchens = (state: Pick<Features, "homeCook" | "sellerSuggestions">): boolean => state.homeCook && !state.sellerSuggestions;

/** Handbook 6a: Home, Orders, Following, Messages and Account. Comes with Home Cook. */
export const newBuyerBar = (state: Pick<Features, "homeCook">): boolean => state.homeCook;

/** What is switched on. Remembered on the phone so the bottom bar doesn't change shape while the app opens. */
export const useFeatureStore = create<Features>((set, get) => {
  const save = () => {
    const { homeCook, sellerSuggestions, cookFor, side } = get();
    void AsyncStorage.setItem(KEY, JSON.stringify({ homeCook, sellerSuggestions, cookFor, side })).catch(() => undefined);
  };
  let remembered = false;
  let picked = false;
  return {
    homeCook: false,
    sellerSuggestions: true,
    cookFor: null,
    side: null,
    load: async () => {
      if (!remembered) {
        remembered = true;
        try {
          const saved = JSON.parse((await AsyncStorage.getItem(KEY)) ?? "{}") as Partial<Features>;
          set({ homeCook: saved.homeCook === true, sellerSuggestions: saved.sellerSuggestions !== false, cookFor: get().cookFor ?? saved.cookFor ?? null, side: picked ? get().side : saved.side ?? null });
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
    setSide: (side) => {
      picked = true;
      set({ side });
      save();
    },
  };
});
