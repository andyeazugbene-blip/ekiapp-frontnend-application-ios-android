import React, { useCallback, useState } from "react";
import { Modal, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";

import { ApiRequestError } from "../../services/api";
import { AskFirst } from "./KitchenRows";

type Hit = { kind: "LISTING" | "COOKING_DAY"; limit: number };

/** T07 and T08: shown when publishing goes over the free allowance. The work is already saved as a draft. */
export function useAllowancePrompt() {
  const router = useRouter();
  const [hit, setHit] = useState<Hit | null>(null);
  const [drafted, setDrafted] = useState(false);

  const caught = useCallback((err: unknown): boolean => {
    if (!(err instanceof ApiRequestError)) return false;
    const limit = Number((err.details as { limit?: number } | undefined)?.limit ?? 0);
    if (err.code === "FREE_ALLOWANCE_USED") setHit({ kind: "LISTING", limit });
    else if (err.code === "FREE_DROPS_USED") setHit({ kind: "COOKING_DAY", limit });
    else return false;
    setDrafted(false);
    return true;
  }, []);

  const upgrade = () => {
    setHit(null);
    router.push("/(vendor)/membership" as never);
  };

  const draft = () => { setHit(null); setDrafted(true); };
  const ask = hit ? (
    hit.kind === "LISTING" ? (
      <AskFirst
        question="More to sell?"
        body={`You've used your free allowance of ${hit.limit} live ${hit.limit === 1 ? "listing" : "listings"}. Publish this one with membership, or keep it as a draft for now.`}
        yes="Upgrade my store"
        no="Save as draft"
        onYes={upgrade}
        onNo={draft}
      />
    ) : (
      <AskFirst
        question="Ready for your next cooking day?"
        body={`You've used your ${hit.limit} free cooking ${hit.limit === 1 ? "day" : "days"} this month. Unlock more with membership, or keep this one as a draft.`}
        yes="Unlock more cooking days"
        no="Save draft"
        onYes={upgrade}
        onNo={draft}
      />
    )
  ) : null;

  // A pop-up, so the seller sees it right where they pressed publish, at the bottom of a long form.
  const prompt = (
    <Modal visible={hit !== null} transparent animationType="fade" onRequestClose={draft}>
      <View style={styles.backdrop}>
        <View style={styles.sheet} accessibilityViewIsModal>{ask}</View>
      </View>
    </Modal>
  );

  return { caught, prompt, drafted, open: hit !== null };
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(16, 24, 32, 0.45)", justifyContent: "center", padding: 20 },
  sheet: { backgroundColor: "#FFFFFF", borderRadius: 20, padding: 6, maxWidth: 480, width: "100%", alignSelf: "center" },
});
