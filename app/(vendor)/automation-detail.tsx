import React, { useCallback, useState } from "react";
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { goBackOrReplace } from "../../utils/navigation";
import {
  ErrorState,
  FloatingCard,
  IconAvatar,
  LoadingBlock,
  PremiumHeader,
  StatusPill,
  premiumStyles,
} from "../../components/shared/PremiumBlocks";
import {
  automationService,
  AUTOMATION_EXPLAINER,
  AUTOMATION_LABELS,
  CONFIGURABLE_AUTOMATION_TYPES,
  MANAGED_BY_EKI_TYPES,
  VENDOR_AUTOMATION_TYPES,
  getAutomationEligibilityDetail,
  type AutomationType,
  type VendorAutomation,
} from "../../services/automationService";

const ICON_FOR_TYPE: Record<AutomationType, React.ComponentProps<typeof Ionicons>["name"]> = {
  FIRST_SALE: "rocket-outline",
  CART_RECOVERY: "cart-outline",
  BUYER_WIN_BACK: "heart-outline",
  NEW_FOLLOWER_WELCOME: "person-add-outline",
  REVIEW_REQUEST: "star-outline",
  LOW_STOCK_ALERT: "alert-circle-outline",
  BUYER_REFERRAL: "gift-outline",
  REORDER_REMINDER: "refresh-circle-outline",
  CHECKOUT_PAYMENT_FOLLOW_UP: "card-outline",
  PAYMENT_RECOVERY: "wallet-outline",
  RENEWAL_REMINDER: "repeat-outline",
  PRICE_APPROVAL_REMINDER: "pricetag-outline",
  CAMPAIGN_MILESTONE: "flag-outline",
  CAMPAIGN_DEADLINE: "time-outline",
  CAMPAIGN_REFUND_UPDATE: "cash-outline",
};

const CONFIG_PRESETS: Partial<Record<AutomationType, { key: string; label: string; options: number[]; unit: string }>> = {
  CART_RECOVERY: { key: "reminderHours", label: "Remind buyers after", options: [1, 4, 24], unit: "h" },
  BUYER_WIN_BACK: { key: "inactivityDays", label: "Inactivity window", options: [30, 60, 90], unit: "d" },
};

export default function AutomationDetailScreen() {
  const router = useRouter();
  const { type: rawType } = useLocalSearchParams<{ type?: string | string[] }>();
  // expo-router can hand back string[] for a query-style param depending on
  // how navigation reached this screen — casting straight to AutomationType
  // (as the previous code did) silently made VENDOR_AUTOMATION_TYPES.includes()
  // always false for an array value, with nothing distinguishing that from
  // a real network failure. Always resolve to a single string first.
  const type = Array.isArray(rawType) ? rawType[0] : rawType;
  const automationType = (type ?? "") as AutomationType;
  // Device QA fix: this previously only recognized the 8 vendor-TOGGLEABLE
  // types, so tapping into any of the 3 Managed-by-Eki cards (Regular
  // Delivery Payment Recovery / Renewal Reminders / Price Approval
  // Reminders) from Automation Centre hit the "isn't a recognized
  // automation" error path before ever reaching this same file's already-
  // correct isManaged read-only rendering below. Not a backend issue —
  // listVendorAutomations() already returns all 11 types correctly; this
  // screen just refused to show 3 of them.
  const isValidType = VENDOR_AUTOMATION_TYPES.includes(automationType) || MANAGED_BY_EKI_TYPES.includes(automationType);

  const [automation, setAutomation] = useState<VendorAutomation | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toggling, setToggling] = useState(false);
  const [savingConfigKey, setSavingConfigKey] = useState<string | null>(null);
  // AUTO-04 fix: the backend already accepts any numeric value >= 1
  // (automation.controller.ts) — only this UI restricted vendors to 3
  // hardcoded chip presets, with no way to pick the system default or
  // anything else.
  const [customConfigValue, setCustomConfigValue] = useState("");
  const [customConfigError, setCustomConfigError] = useState("");

  const [words, setWords] = useState("");
  const [savingWords, setSavingWords] = useState(false);
  const [wordsNote, setWordsNote] = useState<{ good: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    // A missing/invalid route param is a navigation problem, not a network
    // one — say so explicitly instead of falling through to "automation"
    // staying null with no error set, which rendered the generic "Check
    // your connection and try again" fallback for a completely different
    // real cause.
    if (!isValidType) {
      setLoading(false);
      setError(type ? `"${type}" isn't a recognized automation. Go back to Automation Center and try again.` : "No automation was specified. Go back to Automation Center and try again.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const list = await automationService.listVendorAutomations();
      const found = list.find((a) => a.type === automationType);
      if (!found) throw new Error(`This automation isn't available for your account yet. Go back to Automation Center and try again.`);
      setAutomation(found);
      setWords(found.message ?? "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load this automation. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }, [automationType, isValidType, type]);

  // useFocusEffect alone only reruns on a genuine focus event — if the
  // route param arrives or changes a tick after this screen is already
  // considered focused (a real timing edge case with useLocalSearchParams),
  // the stale "invalid type" result from the first pass would never be
  // retried. A plain effect keyed on the actual param value closes that gap.
  useFocusEffect(useCallback(() => { load(); }, [load]));
  React.useEffect(() => { load(); }, [load]);

  const applyToggle = async (nextEnabled: boolean) => {
    if (!automation) return;
    setAutomation({ ...automation, enabled: nextEnabled });
    setToggling(true);
    try {
      await automationService.setVendorAutomation(automation.type, nextEnabled);
    } catch (err) {
      setAutomation({ ...automation, enabled: !nextEnabled });
    } finally {
      setToggling(false);
    }
  };

  const handleToggle = () => {
    if (!automation) return;
    const nextEnabled = !automation.enabled;
    if (!nextEnabled) {
      const label = AUTOMATION_LABELS[automation.type] ?? automation.type;
      Alert.alert(
        `Turn off ${label}?`,
        "This automation will stop sending until you turn it back on.",
        [
          { text: "Cancel", style: "cancel" },
          { text: "Turn off", style: "destructive", onPress: () => void applyToggle(false) },
        ],
      );
      return;
    }
    void applyToggle(true);
  };

  const handleConfigOption = async (key: string, value: number) => {
    if (!automation) return;
    const nextConfig = { ...(automation.config ?? {}), [key]: value };
    const prevConfig = automation.config;
    setAutomation({ ...automation, config: nextConfig });
    setSavingConfigKey(key);
    try {
      await automationService.setVendorAutomation(automation.type, automation.enabled ?? false, nextConfig);
    } catch {
      setAutomation({ ...automation, config: prevConfig ?? null });
    } finally {
      setSavingConfigKey(null);
    }
  };

  const handleCustomConfigSubmit = async (key: string) => {
    const parsed = Number(customConfigValue);
    if (!Number.isInteger(parsed) || parsed < 1) {
      setCustomConfigError("Enter a whole number of at least 1.");
      return;
    }
    setCustomConfigError("");
    await handleConfigOption(key, parsed);
    setCustomConfigValue("");
  };

  const saveWords = async () => {
    if (!automation) return;
    setSavingWords(true);
    setWordsNote(null);
    try {
      await automationService.setVendorAutomation(automation.type, automation.enabled ?? false, undefined, words.trim());
      setAutomation({ ...automation, message: words.trim() || null });
      setWordsNote({ good: true, text: words.trim() ? "Saved. Buyers get your words from now on." : "Saved. Buyers get Eki's words from now on." });
    } catch (err) {
      setWordsNote({ good: false, text: err instanceof Error ? err.message : "We couldn't save that. Try again." });
    } finally {
      setSavingWords(false);
    }
  };

  const preset = automationType ? CONFIG_PRESETS[automationType] : undefined;
  const isConfigurable = automationType ? CONFIGURABLE_AUTOMATION_TYPES.includes(automationType) && preset : false;
  const isManaged = automationType ? MANAGED_BY_EKI_TYPES.includes(automationType) : false;

  return (
    <View style={premiumStyles.page}>
      <PremiumHeader
        title={isValidType ? AUTOMATION_LABELS[automationType] : "Automation"}
        onBack={() => goBackOrReplace(router, "/(vendor)/automation-center" as any)}
      />

      {loading ? (
        <LoadingBlock />
      ) : error || !automation ? (
        <View style={premiumStyles.block}>
          <ErrorState
            title="We couldn't load this automation"
            message={error || "Check your connection and try again."}
            onRetry={() => void load()}
          />
        </View>
      ) : (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={[premiumStyles.scrollContent, { paddingTop: 18 }]} showsVerticalScrollIndicator={false}>
          <View style={[premiumStyles.block, { gap: 16 }]}>
            <FloatingCard style={{ gap: 14 }}>
              <View style={styles.headRow}>
                <IconAvatar icon={ICON_FOR_TYPE[automationType] ?? "flash-outline"} tone={isManaged ? "info" : automation.enabled ? "success" : "neutral"} size={52} />
                <View style={{ flex: 1 }}>
                  <StatusPill label={isManaged ? "Managed by Eki" : automation.enabled ? "Active" : "Not active"} tone={isManaged ? "info" : automation.enabled ? "success" : "neutral"} />
                </View>
              </View>
              <Text style={styles.explainer}>{AUTOMATION_EXPLAINER[automationType] ?? "Details for this automation are being prepared."}</Text>

              {/* AUTO-05 fix: real, current thresholds — not just a
                  one-sentence purpose blurb — so a vendor can predict when
                  this actually fires. */}
              {isValidType && getAutomationEligibilityDetail(automationType, automation.config) ? (
                <View style={styles.eligibilityBlock}>
                  <Text style={styles.eligibilityLabel}>How this decides</Text>
                  <Text style={styles.eligibilityText}>{getAutomationEligibilityDetail(automationType, automation.config)}</Text>
                </View>
              ) : null}

              {typeof automation.sentLast30Days === "number" ? <Text style={styles.explainer}>{`Sent ${automation.sentLast30Days} ${automation.sentLast30Days === 1 ? "time" : "times"} in the last 30 days.`}</Text> : null}

              {isManaged ? (
                <Text style={styles.managedNote}>
                  This is a mandatory operational message, not optional marketing — it can't be turned off. Eki sends it automatically to keep your buyers informed about their Foodstuff Subscription.
                </Text>
              ) : (
                <TouchableOpacity
                  onPress={handleToggle}
                  disabled={toggling}
                  activeOpacity={0.88}
                  style={[styles.toggleBtn, automation.enabled && styles.toggleBtnActive]}
                  accessibilityRole="button"
                  accessibilityLabel={automation.enabled ? "Deactivate automation" : "Activate automation"}
                >
                  {toggling ? (
                    <ActivityIndicator color={automation.enabled ? "#FFFFFF" : "#076B51"} size="small" />
                  ) : (
                    <Text style={[styles.toggleBtnText, automation.enabled && styles.toggleBtnTextActive]}>
                      {automation.enabled ? "Deactivate" : "Activate automation"}
                    </Text>
                  )}
                </TouchableOpacity>
              )}
            </FloatingCard>

            {isConfigurable && preset ? (
              <View>
                <Text style={styles.sectionTitle}>{preset.label}</Text>
                <FloatingCard>
                  <View style={styles.configOptions}>
                    {preset.options.map((value) => {
                      const current = automation.config?.[preset.key] ?? value;
                      const selected = current === value;
                      return (
                        <TouchableOpacity
                          key={value}
                          onPress={() => void handleConfigOption(preset.key, value)}
                          disabled={savingConfigKey === preset.key}
                          activeOpacity={0.8}
                          hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                          style={[styles.configChip, selected && styles.configChipActive]}
                          accessibilityRole="button"
                          accessibilityLabel={`${value}${preset.unit}`}
                          accessibilityState={{ selected }}
                        >
                          <Text style={[styles.configChipText, selected && styles.configChipTextActive]}>{value}{preset.unit}</Text>
                        </TouchableOpacity>
                      );
                    })}
                    {savingConfigKey === preset.key ? <ActivityIndicator size="small" color="#076B51" /> : null}
                  </View>
                  <View style={styles.customConfigRow}>
                    <TextInput
                      style={styles.customConfigInput}
                      value={customConfigValue}
                      onChangeText={(text) => { setCustomConfigValue(text); setCustomConfigError(""); }}
                      placeholder={`Custom ${preset.unit}`}
                      placeholderTextColor="#8AA194"
                      keyboardType="number-pad"
                      editable={savingConfigKey !== preset.key}
                      accessibilityLabel={`Custom ${preset.label.toLowerCase()} value`}
                    />
                    <TouchableOpacity
                      onPress={() => void handleCustomConfigSubmit(preset.key)}
                      disabled={savingConfigKey === preset.key || customConfigValue.trim().length === 0}
                      activeOpacity={0.85}
                      hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                      style={[styles.customConfigBtn, (savingConfigKey === preset.key || customConfigValue.trim().length === 0) && styles.customConfigBtnDisabled]}
                      accessibilityRole="button"
                      accessibilityLabel="Set custom value"
                    >
                      <Text style={styles.customConfigBtnText}>Set</Text>
                    </TouchableOpacity>
                  </View>
                  {customConfigError ? <Text style={styles.customConfigErrorText}>{customConfigError}</Text> : null}
                </FloatingCard>
              </View>
            ) : null}

            {automation.message !== undefined && !isManaged ? (
              <View>
                <Text style={styles.sectionTitle}>Your words, optional</Text>
                <FloatingCard style={{ gap: 12 }}>
                  <TextInput
                    style={styles.wordsInput}
                    value={words}
                    onChangeText={(text) => { setWords(text); setWordsNote(null); }}
                    placeholder="Leave empty to use Eki's message"
                    placeholderTextColor="#6A7B72"
                    multiline
                    maxLength={160}
                    editable={!savingWords}
                    accessibilityLabel="Your message for this reminder"
                  />
                  <Text style={styles.eligibilityText}>{`${words.length} of 160. Sent under your store's name. No web addresses; Eki adds the link.`}</Text>
                  {wordsNote ? <Text style={wordsNote.good ? styles.wordsSaved : styles.customConfigErrorText}>{wordsNote.text}</Text> : null}
                  <TouchableOpacity
                    onPress={() => void saveWords()}
                    disabled={savingWords || words.trim() === (automation.message ?? "")}
                    activeOpacity={0.85}
                    style={[styles.customConfigBtn, { height: 44, borderRadius: 14 }, (savingWords || words.trim() === (automation.message ?? "")) && styles.customConfigBtnDisabled]}
                    accessibilityRole="button"
                    accessibilityLabel="Save your message"
                  >
                    {savingWords ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Text style={styles.customConfigBtnText}>Save message</Text>}
                  </TouchableOpacity>
                </FloatingCard>
              </View>
            ) : null}

            <TouchableOpacity
              onPress={() => router.push({ pathname: "/(vendor)/automation-activity", params: { type: automationType } } as any)}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel="View activity for this automation"
            >
              <FloatingCard style={styles.activityLinkRow}>
                <Ionicons name="pulse-outline" size={18} color="#076B51" />
                <Text style={styles.activityLinkText}>View activity for this automation</Text>
                <Ionicons name="chevron-forward" size={16} color="#C7D2CB" />
              </FloatingCard>
            </TouchableOpacity>
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  headRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  explainer: { fontSize: 13, fontFamily: "Outfit-Regular", color: "#4A5A52", lineHeight: 19 },
  eligibilityBlock: { backgroundColor: "#F0F3F1", borderRadius: 12, padding: 12, gap: 4 },
  eligibilityLabel: { fontSize: 11, fontFamily: "Manrope-ExtraBold", color: "#076B51", textTransform: "uppercase", letterSpacing: 0.4 },
  eligibilityText: { fontSize: 12, fontFamily: "Outfit-Regular", color: "#516A60", lineHeight: 17 },
  managedNote: { fontSize: 12, fontFamily: "Outfit-Regular", color: "#516A60", lineHeight: 17, backgroundColor: "#F0F3F1", borderRadius: 12, padding: 12 },
  toggleBtn: { minHeight: 50, borderRadius: 16, borderWidth: 1.5, borderColor: "#076B51", backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center" },
  toggleBtnActive: { backgroundColor: "#076B51" },
  toggleBtnText: { fontSize: 14, fontFamily: "Manrope-Bold", color: "#076B51" },
  toggleBtnTextActive: { color: "#FFFFFF" },
  sectionTitle: { fontSize: 15, fontFamily: "Manrope-ExtraBold", color: "#12221A", marginBottom: 10 },
  configOptions: { flexDirection: "row", gap: 8, alignItems: "center", flexWrap: "wrap" },
  configChip: { paddingHorizontal: 14, height: 38, borderRadius: 19, backgroundColor: "#F0F3F1", alignItems: "center", justifyContent: "center" },
  configChipActive: { backgroundColor: "#076B51" },
  configChipText: { fontSize: 13, fontFamily: "Manrope-Bold", color: "#6A7B72" },
  configChipTextActive: { color: "#FFFFFF" },
  wordsInput: { minHeight: 88, borderRadius: 16, backgroundColor: "#F0F3F1", paddingHorizontal: 16, paddingVertical: 12, fontSize: 14, lineHeight: 20, fontFamily: "Outfit-Regular", color: "#151E1B", textAlignVertical: "top" },
  wordsSaved: { fontSize: 13, fontFamily: "Outfit-Medium", color: "#076B51" },
  customConfigRow: { flexDirection: "row", gap: 8, alignItems: "center", marginTop: 12 },
  customConfigInput: { flex: 1, height: 38, borderRadius: 19, backgroundColor: "#F0F3F1", paddingHorizontal: 16, fontSize: 13, fontFamily: "Outfit-Regular", color: "#151E1B" },
  customConfigBtn: { paddingHorizontal: 16, height: 38, borderRadius: 19, backgroundColor: "#076B51", alignItems: "center", justifyContent: "center" },
  customConfigBtnDisabled: { opacity: 0.5 },
  customConfigBtnText: { fontSize: 13, fontFamily: "Manrope-Bold", color: "#FFFFFF" },
  customConfigErrorText: { fontSize: 11, fontFamily: "Outfit-Regular", color: "#D6552F", marginTop: 6 },
  activityLinkRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  activityLinkText: { flex: 1, fontSize: 13, fontFamily: "Manrope-SemiBold", color: "#151E1B" },
});
