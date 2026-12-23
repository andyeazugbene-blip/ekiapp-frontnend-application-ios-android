import React, { useState } from "react";
import { useRouter } from "expo-router";

import { ChoiceCard, Hint, SetupScreen } from "../../components/home-cook/SetupUI";
import { useOnboardingStore, type SellingChoice } from "../../stores/onboardingStore";
import { useAuthStore } from "../../stores/authStore";
import { goBackOrReplace } from "../../utils/navigation";

/** First question for a new seller. Only shown while Home Cook is open. */
export default function WhatToSellScreen() {
  const router = useRouter();
  const { sellingChoice, setSellingChoice } = useOnboardingStore();
  // Someone who already buys on Eki keeps one account for both.
  const firstName = useAuthStore((state) => state.user?.name)?.trim().split(/\s+/)[0];
  const [choice, setChoice] = useState<SellingChoice | null>(sellingChoice);

  const next = () => {
    if (!choice) return;
    setSellingChoice(choice);
    // "Both" opens the store first; the kitchen is added right after it.
    router.push((choice === "HOME_COOK" ? "/(vendor-onboarding)/kitchen" : "/(vendor-onboarding)/setup-store") as never);
  };

  return (
    <SetupScreen title="What would you like to sell?" subtitle={firstName ? `Welcome back, ${firstName}. You'll use this account to sell.` : undefined} onBack={() => goBackOrReplace(router, "/launcher")} action="Continue" onAction={next} actionDisabled={!choice}>
      <ChoiceCard icon="basket-outline" title="Foodstuffs" body="Ingredients, groceries and food supplies." selected={choice === "FOODSTUFFS"} onPress={() => setChoice("FOODSTUFFS")} />
      <ChoiceCard icon="restaurant-outline" title="Home Cook" body="Meals, party orders, private chef and dining experiences." selected={choice === "HOME_COOK"} onPress={() => setChoice("HOME_COOK")} />
      <ChoiceCard icon="storefront-outline" title="Both" body="Sell foodstuff and your cooking from one store." selected={choice === "BOTH"} onPress={() => setChoice("BOTH")} />
      <Hint>You can add another selling category later.</Hint>
    </SetupScreen>
  );
}
