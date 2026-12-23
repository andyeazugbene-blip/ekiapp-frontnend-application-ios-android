import React, { useCallback, useState } from "react";
import { Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { Tick } from "../../components/home-cook/KitchenInputs";
import { ReviewPhotoPicker, ReviewPhotoRow, type ReviewPhoto } from "../../components/home-cook/ReviewPhotos";
import { reviewService, type OrderReview } from "../../services/reviewService";
import { goBackOrReplace } from "../../utils/navigation";

const REVIEW_STATE = {
  PENDING: "We check every review before it shows.",
  APPROVED: "It shows on the store page.",
  HIDDEN: "It isn't showing right now.",
  REJECTED: "It broke our review rules, so it isn't showing.",
} as const;

type Params = { orderId?: string; vendorId?: string; productId?: string };

/** Tabs keep a screen alive, so each order gets a form of its own. */
export default function LeaveReviewScreen() {
  const { orderId, vendorId, productId } = useLocalSearchParams<Params>();
  return <ReviewForm key={orderId ?? ""} orderId={orderId} vendorId={vendorId} productId={productId} />;
}

function ReviewForm({ orderId, vendorId, productId }: Params) {
  const router = useRouter();

  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [known, setKnown] = useState<OrderReview | null>(null);
  const [shareOk, setShareOk] = useState(false);
  const [shareNote, setShareNote] = useState("");
  const [photos, setPhotos] = useState<ReviewPhoto[]>([]);
  const [adding, setAdding] = useState(false);
  const [dish, setDish] = useState(productId ?? "");

  // An older server doesn't know this address. The form then works as it always has.
  useFocusEffect(useCallback(() => {
    if (!orderId) return;
    let gone = false;
    reviewService.forOrder(orderId).then((answer) => {
      if (gone) return;
      setKnown(answer);
      setShareOk(answer.review?.shareOk ?? false);
    }).catch(() => {});
    return () => { gone = true; };
  }, [orderId]));

  const changeShare = async (on: boolean) => {
    if (!known?.review) return;
    setShareOk(on);
    setShareNote("");
    try {
      await reviewService.setShare(known.review.id, on);
      setShareNote(on ? "Saved. Your words can be shared." : "Saved. Your words won't be used in new posts.");
    } catch {
      setShareOk(!on);
      setShareNote("That didn't save. Try again.");
    }
  };

  const handleSubmit = async () => {
    setError("");
    if (rating === 0) {
      setError("Please select a rating.");
      return;
    }
    if (!comment.trim()) {
      setError("Please write a short review.");
      return;
    }
    if (!orderId) {
      setError("Missing order reference.");
      return;
    }

    setSubmitting(true);
    try {
      await reviewService.submitReview({
        orderId,
        vendorId: vendorId || undefined,
        productId: dish || (known?.dishes?.length === 1 ? known.dishes[0].id : undefined),
        rating,
        comment: comment.trim(),
        ...(known?.sharing ? { shareOk } : {}),
        ...(photos.length > 0 ? { photoIds: photos.map((photo) => photo.id) } : {}),
      });
      Alert.alert("Review sent", "Thank you. We check every review before it shows.", [
        { text: "OK", onPress: () => goBackOrReplace(router, "/(buyer)/orders" as any) },
      ]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not submit review.";
      const lower = msg.toLowerCase();
      if (lower.includes("already") || msg.includes("409")) {
        setError("You have already reviewed this order.");
      } else if (msg.includes("403") || lower.includes("not eligible") || lower.includes("forbidden")) {
        setError("Reviews are only allowed after delivery is confirmed.");
      } else if (msg.includes("401") || lower.includes("session expired")) {
        setError("Please log in again to leave a review.");
      } else if (msg.includes("400") || lower.includes("rating") || lower.includes("invalid")) {
        setError("Please pick a rating between 1 and 5 and add a comment.");
      } else if (msg.includes("404") || lower.includes("not found")) {
        setError("Reviews are not yet available on this server.");
      } else {
        setError(msg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const header = (title: string) => (
    <View style={styles.header}>
      <TouchableOpacity onPress={() => goBackOrReplace(router, "/(buyer)/orders" as any)} activeOpacity={0.85} accessibilityLabel="Go back" accessibilityRole="button" style={styles.backButton}>
        <Ionicons name="arrow-back" size={20} color="#282828" />
      </TouchableOpacity>
      <Text style={styles.headerTitle}>{title}</Text>
    </View>
  );

  if (known?.review) {
    const written = known.review;
    return (
      <SafeAreaView style={styles.container} edges={["top"]}>
        {header("Your review")}
        <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.scrollContent}>
          <View style={styles.card}>
            <View style={styles.starsRow} accessible accessibilityLabel={`${written.rating} out of 5 stars`}>
              {[1, 2, 3, 4, 5].map((star) => <Ionicons key={star} name={star <= written.rating ? "star" : "star-outline"} size={28} color={star <= written.rating ? "#D97706" : "#E0E0E0"} />)}
            </View>
            {written.comment ? <Text style={styles.words}>{written.comment}</Text> : null}
            <ReviewPhotoRow uris={written.photos} />
            <Text style={styles.ratingLabel}>{REVIEW_STATE[written.status]}</Text>
            {known.sharing && written.comment ? <Tick label={known.wording} on={shareOk} onChange={changeShare} /> : null}
            {shareNote ? <Text style={styles.note} accessibilityLiveRegion="polite">{shareNote}</Text> : null}
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      {header("Share a review")}

      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>{known?.meal ? "How was your meal?" : "How was your order?"}</Text>

          {/* Star rating */}
          <View style={styles.starsRow}>
            {[1, 2, 3, 4, 5].map((star) => (
              <TouchableOpacity key={star} onPress={() => setRating(star)} activeOpacity={0.7} accessibilityRole="button" accessibilityLabel={`${star} ${star === 1 ? "star" : "stars"}`}>
                <Ionicons
                  name={star <= rating ? "star" : "star-outline"}
                  size={36}
                  color={star <= rating ? "#D97706" : "#E0E0E0"}
                />
              </TouchableOpacity>
            ))}
          </View>
          <Text style={styles.ratingLabel}>
            {rating === 0 ? "Tap to rate" : rating <= 2 ? "Could be better" : rating <= 3 ? "Good" : rating <= 4 ? "Great" : "Excellent!"}
          </Text>

          {/* Comment */}
          {(known?.dishes?.length ?? 0) > 1 ? (
            <View style={styles.dishes}>
              <Text style={styles.fieldLabel}>What is it about?</Text>
              <View style={styles.chips}>
                {[{ id: "", name: "The whole order" }, ...(known?.dishes ?? [])].map((entry) => (
                  <TouchableOpacity key={entry.id} accessibilityRole="radio" aria-checked={dish === entry.id} activeOpacity={0.8} onPress={() => setDish(entry.id)} style={[styles.chip, dish === entry.id && styles.chipOn]}>
                    <Text style={[styles.chipText, dish === entry.id && styles.chipTextOn]}>{entry.name}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          ) : null}
          <Text style={styles.fieldLabel}>What did you love?</Text>
          <TextInput
            value={comment}
            onChangeText={setComment}
            placeholder="Share your experience with this order..."
            placeholderTextColor="#858585"
            multiline
            numberOfLines={5}
            textAlignVertical="top"
            style={styles.textArea}
          />

          {known?.dishes ? <ReviewPhotoPicker photos={photos} onChange={setPhotos} onBusy={setAdding} /> : null}
          {known?.sharing ? <View style={styles.share}><Tick label={known.wording} on={shareOk} onChange={setShareOk} /></View> : null}

          <Text style={styles.onlyReal}>Reviews come from completed orders only.</Text>
          {error ? <Text style={styles.errorText}>{error}</Text> : null}
        </View>

        <TouchableOpacity
          onPress={handleSubmit}
          activeOpacity={0.85}
          style={[styles.submitBtn, (submitting || adding || rating === 0) && { opacity: 0.6 }]}
          disabled={submitting || adding || rating === 0}
        >
          <Text style={styles.submitBtnText}>{submitting ? "Sending..." : "Post review"}</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F9F9F9" },
  header: { flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 16, gap: 12 },
  backButton: { width: 44, height: 44, borderRadius: 22, backgroundColor: "#F4F4F4", alignItems: "center", justifyContent: "center" },
  headerTitle: { fontSize: 22, fontFamily: "Manrope-Bold", color: "#282828" },
  scrollContent: { paddingHorizontal: 20, paddingBottom: 40 },
  card: { backgroundColor: "#FFFFFF", borderRadius: 24, padding: 24, marginBottom: 20 },
  sectionTitle: { fontSize: 18, fontFamily: "Manrope-Bold", color: "#282828", marginBottom: 16, textAlign: "center" },
  starsRow: { flexDirection: "row", justifyContent: "center", gap: 8, marginBottom: 8 },
  ratingLabel: { fontSize: 13, fontFamily: "Outfit-Regular", color: "#858585", textAlign: "center", marginBottom: 24 },
  fieldLabel: { fontSize: 14, fontFamily: "Outfit-Medium", color: "#858585", marginBottom: 8 },
  textArea: { backgroundColor: "#F4F4F4", borderRadius: 12, minHeight: 120, paddingHorizontal: 16, paddingVertical: 14, fontSize: 14, fontFamily: "Outfit-Regular", color: "#282828" },
  share: { marginTop: 14 },
  dishes: { marginBottom: 18 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: { minHeight: 44, justifyContent: "center", paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, borderColor: "#D5D9DC", backgroundColor: "#FFFFFF" },
  chipOn: { borderColor: "#076B51", backgroundColor: "#EAF6F2" },
  chipText: { fontSize: 14, fontFamily: "Outfit-Regular", color: "#282828" },
  chipTextOn: { fontFamily: "Manrope-SemiBold", color: "#076B51" },
  onlyReal: { fontSize: 13, fontFamily: "Outfit-Regular", color: "#4B5157", marginTop: 14 },
  words: { fontSize: 15, lineHeight: 22, fontFamily: "Outfit-Regular", color: "#282828", textAlign: "center", marginBottom: 12 },
  note: { fontSize: 13, fontFamily: "Outfit-Regular", color: "#076B51", marginTop: 8 },
  errorText: { fontSize: 13, fontFamily: "Outfit-Regular", color: "#FB6363", textAlign: "center", marginTop: 12 },
  submitBtn: { height: 56, borderRadius: 14, backgroundColor: "#076B51", alignItems: "center", justifyContent: "center" },
  submitBtnText: { fontSize: 16, fontFamily: "Manrope-SemiBold", color: "#FFFFFF" },
});
