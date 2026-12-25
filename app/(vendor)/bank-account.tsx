import React, { useCallback, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";

import { CountrySelectField } from "../../components/shared/CountrySelectField";
import { ErrorState, FloatingCard, IconAvatar, LoadingBlock, OutlineButton, PremiumHeader, PrimaryButton, StatusPill, premiumStyles } from "../../components/shared/PremiumBlocks";
import { ApiRequestError } from "../../services/api";
import { bankAccountService, lastFour, type Bank, type BankAccount, type CheckedAccount } from "../../services/bankAccountService";
import { goBackOrReplace } from "../../utils/navigation";

const messageOf = (error: unknown, fallback: string) => {
  if (error instanceof ApiRequestError && error.status >= 500) return "We couldn't reach the bank service. Please try again in a few minutes.";
  if (error instanceof ApiRequestError && error.status === 429) return "You've checked several accounts. Please try again in an hour.";
  return error instanceof Error && error.message ? error.message : fallback;
};

/** The seller types a number, the bank says whose account it is, and only then can it be saved. */
export default function BankAccountScreen() {
  const router = useRouter();
  const [current, setCurrent] = useState<BankAccount | null>(null);
  const [banks, setBanks] = useState<Bank[] | null>(null);
  const [canAdd, setCanAdd] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [bankCode, setBankCode] = useState<string | null>(null);
  const [number, setNumber] = useState("");
  const [found, setFound] = useState<CheckedAccount | null>(null);
  const [busy, setBusy] = useState<"check" | "save" | null>(null);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  const load = useCallback(async () => {
    setLoadError("");
    try {
      const mine = await bankAccountService.list();
      setCurrent(mine.accounts.find((account) => account.isDefault) ?? mine.accounts[0] ?? null);
      setCanAdd(mine.canAdd);
      setBanks(mine.canAdd ? await bankAccountService.banks() : []);
    } catch (failure) {
      setLoadError(messageOf(failure, "We couldn't load your bank account."));
    }
  }, []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  // A changed number or bank is a different account, so the name shown no longer counts.
  const change = (apply: () => void) => { apply(); setFound(null); setError(""); setSaved(false); };

  const check = async () => {
    if (busy) return;
    if (!bankCode) { setError("Choose your bank."); return; }
    if (number.length !== 10) { setError("Enter the 10-digit account number."); return; }
    setBusy("check");
    setError("");
    try { setFound(await bankAccountService.check({ bankCode, accountNumber: number })); }
    catch (failure) { setError(messageOf(failure, "We couldn't check this account. Please try again.")); }
    finally { setBusy(null); }
  };

  const save = async () => {
    if (busy || !found) return;
    setBusy("save");
    setError("");
    try {
      await bankAccountService.save(found);
      setFound(null); setNumber(""); setBankCode(null); setSaved(true);
      await load();
    } catch (failure) {
      setFound(null);
      setError(messageOf(failure, "We couldn't save this account. Please try again."));
    } finally { setBusy(null); }
  };

  return (
    <View style={premiumStyles.page}>
      <PremiumHeader title="Bank account" onBack={() => goBackOrReplace(router, "/(vendor)/payout-account" as any)} />
      {loadError && !banks ? (
        <View style={premiumStyles.block}><ErrorState message={loadError} onRetry={() => void load()} /></View>
      ) : !banks ? <LoadingBlock /> : (
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={premiumStyles.scrollContent} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            <View style={[premiumStyles.block, { gap: 14 }]}>
              {current ? (
                <FloatingCard style={styles.card}>
                  <View style={styles.row}>
                    <IconAvatar icon="business-outline" tone="success" size={44} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.title}>{current.bankName ?? "Bank account"} {lastFour(current.accountNumber)}</Text>
                      <Text style={styles.text}>{current.accountName}</Text>
                    </View>
                    <StatusPill label="In use" tone="success" />
                  </View>
                  {saved ? <Text style={styles.ok} accessibilityRole="alert">Saved. We email you whenever this account changes.</Text> : null}
                </FloatingCard>
              ) : null}

              {!canAdd ? (
                <Text style={styles.text}>Adding a bank account here isn't available in your country yet.</Text>
              ) : (
                <FloatingCard style={styles.card}>
                  <Text style={styles.title}>{current ? "Use a different account" : "Add your bank account"}</Text>
                  <Text style={styles.text}>For earnings from sales paid in naira. Eki never asks for your PIN, password or card number.</Text>
                  <View>
                    <Text style={styles.label}>Bank</Text>
                    <CountrySelectField
                      kind="bank"
                      options={banks}
                      value={bankCode}
                      onSelect={(code) => change(() => setBankCode(code))}
                      placeholder="Choose your bank"
                      sheetTitle="Choose your bank"
                      disabled={busy !== null}
                    />
                  </View>
                  <View>
                    <Text style={styles.label}>Account number</Text>
                    <TextInput
                      accessibilityLabel="Account number"
                      style={styles.input}
                      value={number}
                      onChangeText={(text) => change(() => setNumber(text.replace(/\D/g, "").slice(0, 10)))}
                      placeholder="10 digits"
                      placeholderTextColor="#6F7C76"
                      keyboardType="number-pad"
                      editable={busy === null}
                    />
                  </View>
                  {found ? (
                    <View style={styles.found} accessibilityLiveRegion="polite">
                      <Text style={styles.text}>{found.bankName} says this account belongs to</Text>
                      <Text style={styles.name}>{found.accountName}</Text>
                    </View>
                  ) : null}
                  {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
                  {found ? (
                    <>
                      <PrimaryButton label="Yes, use this account" loading={busy === "save"} onPress={() => void save()} />
                      <OutlineButton label="No, change it" disabled={busy !== null} onPress={() => change(() => setNumber(""))} />
                    </>
                  ) : <PrimaryButton label="Check account" loading={busy === "check"} onPress={() => void check()} />}
                </FloatingCard>
              )}
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: 14 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  title: { fontSize: 16, fontFamily: "Manrope-Bold", color: "#1F2A26" },
  text: { fontSize: 14, fontFamily: "Outfit-Regular", color: "#5F6B66", lineHeight: 20 },
  label: { fontSize: 13, fontFamily: "Outfit-Medium", color: "#5F6B66", marginBottom: 6 },
  input: { minHeight: 50, paddingHorizontal: 14, fontSize: 16, fontFamily: "Outfit-Regular", color: "#1F2A26", backgroundColor: "#F1F4F2", borderRadius: 14 },
  found: { backgroundColor: "#E7F4EE", borderRadius: 14, padding: 14, gap: 4 },
  name: { fontSize: 18, fontFamily: "Manrope-Bold", color: "#1F2A26" },
  error: { fontSize: 14, fontFamily: "Outfit-Medium", color: "#B42318", lineHeight: 20 },
  ok: { fontSize: 14, fontFamily: "Outfit-Medium", color: "#076B51", lineHeight: 20 },
});
