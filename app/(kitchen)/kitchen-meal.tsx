import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, TouchableOpacity, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";

import { useAllowancePrompt } from "../../components/home-cook/AllowancePrompt";
import { AddButton, Card, PhotoField, Tick } from "../../components/home-cook/KitchenInputs";
import { AskFirst, Row } from "../../components/home-cook/KitchenRows";
import { ChoiceGroupCard } from "../../components/home-cook/ChoiceGroupCard";
import { Chips, ChoiceCard, FieldTitle, Heading, Hint, LinkButton, Notice, SetupScreen, TextField } from "../../components/home-cook/SetupUI";
import { useUnsaved } from "../../components/home-cook/Unsaved";
import { DatePickerField } from "../../components/shared/DatePickerField";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { METHOD_COPY, homeCookService, type HomeCookState } from "../../services/homeCookService";
import { fromCents, kitchenService, moneySign, newId, toCents, toCount, type GroupKind, type Meal, type MealInput, type MealMethod, type Storage } from "../../services/kitchenService";
import { classifyFailure } from "../../utils/disputeHelpers";
import { DIETARY_OPTIONS } from "../../utils/dietary";
import { DISHES, allergenPrompt, fillDish } from "../../utils/dishTemplates";
import { flip, newOption, type GroupDraft, type OptionDraft, type SizeDraft } from "../../utils/mealDraft";

const GROUP_IDEAS: { kind: GroupKind; name: string; one: boolean }[] = [
  { kind: "PROTEIN", name: "Protein", one: true },
  { kind: "SWALLOW", name: "Swallow", one: true },
  { kind: "SPICE", name: "Spice level", one: true },
  { kind: "SIDE", name: "Extras", one: false },
  { kind: "PACKAGING", name: "Packaging", one: true },
];
const METHODS: MealMethod[] = ["COOKING_DAY", "MADE_TO_ORDER", "READY_MADE"];
const STORAGE: { value: Storage; label: string }[] = [
  { value: "CHILLED", label: "Keep chilled" },
  { value: "FROZEN", label: "Keep frozen" },
  { value: "AMBIENT", label: "Cool, dry place" },
];
const STEPS = ["Add a meal", "Choose sizes and extras", "Sell this meal"];
/** A row the cook added but never filled in. It is left out, not complained about. */
const isBlank = (option: OptionDraft) => !option.label.trim() && !option.price.trim();

/** S01 to S03: one meal in three short steps. A new meal is kept as a draft after the first. */
export default function KitchenMealScreen() {
  const router = useRouter();
  const allowance = useAllowancePrompt();
  const params = useLocalSearchParams<{ id?: string }>();
  const [kitchen, setKitchen] = useState<HomeCookState | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [saved, setSaved] = useState<Meal | null>(null);
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [photo, setPhoto] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [sizes, setSizes] = useState<SizeDraft[]>([{ id: newId(), label: "Regular", price: "", portions: "1", available: true }]);
  const [groups, setGroups] = useState<GroupDraft[]>([]);
  const [soldBy, setSoldBy] = useState<MealMethod[]>([]);
  const [stock, setStock] = useState("");
  const [storage, setStorage] = useState<Storage | null>(null);
  const [useBy, setUseBy] = useState<string | null>(null);
  const [prepacked, setPrepacked] = useState(false);
  const [ingredients, setIngredients] = useState("");
  const [allergens, setAllergens] = useState<string[]>([]);
  const [mayContain, setMayContain] = useState<string[]>([]);
  const [checked, setChecked] = useState(false);
  const [dietary, setDietary] = useState<string[]>([]);
  const [careNote, setCareNote] = useState("");
  /** The dish whose usual sizes and choices are filled in, until the cook changes them. */
  const [dish, setDish] = useState<string | null>(null);

  const fill = useCallback((meal: Meal) => {
    setSaved(meal);
    setPhoto(meal.images[0] ?? null);
    setTitle(meal.title);
    setDescription(meal.description ?? "");
    setSizes(meal.sizes.map((size) => ({ id: size.id, label: size.label, price: fromCents(size.priceInCents), portions: String(size.portions), available: size.available })));
    setGroups(
      meal.groups.map((group) => ({
        ...group,
        options: group.options.map(({ priceInCents, priceBySize, ...option }) => ({
          ...option,
          price: priceInCents ? fromCents(priceInCents) : "",
          priceBySize: Object.fromEntries(Object.entries(priceBySize).map(([id, cents]) => [id, fromCents(cents)])),
        })),
      })),
    );
    setSoldBy(meal.soldBy);
    setStock(meal.stock === null ? "" : String(meal.stock));
    setStorage(meal.storage);
    setUseBy(meal.useBy);
    setPrepacked(meal.prepacked);
    setIngredients(meal.ingredients ?? "");
    setAllergens(meal.allergens);
    setMayContain(meal.mayContain);
    setChecked(meal.allergensChecked);
    setDietary(meal.dietary ?? []);
    setCareNote(meal.careNote ?? "");
  }, []);

  const load = useCallback(async () => {
    setFailure(null);
    try {
      const [state, meal] = await Promise.all([homeCookService.state(), params.id ? kitchenService.meal(params.id) : null]);
      if (!state.kitchen) {
        router.replace("/(vendor-onboarding)/kitchen" as never);
        return;
      }
      if (meal) fill(meal);
      setKitchen(state);
      unsaved.loaded(Boolean(meal));
    } catch (err) {
      setFailure(err);
    }
  }, [params.id, fill, router]);
  useEffect(() => {
    void load();
  }, [load]);

  // An old message must not stay once the answer it was about has changed.
  useEffect(() => setError(null), [step, photo, title, sizes, groups, soldBy, stock, storage, useBy, prepacked, ingredients, allergens, checked, dietary, careNote]);

  const leave = () => (router.canGoBack() ? router.back() : router.replace("/(kitchen)/kitchen-menu" as never));
  const unsaved = useUnsaved([photo, title, description, sizes, groups, soldBy, stock, storage, useBy, prepacked, ingredients, allergens, mayContain, checked, dietary, careNote]);
  if (failure) return <SetupScreen title="Add a meal" onBack={leave}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!kitchen?.kitchen || !kitchen.place || !kitchen.store) return <SetupScreen title="Add a meal" onBack={leave}><LoadingState label="Loading..." /></SetupScreen>;

  const chosenMethods = kitchen.kitchen.methods;
  const symbol = moneySign(kitchen.store.currency);
  const allergenItems = kitchen.place.allergens.items.map((value) => ({ value, label: value }));
  const methods = METHODS.filter((method) => chosenMethods.includes(method));
  const readyMade = soldBy.includes("READY_MADE");
  const live = saved?.status === "LIVE";

  /** The first thing on this step that still needs an answer. */
  const problem = (at: number): string | null => {
    if (at === 0) {
      if (uploading) return "Wait for your photo to finish uploading.";
      if (!title.trim()) return "Give your meal a name.";
      if (!toCents(sizes[0].price)) return "Add a price, such as 12.50.";
    }
    if (at === 1) {
      for (const size of sizes) {
        if (!size.label.trim()) return "Give every size a name.";
        if (!toCents(size.price)) return `Add a price for ${size.label.trim()}.`;
        if (!toCount(size.portions)) return `Say how many portions ${size.label.trim()} is.`;
      }
      for (const group of groups) {
        const name = group.name.trim();
        if (!name) return "Give every choice a name.";
        if (group.options.every(isBlank)) return `Add an option to "${name}".`;
        for (const option of group.options.filter((entry) => !isBlank(entry))) {
          if (!option.label.trim()) return `Name every option in "${name}".`;
          if ([option.price, ...Object.values(option.priceBySize)].some((price) => price.trim() && toCents(price) === null)) return `Check the price of ${option.label.trim()}.`;
        }
      }
    }
    return null;
  };

  const input = (): MealInput => ({
    title: title.trim(),
    description: description.trim() || null,
    images: photo ? [photo, ...(saved?.images.slice(1) ?? [])] : [],
    // After step 1 a new dish has one price. Its other usual sizes are saved once they have theirs.
    sizes: sizes.filter((size) => step > 0 || toCents(size.price)).map((size) => ({ id: size.id, label: size.label.trim() || "Regular", priceInCents: toCents(size.price) ?? 0, portions: toCount(size.portions) ?? 1, available: size.available })),
    groups: groups.map((group) => ({
      ...group,
      name: group.name.trim(),
      max: Math.min(group.max, group.options.filter((option) => !isBlank(option)).length),
      options: group.options.filter((option) => !isBlank(option)).map(({ price, priceBySize, ...option }) => ({
        ...option,
        label: option.label.trim(),
        priceInCents: toCents(price) ?? 0,
        // Sizes and options that were removed since must not be sent back.
        priceBySize: Object.fromEntries(sizes.filter((size) => step > 0 || toCents(size.price)).flatMap(({ id }) => { const cents = toCents(priceBySize[id] ?? ""); return cents === null ? [] : [[id, cents]]; })),
        notWith: option.notWith.filter((id) => groups.some((entry) => entry.options.some((other) => other.id === id && !isBlank(other)))),
      })),
    })),
    soldBy,
    stock: readyMade ? Number(stock) || 0 : null,
    ...(typeof saved?.stock === "number" ? { stockBefore: saved.stock } : {}),
    storage: readyMade ? storage : null,
    useBy: readyMade ? useBy : null,
    prepacked: prepacked || readyMade,
    ingredients: ingredients.trim() || null,
    allergens,
    mayContain: mayContain.filter((entry) => !allergens.includes(entry)),
    allergensChecked: checked,
    dietary,
    careNote: careNote.trim() || null,
  });

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (err) {
      if (allowance.caught(err)) return;
      setError(err instanceof Error ? err.message : "We couldn't save this meal. Try again.");
    } finally {
      setBusy(false);
    }
  };
  const save = async () => {
    const next = await kitchenService.saveMeal(saved?.id ?? null, input());
    setSaved(next);
    return next;
  };
  const remove = () => {
    if (!saved) return;
    void run(async () => {
      try {
        await kitchenService.deleteMeal(saved.id);
      } catch (err) {
        setDeleting(false);
        throw err;
      }
      unsaved.saved();
      leave();
    });
  };
  const next = () => {
    const stop = problem(step);
    if (stop) return setError(stop);
    // A live meal changes only when the cook presses Save changes at the end.
    if (live) return setStep(step + 1);
    void run(async () => {
      await save();
      unsaved.saved();
      setStep(step + 1);
    });
  };
  const finish = (publish: boolean) => {
    const stop = problem(0) ?? problem(1);
    if (stop) return setError(stop);
    if (publish || live) {
      if (!photo) return setError("Add a photo in step 1 first.");
      if (soldBy.length === 0) return setError("Choose how you want to sell this meal.");
      if (readyMade && !live && !toCount(stock)) return setError("Say how many you have ready.");
      if (readyMade && !storage) return setError("Choose how buyers should store it.");
      if (readyMade && !useBy) return setError("Add the use-by date.");
      if ((readyMade || prepacked) && !ingredients.trim()) return setError("Add the ingredients.");
      if (!checked) return setError("Check the allergens before you continue, then tick the box to confirm.");
    }
    void run(async () => {
      const meal = await save();
      if (publish && meal.status !== "LIVE") await kitchenService.setMealStatus(meal.id, "LIVE");
      unsaved.saved();
      leave();
    });
  };

  allowance.again.current = () => finish(true);

  const setSize = (id: string, change: Partial<SizeDraft>) => setSizes((all) => all.map((size) => (size.id === id ? { ...size, ...change } : size)));
  const setGroup = (id: string, change: Partial<GroupDraft>) => setGroups((all) => all.map((group) => (group.id === id ? { ...group, ...change } : group)));
  /** Fills in a familiar dish. Tapping it again starts from scratch; sizes keep any price already typed. */
  const chooseDish = (name: string) => {
    const same = dish === name;
    const filled = same ? { sizes: [{ id: newId(), label: "Regular", price: "", portions: "1", available: true }], groups: [] } : fillDish(name, kitchen.place?.units?.volume ?? "L");
    if (!filled) return;
    setTitle(same ? "" : name);
    setSizes(filled.sizes.map((entry, index) => (index === 0 ? { ...entry, price: sizes[0].price } : entry)));
    setGroups(filled.groups);
    setDish(same ? null : name);
  };
  const chooseMethod = (method: MealMethod) =>
    setSoldBy((all) => (method === "READY_MADE" ? (all.includes(method) ? [] : [method]) : flip(all.filter((entry) => entry !== "READY_MADE"), method)));

  return (
    <SetupScreen
      key={step}
      title={step === 0 && params.id ? "Edit your meal" : STEPS[step]}
      subtitle={`Step ${step + 1} of 3`}
      onBack={() => (step === 0 ? leave() : setStep(step - 1))}
      action={step < 2 ? "Continue" : live ? "Save changes" : "Put on your menu"}
      onAction={() => (step < 2 ? next() : finish(true))}
      busy={busy}
      error={error}
    >
      {unsaved.prompt}
      {allowance.prompt}
      {allowance.drafted ? <Notice tone="wait" title="Saved as a draft">It isn't live. Publish it when you have room in your free allowance, or with membership.</Notice> : null}
      {step === 0 ? (
        <>
          {!params.id ? (
            <>
              <Hint>Start with one dish you're known for. Tap an idea or type your own.</Hint>
              <Chips label="Meal ideas" options={DISHES.map(({ name }) => ({ value: name, label: name }))} selected={dish ? [dish] : []} onToggle={chooseDish} />
              {dish ? <Hint>{`We filled in the usual sizes and choices for ${dish}. Change anything in the next step, and set your own prices.`}</Hint> : null}
            </>
          ) : null}
          <PhotoField uri={photo} onChange={setPhoto} onBusy={setUploading} />
          <TextField label="Meal name" value={title} onChange={setTitle} placeholder="Egusi soup" maxLength={80} autoCapitalize="sentences" />
          <TextField label="Short description (optional)" value={description} onChange={setDescription} placeholder="What makes yours special? e.g. cooked with smoked fish and fresh ugu." multiline maxLength={1000} />
          <TextField label={`Price (${symbol})`} value={sizes[0].price} onChange={(price) => setSize(sizes[0].id, { price })} placeholder="12.50" keyboardType="decimal-pad" hint={sizes.length > 1 ? `This is the price for ${sizes[0].label}.` : "You can add more sizes next."} />
          {params.id && saved ? (
            <>
              <Heading>More for this dish</Heading>
              <Row icon="document-text-outline" title="Your private recipe" lines={["Your shopping list and what a portion costs"]} onPress={() => router.push(`/(kitchen)/kitchen-recipe?id=${encodeURIComponent(saved.id)}` as never)} />
              <Row icon="basket-outline" title="Sell the ingredients for this dish" lines={["A kit for buyers who prefer to cook it"]} onPress={() => router.push(`/(kitchen)/kitchen-kit?mealId=${encodeURIComponent(saved.id)}` as never)} />
              {deleting ? (
                <AskFirst question={`Delete ${saved.title}?`} body="It leaves your menu for good. A meal that already has orders can only be paused." yes="Delete meal" no="Keep it" busy={busy} onYes={remove} onNo={() => setDeleting(false)} />
              ) : <LinkButton title="Delete this meal" onPress={() => setDeleting(true)} />}
            </>
          ) : null}
        </>
      ) : null}

      {step === 1 ? (
        <>
          <Heading>Sizes</Heading>
          {sizes.map((size) => (
            <Card key={size.id}>
              <TextField label="Size" value={size.label} onChange={(label) => setSize(size.id, { label })} placeholder="Medium" maxLength={40} />
              <View style={styles.row}>
                <View style={styles.flex}><TextField label={`Price (${symbol})`} value={size.price} onChange={(price) => setSize(size.id, { price })} keyboardType="decimal-pad" placeholder="12.50" /></View>
                <View style={styles.flex}><TextField label="Portions" value={size.portions} onChange={(portions) => setSize(size.id, { portions })} keyboardType="number-pad" maxLength={3} /></View>
              </View>
              <Tick label="Sold out for now" on={!size.available} onChange={(out) => setSize(size.id, { available: !out })} />
              {sizes.length > 1 ? <LinkButton title={`Remove ${size.label.trim() || "this size"}`} onPress={() => setSizes((all) => all.filter((entry) => entry.id !== size.id))} /> : null}
            </Card>
          ))}
          <AddButton title="Add another size" onPress={() => setSizes((all) => [...all, { id: newId(), label: "", price: "", portions: "1", available: true }])} />
          <Hint>Portions tell us how much of your cooking limit each one uses.</Hint>

          <Heading>Choices and extras</Heading>
          {groups.length === 0 ? <Hint>Set the choices buyers make, so nobody has to message you to ask. No choices needed? Continue to the next step.</Hint> : null}
          {groups.map((group) => (
            <ChoiceGroupCard key={group.id} group={group} sizes={sizes} allGroups={groups} symbol={symbol} allergenItems={allergenItems} onChange={(change) => setGroup(group.id, change)} onRemove={() => setGroups((all) => all.filter((entry) => entry.id !== group.id))} />
          ))}
          <FieldTitle>{groups.length > 0 ? "Add another choice group" : "Add a choice group"}</FieldTitle>
          <View style={styles.chips}>
            {[...GROUP_IDEAS.filter((idea) => !groups.some((group) => group.kind === idea.kind)), { kind: "OTHER" as const, name: "", one: true }].map((idea) => (
              <TouchableOpacity
                key={idea.kind}
                accessibilityRole="button"
                accessibilityLabel={`Add ${idea.name || "something else"}`}
                onPress={() => setGroups((all) => [...all, { id: newId(), name: idea.name, kind: idea.kind, min: idea.one ? 1 : 0, max: idea.one ? 1 : 10, options: [newOption()] }])}
                style={styles.idea}
              >
                <Ionicons name="add" size={16} color="#076B51" />
                <Text style={styles.ideaText}>{idea.name || "Something else"}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </>
      ) : null}

      {step === 2 ? (
        <>
          <Heading>How do you want to sell this meal?</Heading>
          {methods.length === 0 ? (
            <Notice tone="wait" title="Choose how your kitchen sells first" action="Choose now" onAction={() => router.push("/(vendor-onboarding)/kitchen-methods" as never)}>Add cooking days, made to order or ready-made meals.</Notice>
          ) : null}
          {methods.map((method) => (
            <ChoiceCard key={method} multiple icon={METHOD_COPY[method].icon as never} title={METHOD_COPY[method].title} body={METHOD_COPY[method].body} selected={soldBy.includes(method)} onPress={() => chooseMethod(method)} />
          ))}
          {readyMade ? (
            <Card>
              <TextField label="Portions available" value={stock} onChange={setStock} keyboardType="number-pad" maxLength={6} placeholder="10" />
              <FieldTitle>How should buyers store it?</FieldTitle>
              <Chips label="Storage" options={STORAGE} selected={storage ? [storage] : []} onToggle={(value) => setStorage(value as Storage)} />
              <DatePickerField label="Use-by date" value={useBy} onChange={setUseBy} minimumDate={new Date()} />
            </Card>
          ) : null}

          <Heading>Allergens</Heading>
          <FieldTitle>This meal contains</FieldTitle>
          <Chips label="Contains" options={allergenItems} selected={allergens} onToggle={(value) => setAllergens((all) => flip(all, value))} />
          <FieldTitle>It may contain traces of</FieldTitle>
          <Chips label="May contain" options={allergenItems.filter((item) => !allergens.includes(item.value))} selected={mayContain} onToggle={(value) => setMayContain((all) => flip(all, value))} />
          {allergenPrompt(title) ? <Notice tone="wait" title="Check these first">{`${allergenPrompt(title)} Recipes differ, so check every ingredient you use.`}</Notice> : null}
          <Tick label="I checked every ingredient, and this list is right" on={checked} onChange={setChecked} />

          <FieldTitle>Suitable for (optional)</FieldTitle>
          <Chips label="Suitable for" options={DIETARY_OPTIONS} selected={dietary} onToggle={(value) => setDietary((all) => flip(all, value))} />
          <Hint>Choose only what is true for every size and choice of this meal. Buyers can filter your menu by it.</Hint>
          <TextField label="Storage and reheating (optional)" value={careNote} onChange={setCareNote} multiline maxLength={300} placeholder="Keep chilled. Reheat until piping hot." />

          {readyMade ? null : <Tick label="This food is packed before it's ordered" on={prepacked} onChange={setPrepacked} />}
          {prepacked || readyMade ? <TextField label="Ingredients" value={ingredients} onChange={setIngredients} multiline maxLength={3000} placeholder="Rice, tomato, onion, celery..." hint="Prepacked food needs its full ingredients, with the allergens standing out." /> : null}

          {saved && !params.id ? <LinkButton title="Your private recipe and what a portion costs" onPress={() => router.push(`/(kitchen)/kitchen-recipe?id=${encodeURIComponent(saved.id)}` as never)} /> : null}
          {saved && !params.id ? <LinkButton title="Sell the ingredients for this dish" onPress={() => router.push(`/(kitchen)/kitchen-kit?mealId=${encodeURIComponent(saved.id)}` as never)} /> : null}
          {live ? null : <LinkButton title="Save draft" onPress={() => finish(false)} />}
        </>
      ) : null}
    </SetupScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: "row", gap: 10 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  idea: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 40, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1.5, borderColor: "#076B51", backgroundColor: "#FFFFFF" },
  ideaText: { color: "#076B51", fontFamily: "Outfit-Medium", fontSize: 14 },
});
