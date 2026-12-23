import { newId, type GroupKind } from "../services/kitchenService";

/** A meal while it is being typed: prices stay as text until they are saved. */
export interface SizeDraft {
  id: string;
  label: string;
  price: string;
  portions: string;
  available: boolean;
}
export interface OptionDraft {
  id: string;
  label: string;
  price: string;
  priceBySize: Record<string, string>;
  allergens: string[];
  portions: number;
  available: boolean;
  notWith: string[];
}
export interface GroupDraft {
  id: string;
  name: string;
  kind: GroupKind;
  min: number;
  max: number;
  options: OptionDraft[];
}

export const newOption = (): OptionDraft => ({ id: newId(), label: "", price: "", priceBySize: {}, allergens: [], portions: 0, available: true, notWith: [] });
/** Adds the value, or takes it out if it is already there. */
export const flip = <T extends string>(list: T[], value: T): T[] => (list.includes(value) ? list.filter((entry) => entry !== value) : [...list, value]);
