import React, { useState, type ReactNode } from "react";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";

import { uploadService } from "../../services/uploadService";
import { addDays, type TimeWindow } from "../../services/kitchenService";
import { ErrorText, FieldTitle, Hint, LinkButton, TextField } from "./SetupUI";
import { SmallImage } from "../ui/SmallImage";

export function Card({ children }: { children: ReactNode }) {
  return <View style={styles.card}>{children}</View>;
}

/** One tick box with its own label, for yes or no answers. */
export function Tick({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <TouchableOpacity accessibilityRole="checkbox" aria-checked={on} activeOpacity={0.8} onPress={() => onChange(!on)} style={styles.tick}>
      <Ionicons name={on ? "checkbox" : "square-outline"} size={24} color={on ? "#076B51" : "#5F6B66"} />
      <Text style={styles.tickText}>{label}</Text>
    </TouchableOpacity>
  );
}

const toMinutes = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));
const toClock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** Moves a time in half hours, so nobody has to type one. */
export function TimeStepper({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const move = (step: number) => onChange(toClock(Math.min(1410, Math.max(0, toMinutes(value) + step))));
  return (
    <View style={styles.flex}>
      <Text style={styles.small}>{label}</Text>
      <View style={styles.stepper}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${label}: earlier`} onPress={() => move(-30)} style={styles.step}>
          <Ionicons name="remove" size={20} color="#076B51" />
        </TouchableOpacity>
        <Text style={styles.time} accessibilityLabel={`${label} ${value}`} accessibilityLiveRegion="polite">{value}</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${label}: later`} onPress={() => move(30)} style={styles.step}>
          <Ionicons name="add" size={20} color="#076B51" />
        </TouchableOpacity>
      </View>
    </View>
  );
}

export interface WindowDraft { key: string; from: string; to: string; maxOrders: string }
let windowKey = 0;
export const draftWindows = (windows: TimeWindow[]): WindowDraft[] =>
  windows.map((window) => ({ key: `w${++windowKey}`, from: window.from, to: window.to, maxOrders: window.maxOrders ? String(window.maxOrders) : "" }));

/** `start` is where the first time begins. */
export function WindowsEditor({ windows, onChange, start = "16:00" }: { windows: WindowDraft[]; start?: string; onChange: (windows: WindowDraft[]) => void }) {
  const set = (key: string, change: Partial<WindowDraft>) => onChange(windows.map((window) => (window.key === key ? { ...window, ...change } : window)));
  const add = () => {
    const last = windows[windows.length - 1];
    const from = last ? toClock(Math.min(1380, toMinutes(last.to))) : start;
    onChange([...windows, { key: `w${++windowKey}`, from, to: toClock(Math.min(1410, toMinutes(from) + 120)), maxOrders: "" }]);
  };
  return (
    <View style={styles.stack}>
      {windows.map((window, index) => (
        <Card key={window.key}>
          <View style={styles.row}>
            <TimeStepper label="From" value={window.from} onChange={(from) => set(window.key, { from })} />
            <TimeStepper label="To" value={window.to} onChange={(to) => set(window.key, { to })} />
          </View>
          <TextField label="Most orders in this time (optional)" value={window.maxOrders} onChange={(maxOrders) => set(window.key, { maxOrders })} keyboardType="number-pad" placeholder="No limit" maxLength={4} />
          <LinkButton title={`Remove time ${index + 1}`} onPress={() => onChange(windows.filter((entry) => entry.key !== window.key))} />
        </Card>
      ))}
      <AddButton title={windows.length === 0 ? "Add a time" : "Add another time"} onPress={add} />
    </View>
  );
}

export function AddButton({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <TouchableOpacity accessibilityRole="button" activeOpacity={0.8} onPress={onPress} style={styles.add}>
      <Ionicons name="add" size={20} color="#076B51" />
      <Text style={styles.addText}>{title}</Text>
    </TouchableOpacity>
  );
}

/** One main photo. Keeps the old one until the new one has finished uploading. */
export function PhotoField({ uri, onChange, onBusy }: { uri: string | null; onChange: (uri: string) => void; onBusy: (busy: boolean) => void }) {
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pick = async () => {
    setError(null);
    try {
      const allowed = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!allowed.granted) return setError("Allow access to your photos to add one.");
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, allowsEditing: true, aspect: [4, 3], quality: 0.8 });
      const asset = result.canceled ? null : result.assets[0];
      if (!asset) return;
      if (asset.width > 0 && asset.width < 600) return setError("This photo is too small to look good on your store. Try another.");
      setPreview(asset.uri);
      onBusy(true);
      const type = asset.mimeType ?? "image/jpeg";
      onChange(await uploadService.uploadImage(asset.uri, asset.fileName ?? `meal-${Date.now()}.${type.split("/")[1] ?? "jpg"}`, type, "products"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "We couldn't add that photo. Try again.");
    } finally {
      setPreview(null);
      onBusy(false);
    }
  };
  const shown = preview ?? uri;
  return (
    <View style={styles.stackSmall}>
      <FieldTitle>Photo</FieldTitle>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={shown ? "Change photo" : "Add a photo"} activeOpacity={0.85} disabled={preview !== null} onPress={() => void pick()} style={styles.photo}>
        {shown ? <SmallImage uri={shown} size="full" style={styles.photoImage} resizeMode="cover" /> : null}
        {preview ? (
          <View style={styles.photoCover}><ActivityIndicator color="#FFFFFF" /></View>
        ) : shown ? (
          <View style={styles.photoTag}><Text style={styles.photoTagText}>Change photo</Text></View>
        ) : (
          <View style={styles.photoEmpty}>
            <Ionicons name="camera-outline" size={28} color="#076B51" />
            <Text style={styles.addText}>Add a photo</Text>
          </View>
        )}
      </TouchableOpacity>
      {error ? <ErrorText>{error}</ErrorText> : <Hint>Natural light works best. Use a real photo of your own food.</Hint>}
    </View>
  );
}

const HEADS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const monthTitle = (month: string, locale?: string): string => {
  const options: Intl.DateTimeFormatOptions = { month: "long", year: "numeric", timeZone: "UTC" };
  const date = new Date(`${month}-01T00:00:00Z`);
  try {
    return date.toLocaleDateString(locale, options);
  } catch {
    return date.toLocaleDateString(undefined, options);
  }
};
export const moveMonth = (month: string, by: number): string => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)) - 1 + by, 1)).toISOString().slice(0, 7);

export interface DayLook { dot?: string; note?: string; muted?: boolean; label?: string }

/** A month of days. Used to look at the kitchen's calendar and to choose a date. */
export function MonthGrid({ month, onMonth, selected, onSelect, today, look, locale, allowPast }: {
  month: string;
  onMonth: (month: string) => void;
  selected: string | null;
  onSelect: (day: string) => void;
  today: string;
  look?: (day: string) => DayLook;
  locale?: string;
  allowPast?: boolean;
}) {
  const first = `${month}-01`;
  const blanks = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate();
  const cells: (string | null)[] = [...Array.from({ length: blanks }, () => null), ...Array.from({ length: count }, (_, index) => addDays(first, index))];
  while (cells.length % 7) cells.push(null);
  return (
    <Card>
      <View style={styles.monthTop}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Month before" onPress={() => onMonth(moveMonth(month, -1))} style={styles.step}>
          <Ionicons name="chevron-back" size={20} color="#076B51" />
        </TouchableOpacity>
        <Text style={styles.month} accessibilityRole="header">{monthTitle(month, locale)}</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Next month" onPress={() => onMonth(moveMonth(month, 1))} style={styles.step}>
          <Ionicons name="chevron-forward" size={20} color="#076B51" />
        </TouchableOpacity>
      </View>
      <View style={styles.week}>{HEADS.map((head) => <Text key={head} style={styles.head}>{head}</Text>)}</View>
      {Array.from({ length: cells.length / 7 }, (_, row) => (
        <View key={row} style={styles.week}>
          {cells.slice(row * 7, row * 7 + 7).map((day, index) => {
            if (!day) return <View key={index} style={styles.day} />;
            const face = look?.(day) ?? {};
            const off = !allowPast && day < today;
            const on = day === selected;
            return (
              <TouchableOpacity key={day} accessibilityRole="button" aria-selected={on} accessibilityLabel={[`${Number(day.slice(8))} ${monthTitle(month, locale)}`, face.label].filter(Boolean).join(", ")} disabled={off} onPress={() => onSelect(day)} style={[styles.day, on && styles.dayOn, day === today && !on && styles.dayToday]}>
                <Text style={[styles.dayText, (off || face.muted) && styles.dayMuted, on && styles.dayTextOn]}>{Number(day.slice(8))}</Text>
                {face.note ? <Text style={[styles.dayNote, on && styles.dayTextOn]}>{face.note}</Text> : face.dot ? <View style={[styles.dot, { backgroundColor: on ? "#FFFFFF" : face.dot }]} /> : <View style={styles.dot} />}
              </TouchableOpacity>
            );
          })}
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  stack: { gap: 12 },
  stackSmall: { gap: 8 },
  card: { backgroundColor: "#FFFFFF", borderRadius: 16, borderWidth: 1, borderColor: "#E2E9E5", padding: 16, gap: 12 },
  row: { flexDirection: "row", gap: 12 },
  small: { color: "#5F6B66", fontFamily: "Outfit-Medium", fontSize: 13, marginBottom: 6 },
  tick: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44 },
  tickText: { flex: 1, color: "#1F2A26", fontFamily: "Outfit-Medium", fontSize: 14, lineHeight: 20 },
  stepper: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderRadius: 12, borderWidth: 1, borderColor: "#E2E9E5", backgroundColor: "#FFFFFF" },
  step: { width: 44, height: 46, alignItems: "center", justifyContent: "center" },
  time: { color: "#1F2A26", fontFamily: "Manrope-Bold", fontSize: 15 },
  add: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, minHeight: 50, borderRadius: 14, borderWidth: 1.5, borderStyle: "dashed", borderColor: "#076B51", backgroundColor: "#E7F4EE", paddingHorizontal: 16 },
  addText: { color: "#076B51", fontFamily: "Manrope-SemiBold", fontSize: 14 },
  photo: { width: "100%", aspectRatio: 4 / 3, maxHeight: 280, borderRadius: 16, overflow: "hidden", borderWidth: 1.5, borderColor: "#E2E9E5", backgroundColor: "#FFFFFF" },
  photoImage: { width: "100%", height: "100%" },
  photoCover: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(0,0,0,0.4)", alignItems: "center", justifyContent: "center" },
  photoTag: { position: "absolute", right: 12, bottom: 12, backgroundColor: "rgba(0,0,0,0.65)", borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 },
  photoTagText: { color: "#FFFFFF", fontFamily: "Manrope-SemiBold", fontSize: 13 },
  photoEmpty: { flex: 1, alignItems: "center", justifyContent: "center", gap: 8 },
  monthTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  month: { color: "#1F2A26", fontFamily: "Manrope-Bold", fontSize: 16 },
  week: { flexDirection: "row" },
  head: { flex: 1, textAlign: "center", color: "#5F6B66", fontFamily: "Outfit-Medium", fontSize: 12 },
  day: { flex: 1, height: 48, alignItems: "center", justifyContent: "center", borderRadius: 12, gap: 3 },
  dayOn: { backgroundColor: "#076B51" },
  dayToday: { borderWidth: 1.5, borderColor: "#076B51" },
  dayText: { color: "#1F2A26", fontFamily: "Outfit-Medium", fontSize: 15 },
  dayTextOn: { color: "#FFFFFF" },
  dayMuted: { color: "#5F6B66" },
  dayNote: { color: "#076B51", fontFamily: "Outfit-Medium", fontSize: 10 },
  dot: { width: 6, height: 6, borderRadius: 3 },
});
