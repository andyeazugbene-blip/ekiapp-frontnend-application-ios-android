import React, { useState } from "react";
import { ActivityIndicator, Image, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { uploadService } from "../../services/uploadService";
import { SmallImage } from "../ui/SmallImage";

export const MAX_REVIEW_PHOTOS = 4;
export interface ReviewPhoto { id: string; uri: string }

/** Photos on a review, small, in a row. */
export function ReviewPhotoRow({ uris }: { uris?: string[] }) {
  if (!uris?.length) return null;
  return (
    <View style={styles.row}>
      {uris.map((uri, at) => <SmallImage key={uri} uri={uri} style={styles.small} accessibilityLabel={`Photo ${at + 1} from this buyer`} />)}
    </View>
  );
}

interface PickerProps {
  photos: ReviewPhoto[];
  onChange: (photos: ReviewPhoto[]) => void;
  onBusy: (busy: boolean) => void;
  /** Sends one photo and gives back what the page should keep for it. */
  upload?: (uri: string, name: string, type: string) => Promise<string>;
  disabled?: boolean;
}

const uploadReview = async (uri: string, name: string, type: string) => (await uploadService.uploadReviewPhoto(uri, name, type)).assetId;

export function ReviewPhotoPicker({ photos, onChange, onBusy, upload = uploadReview, disabled }: PickerProps) {
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState("");
  const pick = async () => {
    setError("");
    const allowed = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!allowed.granted) return setError("Allow access to your photos to add one.");
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, allowsMultipleSelection: true, selectionLimit: MAX_REVIEW_PHOTOS - photos.length, quality: 0.6 });
    if (result.canceled) return;
    setAdding(true);
    onBusy(true);
    let kept = photos;
    try {
      for (const asset of result.assets.slice(0, MAX_REVIEW_PHOTOS - photos.length)) {
        const type = asset.mimeType ?? "image/jpeg";
        const id = await upload(asset.uri, asset.fileName ?? `photo-${Date.now()}.${type.split("/")[1] ?? "jpg"}`, type);
        kept = [...kept, { id, uri: asset.uri }];
        onChange(kept);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "We couldn't add that photo. Try again.");
    } finally {
      setAdding(false);
      onBusy(false);
    }
  };
  return (
    <View style={styles.box}>
      {photos.length > 0 ? (
        <View style={styles.row}>
          {photos.map((photo, at) => (
            <View key={photo.id}>
              <Image source={{ uri: photo.uri }} style={styles.small} accessibilityLabel={`Your photo ${at + 1}`} />
              {disabled ? null : (
                <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Remove photo ${at + 1}`} hitSlop={8} onPress={() => onChange(photos.filter((entry) => entry.id !== photo.id))} style={styles.remove}>
                  <Ionicons name="close" size={16} color="#FFFFFF" />
                </TouchableOpacity>
              )}
            </View>
          ))}
        </View>
      ) : null}
      {photos.length < MAX_REVIEW_PHOTOS && !disabled ? (
        <TouchableOpacity accessibilityRole="button" activeOpacity={0.8} disabled={adding} onPress={() => void pick()} style={styles.add}>
          {adding ? <ActivityIndicator color="#076B51" /> : <Ionicons name="camera-outline" size={20} color="#076B51" />}
          <Text style={styles.addText}>{adding ? "Adding..." : "Add photos"}</Text>
        </TouchableOpacity>
      ) : null}
      {error ? <Text style={styles.error} accessibilityLiveRegion="polite">{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginTop: 14, gap: 12 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 8 },
  small: { width: 68, height: 68, borderRadius: 12, backgroundColor: "#E7F4EE" },
  remove: { position: "absolute", top: -8, right: -8, width: 28, height: 28, borderRadius: 14, backgroundColor: "#282828", alignItems: "center", justifyContent: "center" },
  add: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 12, borderWidth: 1, borderStyle: "dashed", borderColor: "#076B51" },
  addText: { fontSize: 14, fontFamily: "Manrope-SemiBold", color: "#076B51" },
  error: { fontSize: 13, fontFamily: "Outfit-Regular", color: "#B42318" },
});
