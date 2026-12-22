import React, { useRef, useState } from "react";
import { Modal, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useNavigation } from "expo-router";
import { usePreventRemove } from "expo-router/react-navigation";

type NavAction = Parameters<Parameters<typeof usePreventRemove>[1]>[0]["data"]["action"];

/**
 * "Leave without saving?" for a form. Covers the back arrow, the phone's back
 * button and the swipe. `values` is everything the person can change.
 *
 * Call `loaded(filled)` after loading: `filled` says the fields were just
 * replaced by what is stored. Call `saved()` once the answers are stored.
 */
export function useUnsaved(values: unknown[]): { loaded: (filled: boolean) => void; saved: () => void; prompt: React.ReactNode } {
  const navigation = useNavigation();
  const now = JSON.stringify(values);
  const start = useRef<string | null>(null);
  /** The next render holds the freshly filled fields, so it becomes the starting point. */
  const take = useRef(false);
  const [, redraw] = useState(0);
  /** Set by saved(), so leaving in the same tick isn't stopped by the render before it. */
  const free = useRef(false);
  const [held, setHeld] = useState<NavAction | null>(null);
  if (take.current) {
    take.current = false;
    start.current = now;
  }
  const dirty = start.current !== null && now !== start.current;
  if (dirty) free.current = false;

  usePreventRemove(dirty, ({ data }) => (free.current ? navigation.dispatch(data.action) : setHeld(data.action)));

  const leave = () => {
    const action = held;
    setHeld(null);
    if (action) navigation.dispatch(action);
  };
  return {
    loaded: (filled) => {
      if (!filled && start.current !== null) return;
      take.current = true;
      redraw((count) => count + 1);
    },
    saved: () => {
      start.current = now;
      free.current = true;
    },
    prompt: (
      <Modal visible={held !== null} transparent animationType="fade" onRequestClose={() => setHeld(null)}>
        <View style={styles.shade}>
          <View style={styles.card} accessibilityViewIsModal>
            <Text style={styles.title} accessibilityRole="header">Leave without saving?</Text>
            <Text style={styles.body}>What you changed here will be lost.</Text>
            <TouchableOpacity accessibilityRole="button" activeOpacity={0.86} onPress={() => setHeld(null)} style={styles.stay}>
              <Text style={styles.stayText}>Keep editing</Text>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" activeOpacity={0.86} onPress={leave} style={styles.leave}>
              <Text style={styles.leaveText}>Leave</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    ),
  };
}

const styles = StyleSheet.create({
  shade: { flex: 1, justifyContent: "center", padding: 24, backgroundColor: "rgba(0,0,0,0.45)" },
  card: { width: "100%", maxWidth: 420, alignSelf: "center", borderRadius: 20, padding: 22, backgroundColor: "#FFFFFF" },
  title: { fontSize: 19, fontFamily: "Manrope-Bold", color: "#282828" },
  body: { marginTop: 6, marginBottom: 18, fontSize: 15, lineHeight: 21, fontFamily: "Outfit-Regular", color: "#4B5157" },
  stay: { minHeight: 50, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: "#076B51" },
  stayText: { fontSize: 15, fontFamily: "Manrope-SemiBold", color: "#FFFFFF" },
  leave: { minHeight: 48, marginTop: 6, alignItems: "center", justifyContent: "center" },
  leaveText: { fontSize: 15, fontFamily: "Manrope-SemiBold", color: "#B42318" },
});
