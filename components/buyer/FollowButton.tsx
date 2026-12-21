import React, { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { followService } from "../../services/followService";
import { useAuthStore } from "../../stores/authStore";

/**
 * Follow or unfollow a store. A visitor who isn't signed in is asked to sign
 * in and comes back to `returnTo`. Shows nothing on your own store, or while
 * following is switched off in Admin.
 */
export function FollowButton({ vendorId, vendorUserId, returnTo }: {
  vendorId: string;
  vendorUserId?: string;
  returnTo: string;
}) {
  const router = useRouter();
  const userId = useAuthStore((s) => s.user?.id);
  const [following, setFollowing] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setFollowing(null);
    setError("");
    if (!userId) return;
    let active = true;
    followService
      .status(vendorId)
      .then((status) => { if (active && status.available) setFollowing(status.following); })
      // An older server has no such address. The store works without the button.
      .catch(() => undefined);
    return () => { active = false; };
  }, [userId, vendorId]);

  if (userId && (following === null || userId === vendorUserId)) return null;

  const toggle = async () => {
    if (!userId) {
      router.push({ pathname: "/(auth)/login", params: { redirect: returnTo } } as any);
      return;
    }
    setSaving(true);
    setError("");
    try {
      const next = following ? await followService.unfollow(vendorId) : await followService.follow(vendorId);
      setFollowing(next.following);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const on = following === true;
  return (
    <View>
      <TouchableOpacity
        onPress={toggle}
        disabled={saving}
        activeOpacity={0.86}
        accessibilityRole="button"
        accessibilityState={{ selected: on, busy: saving }}
        accessibilityLabel={on ? "Following. Tap to unfollow this store" : "Follow this store"}
        style={[styles.button, on && styles.buttonOn]}
      >
        {saving ? (
          <ActivityIndicator size="small" color={on ? "#FFFFFF" : "#076B51"} />
        ) : (
          <Ionicons name={on ? "checkmark" : "add"} size={18} color={on ? "#FFFFFF" : "#076B51"} />
        )}
        <Text style={[styles.label, on && styles.labelOn]}>{on ? "Following" : "Follow"}</Text>
      </TouchableOpacity>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  button: { alignSelf: "flex-start", minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 18, borderRadius: 999, borderWidth: 1, borderColor: "#076B51", backgroundColor: "#FFFFFF" },
  buttonOn: { backgroundColor: "#076B51" },
  label: { fontSize: 14, fontFamily: "Manrope-SemiBold", color: "#076B51" },
  labelOn: { color: "#FFFFFF" },
  error: { marginTop: 6, fontSize: 12, fontFamily: "Outfit-Regular", color: "#B42318" },
});
