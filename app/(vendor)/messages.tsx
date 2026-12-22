import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useMessageStore, type Conversation } from "../../stores/messageStore";
import { goBackOrReplace } from "../../utils/navigation";
import { RemoteImage } from "../../components/ui/RemoteImage";

type MsgTab = "enquiry" | "order" | "support";
/** Handbook 6a: the seller's inbox. */
const TABS: { key: MsgTab; label: string; empty: string }[] = [
  { key: "enquiry", label: "Enquiries", empty: "No messages yet. Buyers can ask you questions from your store." },
  { key: "order", label: "Orders & bookings", empty: "No messages about an order yet." },
  { key: "support", label: "Eki support", empty: "No messages with Eki support yet." },
];
const tabOf = (conversation: Conversation): MsgTab => (conversation.participantRole === "admin" ? "support" : conversation.orderId ? "order" : "enquiry");

export default function MessagesScreen() {
  const router = useRouter();
  const { conversationId: deepLinkConversationId } = useLocalSearchParams<{ conversationId?: string }>();
  const { conversations, isLoading, loadConversations, setSelectedConversation } = useMessageStore();
  const [activeTab, setActiveTab] = useState<MsgTab>("enquiry");

  useFocusEffect(
    useCallback(() => {
      loadConversations();
    }, [loadConversations])
  );

  const filtered = useMemo(() => conversations.filter((conversation) => tabOf(conversation) === activeTab), [activeTab, conversations]);
  const emptyStateText = TABS.find((tab) => tab.key === activeTab)?.empty;

  const openConversation = (convo: Conversation) => {
    setSelectedConversation(convo);
    router.push("/(vendor)/message-chat" as any);
  };

  // Opened via a "new message" push notification tap — jump straight into
  // that thread once the conversation list has loaded, instead of leaving
  // the recipient to find it themselves.
  //
  // Latched per conversationId: without this, pressing Back out of the
  // deep-linked thread re-triggers loadConversations() (useFocusEffect
  // above), which produces a new `conversations` array identity, which
  // re-fires this effect and force-navigates back into the thread — Back
  // becomes permanently non-functional and the nav stack grows unbounded.
  const openedDeepLinkRef = useRef<string | null>(null);
  useEffect(() => {
    if (!deepLinkConversationId || openedDeepLinkRef.current === deepLinkConversationId) return;
    const target = conversations.find((c) => c.id === deepLinkConversationId);
    if (target) {
      openedDeepLinkRef.current = deepLinkConversationId;
      openConversation(target);
    }
  }, [deepLinkConversationId, conversations]);

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => goBackOrReplace(router, "/(vendor)" as any)} activeOpacity={0.85} accessibilityLabel="Go back" accessibilityRole="button" style={styles.backButton}>
          <Ionicons name="arrow-back" size={20} color="#282828" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Messages</Text>
      </View>

      {/* Tabs */}
      <View style={styles.tabRow}>
        {TABS.map((tab) => {
          const unread = conversations.filter((conversation) => tabOf(conversation) === tab.key && conversation.unreadCount > 0).length;
          return (
            <TouchableOpacity
              key={tab.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: activeTab === tab.key }}
              onPress={() => setActiveTab(tab.key)}
              activeOpacity={0.85}
              style={[styles.tab, activeTab === tab.key && styles.tabActive]}
            >
              <Text style={[styles.tabText, activeTab === tab.key && styles.tabTextActive]}>{unread > 0 ? `${tab.label} (${unread})` : tab.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Security warning banner */}
      <View style={styles.noticeBanner}>
        <Ionicons name="shield-checkmark-outline" size={14} color="#076B51" />
        <Text style={styles.noticeText}>Keep payments and messages on Eki. We can only protect what is paid here.</Text>
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Vendor -> Eki support entry (handbook 6.1). Replies land in the list below under "Eki Support". */}
        {activeTab === "support" ? (
        <TouchableOpacity
          onPress={() => router.push("/(vendor)/contact-support" as any)}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel="Message Eki support"
          style={styles.supportRow}
        >
          <View style={styles.supportIcon}>
            <Ionicons name="headset-outline" size={20} color="#076B51" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.supportTitle}>Message Eki support</Text>
            <Text style={styles.supportBody}>Payouts, verification, orders or your account</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#858585" />
        </TouchableOpacity>
        ) : null}
        <View style={styles.card}>
          {isLoading && filtered.length === 0 ? (
            <View style={styles.placeholder}>
              <ActivityIndicator color="#076B51" />
            </View>
          ) : filtered.length === 0 ? (
            <Text style={styles.emptyText}>{emptyStateText}</Text>
          ) : (
            filtered.map((convo, index) => (
              <TouchableOpacity
                key={convo.id}
                onPress={() => openConversation(convo)}
                activeOpacity={0.85}
                style={[styles.convoItem, index < filtered.length - 1 && styles.convoBorder]}
              >
                <RemoteImage
                  uri={convo.participantAvatar}
                  style={styles.avatar}
                  borderRadius={24}
                  fallbackIcon={convo.participantRole === "vendor" ? "storefront-outline" : "person-outline"}
                  fallbackBg="rgba(7,107,81,0.1)"
                />
                <View style={styles.convoContent}>
                  <View style={styles.convoTop}>
                    <Text style={styles.convoName} numberOfLines={1}>{convo.participantName}</Text>
                    <Text style={styles.convoTime}>{formatConversationTime(convo.lastMessageAt)}</Text>
                  </View>
                  <View style={styles.convoBottom}>
                    <View style={{ flex: 1, marginRight: 8 }}>
                      <Text style={styles.convoMessage} numberOfLines={1}>{convo.lastMessage || "No messages yet"}</Text>
                      {convo.orderNumber ? <Text style={styles.orderMeta}>Order {convo.orderNumber}</Text> : null}
                    </View>
                    {convo.unreadCount > 0 && (
                      <View style={styles.unreadBadge}>
                        <Text style={styles.unreadText}>{convo.unreadCount}</Text>
                      </View>
                    )}
                  </View>
                </View>
              </TouchableOpacity>
            ))
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function formatConversationTime(value: string) {
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) return value;
  return new Date(parsed).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F4F4F4" },
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 16, gap: 12, backgroundColor: "#FFFFFF" },
  backButton: { width: 44, height: 44, borderRadius: 22, backgroundColor: "#F4F4F4", alignItems: "center", justifyContent: "center" },
  headerTitle: { fontSize: 24, fontFamily: "Manrope-Bold", color: "#282828" },
  tabRow: { flexDirection: "row", paddingHorizontal: 16, gap: 8, paddingBottom: 12, backgroundColor: "#FFFFFF", flexWrap: "wrap" },
  tab: { paddingHorizontal: 12, paddingVertical: 10, borderRadius: 20, backgroundColor: "#F4F4F4" },
  tabActive: { backgroundColor: "#076B51" },
  tabText: { fontSize: 13, fontFamily: "Manrope-SemiBold", color: "#858585" },
  tabTextActive: { color: "#FFFFFF" },
  noticeBanner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    padding: 10,
    backgroundColor: "#E8F4ED",
    marginHorizontal: 16,
    marginTop: 10,
    borderRadius: 10,
  },
  noticeText: {
    fontSize: 12,
    fontFamily: "Outfit-Medium",
    color: "#076B51",
  },
  scrollContent: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 40 },
  supportRow: { flexDirection: "row", alignItems: "center", gap: 12, backgroundColor: "#FFFFFF", borderRadius: 20, padding: 14, marginBottom: 12 },
  supportIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: "rgba(7,107,81,0.1)", alignItems: "center", justifyContent: "center" },
  supportTitle: { fontSize: 15, fontFamily: "Manrope-Bold", color: "#282828" },
  supportBody: { marginTop: 2, fontSize: 12, fontFamily: "Outfit-Regular", color: "#858585" },
  card: { backgroundColor: "#FFFFFF", borderRadius: 30, padding: 20, minHeight: 120 },
  placeholder: { paddingVertical: 30, alignItems: "center" },
  emptyText: { fontSize: 14, fontFamily: "Outfit-Regular", color: "#858585", textAlign: "center", paddingVertical: 20 },
  convoItem: { flexDirection: "row", alignItems: "center", paddingVertical: 14 },
  convoBorder: { borderBottomWidth: 1, borderBottomColor: "#F4F4F4" },
  avatar: { width: 48, height: 48, borderRadius: 24, marginRight: 12 },
  convoContent: { flex: 1 },
  convoTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 4 },
  convoName: { fontSize: 16, fontFamily: "Manrope-Bold", color: "#282828", flex: 1, marginRight: 8 },
  convoTime: { fontSize: 12, fontFamily: "Outfit-Regular", color: "#858585" },
  convoBottom: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  convoMessage: { fontSize: 14, fontFamily: "Outfit-Regular", color: "#858585" },
  orderMeta: { fontSize: 11, fontFamily: "Outfit-Medium", color: "#076B51", marginTop: 4 },
  unreadBadge: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, backgroundColor: "#076B51", alignItems: "center", justifyContent: "center" },
  unreadText: { fontSize: 11, fontFamily: "Manrope-Bold", color: "#FFFFFF" },
});
