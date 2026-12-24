import React, { useCallback, useRef, useState } from "react";
import { Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";

import { ApiRequestError } from "../../services/api";
import { LISTING_KIND, membershipService, type MembershipStatus } from "../../services/membershipService";
import { KitchenButton } from "./KitchenRows";

type Hit = { kind: "LISTING" | "COOKING_DAY"; limit: number };
type Listing = MembershipStatus["keep"]["items"][number];

/** "1 March": when next month's free cooking days open. */
const nextMonth = () => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth() + 1, 1).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
};

/**
 * T07 and T08: shown when publishing goes over the free allowance.
 * `again.current` publishes once more after a swap; screens set it on every
 * render, so it works on what was saved, not on an older copy.
 * `keepDraft.current` is for screens where nothing was saved before the refusal.
 */
export function useAllowancePrompt() {
  const router = useRouter();
  const [hit, setHit] = useState<Hit | null>(null);
  const [drafted, setDrafted] = useState(false);
  const [live, setLive] = useState<Listing[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const again = useRef<(() => void) | null>(null);
  const keepDraft = useRef<(() => void) | null>(null);

  const caught = useCallback((err: unknown): boolean => {
    if (!(err instanceof ApiRequestError)) return false;
    const limit = Number((err.details as { limit?: number } | undefined)?.limit ?? 0);
    if (err.code === "FREE_ALLOWANCE_USED") setHit({ kind: "LISTING", limit });
    else if (err.code === "FREE_DROPS_USED") setHit({ kind: "COOKING_DAY", limit });
    else return false;
    setDrafted(false);
    setLive(null);
    setError(null);
    return true;
  }, []);

  const upgrade = () => {
    setHit(null);
    router.push("/(vendor)/membership" as never);
  };
  const draft = () => {
    setHit(null);
    if (keepDraft.current) keepDraft.current();
    else setDrafted(true);
  };
  const work = async (key: string, job: () => Promise<void>) => {
    setBusy(key);
    setError(null);
    try {
      await job();
    } catch (err) {
      setError(err instanceof Error ? err.message : "That didn't work. Try again.");
    } finally {
      setBusy(null);
    }
  };
  const openSwap = () => work("open", async () => setLive((await membershipService.status()).keep.items));
  const swap = (listing: Listing) => work(listing.id, async () => {
    await membershipService.swapOut(listing.id);
    setHit(null);
    again.current?.();
  });

  const many = hit && hit.limit !== 1;
  const listing = hit?.kind === "LISTING";
  const title = live ? "Which one should come off sale?" : listing ? "More to sell?" : "Ready for your next cooking day?";
  const body = live
    ? "It stays saved with your paused listings. Orders you've already accepted still go ahead."
    : listing
      ? `The free plan has ${hit?.limit} live ${many ? "listings" : "listing"}. Publish this one with membership, or save it as a draft.`
      : `You've published ${hit?.limit} cooking ${many ? "days" : "day"} this month on the free plan. More open on ${nextMonth()}, or unlock more now with membership.`;

  // A pop-up, so the seller sees it right where they pressed publish, at the bottom of a long form.
  const prompt = (
    <Modal visible={hit !== null} transparent animationType="fade" onRequestClose={live ? () => setLive(null) : draft}>
      <View style={styles.backdrop}>
        <View style={styles.sheet} accessibilityViewIsModal>
          <Text style={styles.title} accessibilityRole="header">{title}</Text>
          <Text style={styles.body}>{body}</Text>
          {error ? <Text style={styles.error} accessibilityLiveRegion="polite">{error}</Text> : null}
          {live ? (
            <>
              <ScrollView style={styles.list} contentContainerStyle={styles.listInner}>
                {live.map((entry) => (
                  <TouchableOpacity key={entry.id} accessibilityRole="button" accessibilityLabel={`Take ${entry.title} off sale`} activeOpacity={0.85} disabled={busy !== null} onPress={() => void swap(entry)} style={[styles.row, busy !== null && styles.off]}>
                    <View style={styles.flex}>
                      <Text style={styles.rowTitle}>{entry.title}</Text>
                      <Text style={styles.body}>{`${LISTING_KIND[entry.kind]} · ${entry.sales} sold`}</Text>
                    </View>
                    <Text style={styles.swap}>{busy === entry.id ? "Swapping..." : "Swap"}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <KitchenButton title="Back" onPress={() => setLive(null)} line disabled={busy !== null} />
            </>
          ) : (
            <>
              {listing ? null : <Text style={styles.body}>{"Adding a new date to a meal you already sell doesn't count as a new listing."}</Text>}
              <KitchenButton title={listing ? "Upgrade my store" : "Unlock more cooking days"} onPress={upgrade} disabled={busy !== null} />
              <KitchenButton title="Save as draft" onPress={draft} line disabled={busy !== null} />
              {listing && hit && hit.limit > 0 ? <KitchenButton title="Swap a listing" onPress={() => void openSwap()} line busy={busy === "open"} /> : null}
            </>
          )}
        </View>
      </View>
    </Modal>
  );

  return { caught, prompt, drafted, open: hit !== null, again, keepDraft };
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: "rgba(16, 24, 32, 0.45)", justifyContent: "center", padding: 20 },
  sheet: { backgroundColor: "#FFFFFF", borderRadius: 20, padding: 20, gap: 12, maxWidth: 480, maxHeight: "88%", width: "100%", alignSelf: "center" },
  title: { color: "#1F2A26", fontFamily: "Manrope-Bold", fontSize: 20, lineHeight: 26 },
  body: { color: "#5F6B66", fontFamily: "Outfit-Regular", fontSize: 14, lineHeight: 20 },
  error: { color: "#B42318", fontFamily: "Outfit-Regular", fontSize: 14, lineHeight: 20 },
  list: { flexGrow: 0 },
  listInner: { gap: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 60, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 14, borderWidth: 1, borderColor: "#E2E9E5" },
  flex: { flex: 1 },
  rowTitle: { color: "#1F2A26", fontFamily: "Manrope-SemiBold", fontSize: 15 },
  swap: { color: "#076B51", fontFamily: "Manrope-Bold", fontSize: 14 },
  off: { opacity: 0.6 },
});
