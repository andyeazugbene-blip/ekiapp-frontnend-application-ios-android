import React from "react";
import { StyleSheet, Text, View } from "react-native";

import { Tick } from "./KitchenInputs";
import { TextField } from "./SetupUI";

export interface GiftDraft { recipientName: string; fromName: string; recipientPhone: string; note: string }
export interface GiftDetails { recipientName: string; fromName: string; recipientPhone?: string; note?: string }

/** What to send with the order, or why it can't be sent yet. */
export function readGiftDraft(draft: GiftDraft | null): { gift?: GiftDetails; problem?: string } {
  if (!draft) return {};
  const recipientName = draft.recipientName.trim(), fromName = draft.fromName.trim();
  if (!recipientName) return { problem: "Add who the gift is for." };
  if (!fromName) return { problem: "Add who the gift is from." };
  return { gift: { recipientName, fromName, recipientPhone: draft.recipientPhone.trim() || undefined, note: draft.note.trim() || undefined } };
}

/** Handbook F06: food for someone else, on the checkout screen. */
export function GiftForm({ draft, payerName, onChange }: { draft: GiftDraft | null; payerName: string; onChange: (draft: GiftDraft | null) => void }) {
  const set = (part: Partial<GiftDraft>) => { if (draft) onChange({ ...draft, ...part }); };
  return (
    <View style={styles.card}>
      <Tick label="Send this as a gift" on={draft !== null} onChange={(on) => onChange(on ? { recipientName: "", fromName: payerName, recipientPhone: "", note: "" } : null)} />
      {draft ? (
        <View style={styles.fields}>
          <Text style={styles.text}>Choose their address above. They never see the price.</Text>
          <TextField label="Who is it for?" value={draft.recipientName} maxLength={60} autoCapitalize="words" onChange={(recipientName) => set({ recipientName })} />
          <TextField label="Who is it from?" value={draft.fromName} maxLength={60} autoCapitalize="words" onChange={(fromName) => set({ fromName })} />
          <TextField label="Their phone number (optional)" hint="Only the seller sees it, to find them on the day." value={draft.recipientPhone} maxLength={30} keyboardType="phone-pad" onChange={(recipientPhone) => set({ recipientPhone })} />
          <TextField label="Your message (optional)" value={draft.note} maxLength={300} multiline onChange={(note) => set({ note })} />
          <Text style={styles.text}>After you pay, open the order to send them their gift page. We don't contact them.</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: "#FFFFFF", borderRadius: 12, borderWidth: 1, borderColor: "#E2E9E5", paddingHorizontal: 14, paddingVertical: 6, marginBottom: 20 },
  fields: { paddingBottom: 10 },
  text: { color: "#5F6B66", fontFamily: "Outfit-Regular", fontSize: 14, lineHeight: 21, marginVertical: 8 },
});
