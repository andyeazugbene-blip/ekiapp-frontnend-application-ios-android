import React, { useState } from "react";
import { StyleSheet, View } from "react-native";

import { newOption, flip, type GroupDraft, type OptionDraft, type SizeDraft } from "../../utils/mealDraft";
import { AddButton, Card, Tick } from "./KitchenInputs";
import { Chips, FieldTitle, LinkButton, TextField } from "./SetupUI";

const RULES = { ONE: { min: 1, max: 1 }, MAYBE: { min: 0, max: 1 }, ANY: { min: 0, max: 10 } } as const;
const RULE_OPTIONS = [
  { value: "ONE", label: "Must choose one" },
  { value: "MAYBE", label: "One, if they want" },
  { value: "ANY", label: "As many as they want" },
];

/** One thing the buyer chooses, such as a protein, with its options and extra prices. */
export function ChoiceGroupCard({ group, sizes, allGroups, symbol, allergenItems, onChange, onRemove }: {
  group: GroupDraft;
  sizes: SizeDraft[];
  allGroups: GroupDraft[];
  symbol: string;
  allergenItems: { value: string; label: string }[];
  onChange: (change: Partial<GroupDraft>) => void;
  onRemove: () => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const set = (id: string, change: Partial<OptionDraft>) => onChange({ options: group.options.map((option) => (option.id === id ? { ...option, ...change } : option)) });
  const others = (id: string) => allGroups.flatMap((entry) => entry.options).filter((option) => option.id !== id && option.label.trim());
  const rule = group.min === 1 && group.max === 1 ? "ONE" : group.min === 0 && group.max === 1 ? "MAYBE" : "ANY";

  return (
    <Card>
      <TextField label="What does the buyer choose?" value={group.name} onChange={(name) => onChange({ name })} placeholder="Protein" maxLength={60} />
      <Chips label="How many can they choose" options={RULE_OPTIONS} selected={[rule]} onToggle={(value) => onChange(RULES[value as keyof typeof RULES])} />
      {group.options.map((option, index) => {
        const name = option.label.trim() || `option ${index + 1}`;
        const facts = [option.allergens.length ? `Contains ${option.allergens.join(", ")}` : "", option.available ? "" : "Sold out"].filter(Boolean).join(" · ");
        const rivals = others(option.id);
        return (
          <View key={option.id} style={styles.option}>
            <View style={styles.row}>
              <View style={styles.wide}><TextField label={`Option ${index + 1}`} value={option.label} onChange={(label) => set(option.id, { label })} placeholder="Chicken" maxLength={60} /></View>
              <View style={styles.flex}><TextField label={`Extra (${symbol})`} value={option.price} onChange={(price) => set(option.id, { price })} placeholder="0" keyboardType="decimal-pad" /></View>
            </View>
            <LinkButton title={open === option.id ? `Close ${name}` : facts ? `${facts} · Change` : `Allergens and more for ${name}`} onPress={() => setOpen(open === option.id ? null : option.id)} />
            {open === option.id ? (
              <View style={styles.more}>
                <FieldTitle>{`Allergens in ${name}`}</FieldTitle>
                <Chips label={`Allergens in ${name}`} options={allergenItems} selected={option.allergens} onToggle={(value) => set(option.id, { allergens: flip(option.allergens, value) })} />
                {sizes.length > 1
                  ? sizes.map((size) => (
                      <TextField
                        key={size.id}
                        label={`Extra for ${size.label.trim() || "this size"} (${symbol}), if different`}
                        value={option.priceBySize[size.id] ?? ""}
                        onChange={(value) => set(option.id, { priceBySize: { ...option.priceBySize, [size.id]: value } })}
                        placeholder={option.price || "0"}
                        keyboardType="decimal-pad"
                      />
                    ))
                  : null}
                {rivals.length > 0 ? (
                  <>
                    <FieldTitle>Can't be ordered with</FieldTitle>
                    <Chips label="Can't be ordered with" options={rivals.map((other) => ({ value: other.id, label: other.label }))} selected={option.notWith} onToggle={(value) => set(option.id, { notWith: flip(option.notWith, value) })} />
                  </>
                ) : null}
                <Tick label="Sold out for now" on={!option.available} onChange={(out) => set(option.id, { available: !out })} />
                {group.options.length > 1 ? <LinkButton title={`Remove ${name}`} onPress={() => onChange({ options: group.options.filter((entry) => entry.id !== option.id) })} /> : null}
              </View>
            ) : null}
          </View>
        );
      })}
      <AddButton title="Add an option" onPress={() => onChange({ options: [...group.options, newOption()] })} />
      <LinkButton title={`Remove ${group.name.trim() || "this choice"}`} onPress={onRemove} />
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  wide: { flex: 1.6 },
  row: { flexDirection: "row", gap: 10 },
  option: { borderTopWidth: 1, borderTopColor: "#E2E9E5", paddingTop: 12 },
  more: { gap: 12, paddingVertical: 8 },
});
