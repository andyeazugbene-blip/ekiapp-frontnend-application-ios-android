import React, { useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";

import { AskFirst, KitchenButton } from "../home-cook/KitchenRows";
import { MonthGrid } from "../home-cook/KitchenInputs";
import { ErrorText, LinkButton, Notice, TextField } from "../home-cook/SetupUI";
import { shortDay } from "../../services/kitchenService";
import { vendorService, type StoreOptions } from "../../services/vendorService";

const localDay = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

function useStoreOptions() {
  const [options, setOptions] = useState<StoreOptions | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useFocusEffect(useCallback(() => {
    let active = true;
    vendorService.getStoreOptions().then((next) => active && setOptions(next), () => undefined);
    return () => { active = false; };
  }, []));
  const save = async (change: Parameters<typeof vendorService.setStoreOptions>[0]): Promise<boolean> => {
    setBusy(true);
    setError(null);
    try {
      setOptions(await vendorService.setStoreOptions(change));
      return true;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Something went wrong. Try again.");
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { options, busy, error, save };
}

/** Reminds a seller their store is closed. Nothing while it is open. */
export function BreakNotice() {
  const { options, busy, error, save } = useStoreOptions();
  if (!options?.away) return null;
  return (
    <View style={styles.notice}>
      <Notice tone="wait" title="You're taking a break" action={busy ? "Opening..." : "Open again now"} onAction={() => { if (!busy) void save({ away: false }); }}>
        {options.awayUntil ? `Buyers can order again from ${shortDay(options.awayUntil)}.` : "Buyers can't order until you open again."}
      </Notice>
      {error ? <ErrorText>{error}</ErrorText> : null}
    </View>
  );
}

/** D07: which section a shared link opens on, and Holiday mode. */
export function StoreOptionsCards() {
  const { options, busy, error, save } = useStoreOptions();
  const today = localDay(new Date());
  const [choosing, setChoosing] = useState(false);
  const [day, setDay] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [month, setMonth] = useState(today.slice(0, 7));
  if (!options) return null;

  const start = async () => {
    if (await save({ away: true, awayUntil: day, awayNote: note.trim() || null })) {
      setChoosing(false);
      setDay(null);
      setNote("");
    }
  };

  return (
    <>
      {options.hasBoth ? (
        <View style={styles.card}>
          <Text style={styles.title} accessibilityRole="header">Which section opens first?</Text>
          <Text style={styles.body}>For people who open your store link. Links to one meal or product always open that.</Text>
          {([["meals", "Meals & experiences"], ["foodstuffs", "Shop Foodstuffs"], [null, "Whichever I added to last"]] as const).map(([value, label]) => (
            <KitchenButton key={label} title={options.firstSection === value ? `${label} ✓` : label} line={options.firstSection !== value} disabled={busy} onPress={() => void save({ firstSection: value })} />
          ))}
        </View>
      ) : null}
      <View style={styles.card}>
        <Text style={styles.title} accessibilityRole="header">Holiday mode</Text>
        {options.away ? (
          <>
            <Text style={styles.body}>{options.awayUntil ? `You're taking a break. Your store opens again on ${shortDay(options.awayUntil)}.` : "You're taking a break. Your store stays closed until you open it."}</Text>
            {options.awayNote ? <Text style={styles.body}>Your message to buyers: "{options.awayNote}"</Text> : null}
            <KitchenButton title="Open again now" busy={busy} onPress={() => void save({ away: false })} />
          </>
        ) : choosing ? (
          <>
            <Text style={styles.body}>Which day do you open again? Leave it empty to open when you choose.</Text>
            <MonthGrid month={month} onMonth={setMonth} selected={day} onSelect={(next) => { if (next > today) setDay(next === day ? null : next); }} today={today} />
            <TextField label="Message to buyers (optional)" value={note} onChange={setNote} placeholder="Back soon with fresh egusi!" maxLength={160} />
            <AskFirst
              question={day ? `Take a break until ${shortDay(day)}?` : "Take a break until you open again?"}
              body={`Your store stays visible${options.hasMeals ? ", and buyers can join the waitlist for your meals" : ""}. No new orders until you're back. You still need to complete orders you already have. Event tickets, market stalls and Foodstuff Subscriptions carry on.`}
              yes="Take a break"
              busy={busy}
              onYes={() => void start()}
              onNo={() => { setChoosing(false); setDay(null); }}
            />
          </>
        ) : (
          <>
            <Text style={styles.body}>Going away? Stop new orders and tell buyers when you're back.</Text>
            <LinkButton title="Take a break" onPress={() => setChoosing(true)} />
          </>
        )}
        {error ? <ErrorText>{error}</ErrorText> : null}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  notice: { marginBottom: 12 },
  card: { borderRadius: 18, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2E9E5", padding: 18, gap: 12, marginBottom: 12 },
  title: { fontSize: 17, fontFamily: "Manrope-Bold", color: "#1F2A26" },
  body: { fontSize: 14, lineHeight: 20, fontFamily: "Outfit-Regular", color: "#5F6B66" },
});
