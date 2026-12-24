import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { ChatMessage, useMessageStore } from "../../stores/messageStore";
import { uploadService } from "../../services/uploadService";
import { goBackOrReplace } from "../../utils/navigation";
import { RemoteImage } from "../../components/ui/RemoteImage";
import { ReportModal } from "../../components/ui/ReportModal";
import { reportService } from "../../services/reportService";
import { BackButton } from "../../components/shared/BackButton";
import { PageHeader } from "../../components/shared/PageHeader";
import { EmptyState } from "../../components/shared/PremiumBlocks";

function formatMessageTime(value: string): string {
  try {
    return new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return value;
  }
}

export default function VendorMessageChatScreen() {
  const router = useRouter();
  const { selectedConversation, messages, isLoading, isSending, sendMessage, retryFailedMessage, stopPolling } = useMessageStore();
  const [input, setInput] = useState("");
  const [sendingImage, setSendingImage] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [reportVisible, setReportVisible] = useState(false);
  const listRef = useRef<FlatList>(null);

  const conversation = selectedConversation;

  // Stop polling when leaving the screen.
  useEffect(() => {
    return () => { stopPolling(); };
  }, [stopPolling]);

  useEffect(() => {
    if (messages.length > 0) {
      setTimeout(() => listRef.current?.scrollToEnd({ animated: false }), 120);
    }
  }, [messages.length]);

  if (!conversation) {
    return (
      <SafeAreaView style={styles.empty} edges={[]}>
        <PageHeader title="Messages" back="/(vendor)/messages" />
        <EmptyState
          icon="chatbubbles-outline"
          title="Choose a conversation"
          body="Open it from your messages to read and reply."
          actionLabel="Back to messages"
          onAction={() => goBackOrReplace(router, "/(vendor)/messages" as any)}
        />
      </SafeAreaView>
    );
  }

  const onSend = async () => {
    const text = input.trim();
    if (!text || isSending) return;
    try {
      await sendMessage(conversation.id, text);
      setInput("");
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 100);
    } catch (err) {
      Alert.alert("Message not sent", err instanceof Error ? err.message : "Please try again.");
    }
  };

  const pickAndSendImage = async () => {
    if (sendingImage || isSending) return;

    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert("Photo access needed", "Photo library access is required to send an image.");
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: false,
      quality: 0.82,
    });

    if (result.canceled || !result.assets[0]?.uri) return;

    const asset = result.assets[0];
    const localUri = asset.uri;
    const fileName = asset.fileName ?? `chat-${Date.now()}.jpg`;
    const contentType = asset.mimeType ?? "image/jpeg";

    setSendingImage(true);
    try {
      const remoteImageUrl = await uploadService.uploadImage(localUri, fileName, contentType, "message");

      await sendMessage(conversation.id, {
        text: input.trim(),
        imageUrl: remoteImageUrl,
      });
      setInput("");
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 120);
    } catch (err) {
      Alert.alert("Image not sent", err instanceof Error ? err.message : "Please try again.");
    } finally {
      setSendingImage(false);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      {/* Header */}
      <View style={styles.header}>
        <BackButton fallback="/(vendor)/messages" style={{ marginRight: 12 }} />
        <RemoteImage
          uri={conversation.participantAvatar}
          style={styles.headerAvatar}
          borderRadius={22}
          fallbackIcon={conversation.participantRole === "buyer" ? "person-outline" : "storefront-outline"}
          fallbackBg="#F1F4F2"
        />
        <View style={styles.headerInfo}>
          <Text style={styles.headerName} numberOfLines={1}>{conversation.participantName}</Text>
          <Text style={styles.headerOrder}>
            {conversation.orderNumber ? `Order ${conversation.orderNumber}` : "Buyer"}
          </Text>
        </View>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="More options" onPress={() => setMenuOpen(!menuOpen)} activeOpacity={0.7} style={styles.menuButton}>
          <Ionicons name="ellipsis-vertical" size={20} color="#1F2A26" />
        </TouchableOpacity>
      </View>

      {menuOpen && (
        <View style={styles.dropdownMenu}>
          <TouchableOpacity
            style={styles.dropdownItem}
            activeOpacity={0.7}
            onPress={() => {
              setMenuOpen(false);
              setReportVisible(true);
            }}
          >
            <Ionicons name="flag-outline" size={18} color="#B42318" />
            <Text style={styles.dropdownItemTextDanger}>Report</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.dropdownItem}
            activeOpacity={0.7}
            onPress={() => {
              setMenuOpen(false);
              Alert.alert(
                "Block User",
                `Block ${conversation.participantName}? You won't receive messages from them.`,
                [
                  { text: "Cancel", style: "cancel" },
                  {
                    text: "Block",
                    style: "destructive",
                    onPress: async () => {
                      try {
                        await reportService.blockUser(conversation.participantId);
                        Alert.alert("User blocked", `${conversation.participantName} has been blocked.`);
                      } catch {
                        Alert.alert("Error", "Could not block user. Please try again.");
                      }
                    },
                  },
                ],
              );
            }}
          >
            <Ionicons name="ban-outline" size={18} color="#B42318" />
            <Text style={styles.dropdownItemTextDanger}>Block User</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Security notice */}
      <View style={styles.noticeBanner}>
        <Ionicons name="lock-closed-outline" size={14} color="#076B51" />
        <Text style={styles.noticeText}>Keep all communication on Eki for secure transactions</Text>
      </View>

      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
        {isLoading && messages.length === 0 ? (
          <View style={styles.loadingPage}>
            <ActivityIndicator color="#076B51" />
          </View>
        ) : (
          <FlatList
            removeClippedSubviews={false}
            ref={listRef}
            data={messages}
            keyExtractor={(item) => item.id}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.messageList}
            renderItem={({ item }) => (
              <MessageBubble
                message={item}
                avatarUri={conversation.participantAvatar}
                participantRole={conversation.participantRole}
                onRetry={item.failed ? () => retryFailedMessage(conversation.id, item.id) : undefined}
              />
            )}
            ListHeaderComponent={
              <View style={styles.dayLabel}>
                <Text style={styles.dayLabelText}>Today</Text>
              </View>
            }
            ListEmptyComponent={
              <Text style={styles.emptyChat}>Start the conversation by sending a message below.</Text>
            }
            onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
          />
        )}

        {/* Disclaimer */}
        <View style={styles.disclaimer}>
          <Ionicons name="information-circle-outline" size={16} color="#5F6B66" />
          <Text style={styles.disclaimerText}>Phone numbers and off-platform contact sharing are not allowed</Text>
        </View>

        {/* Input bar */}
        <View style={styles.inputBar}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Add a photo" onPress={pickAndSendImage} activeOpacity={0.7} style={styles.inputAction}>
            {sendingImage ? <ActivityIndicator color="#076B51" size="small" /> : <Ionicons name="camera-outline" size={21} color="#1F2A26" />}
          </TouchableOpacity>
          <View style={styles.inputWrap}>
            <TextInput
              value={input}
              onChangeText={setInput}
              placeholder="Type a message"
              placeholderTextColor="#6F7C76"
              style={styles.textInput}
              multiline
            />
          </View>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Send"
            onPress={onSend}
            activeOpacity={0.85}
            style={[styles.sendButton, (!input.trim() || isSending) && { opacity: 0.5 }]}
            disabled={!input.trim() || isSending}
          >
            <Ionicons name="send" size={16} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>

      <ReportModal
        visible={reportVisible}
        onClose={() => setReportVisible(false)}
        targetType="message"
        targetId={conversation.id}
        targetLabel={`Conversation with ${conversation.participantName}`}
      />
    </SafeAreaView>
  );
}

function MessageBubble({ message, avatarUri, participantRole, onRetry }: { message: ChatMessage; avatarUri?: string; participantRole: "buyer" | "vendor" | "admin"; onRetry?: () => void }) {
  const isMine = message.senderRole === "vendor";

  return (
    <View style={[styles.bubbleRow, isMine ? styles.bubbleRowRight : styles.bubbleRowLeft]}>
      {!isMine && (
        <RemoteImage
          uri={avatarUri}
          style={styles.bubbleAvatar}
          borderRadius={16}
          fallbackIcon={participantRole === "buyer" ? "person-outline" : "storefront-outline"}
          fallbackBg="#F1F4F2"
        />
      )}
      <View style={styles.bubbleContent}>
        <View style={[styles.bubble, isMine ? styles.bubbleRight : styles.bubbleLeft, message.failed && styles.bubbleFailed]}>
          {message.imageUrl ? <Image source={{ uri: message.imageUrl }} style={styles.messageImage} resizeMode="cover" /> : null}
          {message.text ? <Text style={[styles.bubbleText, message.imageUrl && styles.bubbleTextWithImage]}>{message.text}</Text> : null}
        </View>
        {message.failed ? (
          <TouchableOpacity onPress={onRetry} activeOpacity={0.7} style={styles.failedRow}>
            <Ionicons name="alert-circle" size={13} color="#B42318" />
            <Text style={styles.failedText}>Not delivered — tap to retry</Text>
          </TouchableOpacity>
        ) : (
          <Text style={[styles.bubbleTime, isMine && { textAlign: "right" }]}>{formatMessageTime(message.createdAt)}</Text>
        )}
      </View>
      {isMine && <View style={styles.bubbleAvatar}><View style={styles.bubbleAvatarInner} /></View>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#FFFFFF" },
  empty: { flex: 1, backgroundColor: "#F7F8F7" },
  loadingPage: { flex: 1, alignItems: "center", justifyContent: "center" },
  emptyChat: { fontSize: 13, fontFamily: "Outfit-Regular", color: "#5F6B66", textAlign: "center", paddingTop: 40 },
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: "#E2E9E5" },
  headerAvatar: { width: 44, height: 44, borderRadius: 22, borderWidth: 2, borderColor: "#E2E9E5", alignItems: "center", justifyContent: "center", marginRight: 10 },
  headerInfo: { flex: 1 },
  headerName: { fontSize: 16, fontFamily: "Manrope-Bold", color: "#1F2A26" },
  headerOrder: { fontSize: 12, fontFamily: "Outfit-Regular", color: "#5F6B66", marginTop: 2 },
  noticeBanner: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 10, backgroundColor: "#E7F4EE", marginHorizontal: 16, marginTop: 10, borderRadius: 10 },
  noticeText: { fontSize: 12, fontFamily: "Outfit-Medium", color: "#076B51" },
  messageList: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 },
  dayLabel: { alignItems: "center", marginBottom: 16 },
  dayLabelText: { fontSize: 12, fontFamily: "Outfit-Regular", color: "#5F6B66" },
  bubbleRow: { flexDirection: "row", alignItems: "flex-end", marginBottom: 14, gap: 8 },
  bubbleRowLeft: { justifyContent: "flex-start" },
  bubbleRowRight: { justifyContent: "flex-end" },
  bubbleAvatar: { width: 32, height: 32, borderRadius: 16, borderWidth: 1.5, borderColor: "#E2E9E5", alignItems: "center", justifyContent: "center" },
  bubbleAvatarInner: { width: 26, height: 26, borderRadius: 13, backgroundColor: "#E2E9E5" },
  bubbleContent: { maxWidth: "72%" },
  bubble: { borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10 },
  bubbleLeft: { backgroundColor: "#F1F4F2", borderBottomLeftRadius: 4 },
  bubbleRight: { backgroundColor: "#E7F4EE", borderBottomRightRadius: 4 },
  bubbleText: { fontSize: 14, fontFamily: "Outfit-Regular", color: "#1F2A26", lineHeight: 20 },
  bubbleTextWithImage: { marginTop: 10 },
  messageImage: { width: 190, height: 190, borderRadius: 12, backgroundColor: "#E2E9E5" },
  bubbleTime: { fontSize: 10, fontFamily: "Outfit-Regular", color: "#5F6B66", marginTop: 4, marginHorizontal: 4 },
  bubbleFailed: { opacity: 0.6, borderWidth: 1, borderColor: "#B42318" },
  failedRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 4, marginHorizontal: 4 },
  failedText: { fontSize: 10.5, fontFamily: "Outfit-Regular", color: "#B42318" },
  disclaimer: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 20, paddingVertical: 10, backgroundColor: "#F1F4F2", marginHorizontal: 16, borderRadius: 8 },
  disclaimerText: { flex: 1, fontSize: 11, fontFamily: "Outfit-Regular", color: "#5F6B66" },
  inputBar: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingVertical: 10, gap: 8, borderTopWidth: 1, borderTopColor: "#E2E9E5" },
  inputAction: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  inputWrap: { flex: 1, flexDirection: "row", alignItems: "center", backgroundColor: "#F1F4F2", borderRadius: 22, paddingHorizontal: 12, paddingVertical: 8, gap: 8 },
  textInput: { flex: 1, fontSize: 14, fontFamily: "Outfit-Regular", color: "#1F2A26", maxHeight: 80 },
  sendButton: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: "#076B51" },
  menuButton: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  dropdownMenu: { position: "absolute", top: 70, right: 16, backgroundColor: "#FFFFFF", borderRadius: 14, paddingVertical: 6, minWidth: 170, shadowColor: "#000", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.12, shadowRadius: 12, elevation: 8, zIndex: 100 },
  dropdownItem: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingVertical: 12 },
  dropdownItemTextDanger: { fontSize: 15, fontFamily: "Outfit-Medium", color: "#B42318" },
});
