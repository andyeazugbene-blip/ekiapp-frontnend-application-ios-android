import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";

import { apiClient } from "../services/api";
import type { OldestBuild } from "../utils/appVersion";

const KEY = "eki_features";

/** Which part of their business a seller is looking at. */
export type BusinessView = "ALL" | "FOODSTUFFS" | "HOME_COOK";

/** Parts of the app Admin can switch off. On unless the server says otherwise. */
const SWITCHES = ["giftCards", "communityBuy", "subscriptions", "deals", "referFriend"] as const;
export type AppSwitch = (typeof SWITCHES)[number];

type Answer = { homeCook?: boolean; sellerSuggestions?: boolean; closed?: boolean; oldestBuild?: Partial<OldestBuild> } & Partial<Record<AppSwitch, boolean>>;
const switchesIn = (answer: Partial<Record<AppSwitch, boolean>>) => Object.fromEntries(SWITCHES.map((name) => [name, answer[name] !== false])) as Record<AppSwitch, boolean>;

interface Features extends Record<AppSwitch, boolean> {
  /** Home Cook is open to buyers. */
  homeCook: boolean;
  /** The server has answered, or couldn't: what is here is the best there is. */
  known: boolean;
  /** The shop's home suggests stores and best sellers. Kitchens are never suggested. */
  sellerSuggestions: boolean;
  /** Admin closed the whole app for maintenance. Never remembered, so a phone without internet isn't locked out. */
  closed: boolean;
  /** Older store builds than these must update. 0 allows every build. */
  oldestBuild: OldestBuild;
  /** The account whose store has a kitchen, so its bottom bar has a calendar. */
  cookFor: string | null;
  /** That store sells foodstuffs too. */
  foodstuffs: boolean;
  /** The side the seller last opened, or picked on the first screen. Null: whatever they sell. */
  side: BusinessView | null;
  load: () => Promise<void>;
  setCook: (userId: string, cooks: boolean, foodstuffs: boolean) => void;
  setSide: (side: BusinessView | null) => void;
}

/** What is switched on. Remembered on the phone so the bottom bar doesn't change shape while the app opens. */
export const useFeatureStore = create<Features>((set, get) => {
  const save = () => {
    const { homeCook, sellerSuggestions, cookFor, foodstuffs, side } = get();
    void AsyncStorage.setItem(KEY, JSON.stringify({ ...switchesIn(get()), homeCook, sellerSuggestions, cookFor, foodstuffs, side })).catch(() => undefined);
  };
  let remembered = false;
  let picked = false;
  return {
    homeCook: false,
    known: false,
    sellerSuggestions: true,
    ...switchesIn({}),
    closed: false,
    oldestBuild: { ios: 0, android: 0 },
    cookFor: null,
    foodstuffs: true,
    side: null,
    load: async () => {
      if (!remembered) {
        remembered = true;
        try {
          const saved = JSON.parse((await AsyncStorage.getItem(KEY)) ?? "{}") as Partial<Features>;
          set({ ...switchesIn(saved), homeCook: saved.homeCook === true, sellerSuggestions: saved.sellerSuggestions !== false, cookFor: get().cookFor ?? saved.cookFor ?? null, foodstuffs: get().cookFor ? get().foodstuffs : saved.foodstuffs !== false, side: picked ? get().side : saved.side ?? null });
        } catch {
          // Nothing saved yet.
        }
      }
      try {
        const answer = await apiClient.get<Answer>("/api/public/app-features");
        set({
          ...switchesIn(answer),
          homeCook: answer.homeCook === true,
          sellerSuggestions: answer.sellerSuggestions !== false,
          closed: answer.closed === true,
          oldestBuild: { ios: answer.oldestBuild?.ios ?? 0, android: answer.oldestBuild?.android ?? 0 },
          known: true,
        });
        save();
      } catch {
        // Offline, or an older server: keep what we know.
        set({ known: true });
      }
    },
    setCook: (userId, cooks, foodstuffs) => {
      const next = cooks ? userId : null;
      if (get().cookFor === next && get().foodstuffs === foodstuffs) return;
      set({ cookFor: next, foodstuffs });
      save();
    },
    setSide: (side) => {
      picked = true;
      set({ side });
      save();
    },
  };
});
