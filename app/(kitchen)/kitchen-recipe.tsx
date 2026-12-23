import React, { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";

import { AddButton, Card } from "../../components/home-cook/KitchenInputs";
import { AskFirst, KitchenButton, Row } from "../../components/home-cook/KitchenRows";
import { Chips, ErrorText, FieldTitle, Heading, Hint, LinkButton, Notice, SetupScreen, TextField } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { amountLine, kitchenSupplyService, readAmount, type MealRecipe, type RecipeLine } from "../../services/kitchenSupplyService";
import { fromCents, money, moneySign, toCents } from "../../services/kitchenService";
import { reasonOf } from "../../services/kitchenToolsService";
import { classifyFailure } from "../../utils/disputeHelpers";

interface Draft { id: string; packaging: boolean; name: string; amount: string; unit: string; loss: string; optionId: string | null; productId: string | null; packAmount: string; packUnit: string; packPrice: string }
const newLine = (packaging: boolean): Draft => ({ id: `l${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, packaging, name: "", amount: "", unit: packaging ? "piece" : "g", loss: "", optionId: null, productId: null, packAmount: "", packUnit: packaging ? "piece" : "kg", packPrice: "" });
const toDraft = (line: RecipeLine): Draft => ({ id: line.id, packaging: line.kind === "PACKAGING", name: line.name, amount: String(line.amount), unit: line.unit, loss: line.loss ? String(line.loss) : "", optionId: line.optionId, productId: line.productId, packAmount: line.packAmount ? String(line.packAmount) : "", packUnit: line.packUnit ?? line.unit, packPrice: line.packPrice !== null ? fromCents(line.packPrice) : "" });

/** I01: the cook's own recipe for one meal. Only the kitchen sees it. */
export default function KitchenRecipeScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [data, setData] = useState<MealRecipe | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);
  const [lineError, setLineError] = useState<string | null>(null);
  const [portions, setPortions] = useState("");
  const [note, setNote] = useState("");
  const [lines, setLines] = useState<RecipeLine[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [more, setMore] = useState(false);
  const [picked, setSource] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  // A new number starts the screen from the top, where the cost and the result are.
  const [saves, setSaves] = useState(0);

  const fill = useCallback((next: MealRecipe) => {
    setData(next);
    setPortions(next.recipe ? String(next.recipe.portions) : "");
    setNote(next.recipe?.note ?? "");
    setLines(next.recipe?.lines ?? []);
    setDraft(null);
  }, []);
  const load = useCallback(async () => {
    setFailure(null);
    try { fill(await kitchenSupplyService.recipe(id)); } catch (err) { setFailure(err); }
  }, [id, fill]);
  useEffect(() => void load(), [load]);
  useEffect(() => setError(null), [portions, note, lines, draft]);
  useEffect(() => setLineError(null), [draft]);

  const back = () => (router.canGoBack() ? router.back() : router.replace("/(kitchen)/kitchen-shopping" as never));
  if (failure) return <SetupScreen title="Your recipe" onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!data) return <SetupScreen title="Your recipe" onBack={back}><LoadingState label="Loading..." /></SetupScreen>;

  const symbol = moneySign(data.currency);
  const optionName = (optionId: string | null) => (optionId ? data.options.find((option) => option.id === optionId)?.label ?? null : null);
  const gone = lines.filter((line) => line.optionId && !optionName(line.optionId));
  const set = (change: Partial<Draft>) => setDraft((all) => (all ? { ...all, ...change } : all));
  const listing = draft?.productId ? data.listings.find((entry) => entry.id === draft.productId) : undefined;

  const sources = [...new Set(data.listings.map((entry) => entry.supplier ?? ""))];
  // With one place to buy from there is nothing to choose, so its items show at once.
  const source = sources.length === 1 ? sources[0] : picked;
  const fromSource = data.listings.filter((entry) => source !== null && (entry.supplier ?? "") === source);
  const words = (draft?.name ?? "").toLowerCase().split(/\s+/).filter((word) => word.length > 2);
  const matches = (title: string) => words.some((word) => title.toLowerCase().includes(word));
  // The chosen one and the ones that match the name come first; a long list is cut short.
  const choices = [...fromSource].sort((a, b) => Number(b.id === draft?.productId) - Number(a.id === draft?.productId) || Number(matches(b.title)) - Number(matches(a.title))).slice(0, 15);

  /** The line being typed, or the reason it can't be added yet. */
  const readDraft = (from: Draft): RecipeLine | string => {
    const name = from.name.trim();
    const amount = readAmount(from.amount);
    const packAmount = readAmount(from.packAmount);
    const packPrice = from.packPrice.trim() ? toCents(from.packPrice) : undefined;
    if (!name) return from.packaging ? "Name the packaging, such as soup tub." : "Name the ingredient, such as rice.";
    if (!amount) return `Say how much ${name} one batch uses, such as 500.`;
    if (from.loss.trim() && !/^([0-8]?\d|90)$/.test(from.loss.trim())) return "What's lost must be a whole percent from 0 to 90.";
    if (packAmount === null || packAmount === 0) return "Check the pack size, such as 5.";
    if (packPrice === null) return "Check the pack price, such as 12.50.";
    if (packPrice !== undefined && packAmount === undefined && !listing?.pack) return "Say how much is in the pack for that price.";
    if (from.optionId && !optionName(from.optionId)) return "That choice isn't on this meal any more. Pick another one, or every order.";
    // The price of a pack comes with its size; for a linked foodstuff the size comes from the listing.
    const size = packAmount ?? (packPrice !== undefined && listing?.pack ? 1 : undefined);
    return { id: from.id, kind: from.packaging ? "PACKAGING" : "INGREDIENT", name, amount, unit: from.unit, loss: Number(from.loss) || 0, optionId: from.optionId, productId: from.productId, packAmount: size ?? null, packUnit: size ? from.packUnit : null, packPrice: size ? packPrice ?? null : null };
  };
  const put = (line: RecipeLine) => (lines.some((entry) => entry.id === line.id) ? lines.map((entry) => (entry.id === line.id ? line : entry)) : [...lines, line]);
  const keep = () => {
    if (!draft) return;
    const line = readDraft(draft);
    if (typeof line === "string") return setLineError(line);
    setLines(put(line));
    setSaved(false);
    setDraft(null);
  };
  const open = (next: Draft) => {
    // Opening another line keeps what was typed in this one.
    if (draft && (draft.name.trim() || draft.amount.trim())) {
      const line = readDraft(draft);
      if (typeof line === "string") return setLineError(line);
      setLines(put(line));
    }
    setMore(Boolean(next.loss || next.optionId));
    setSource(next.productId ? data.listings.find((entry) => entry.id === next.productId)?.supplier ?? "" : null);
    setDraft(next);
  };

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try { await work(); } catch (err) { setError(reasonOf(err, "We couldn't save your recipe. Try again.")); } finally { setBusy(false); }
  };
  const save = () => {
    let all = lines;
    if (draft && (draft.name.trim() || draft.amount.trim())) {
      const line = readDraft(draft);
      if (typeof line === "string") return setLineError(line);
      all = put(line);
    }
    if (!/^[1-9]\d{0,3}$/.test(portions.trim())) return setError("Say how many portions one batch makes.");
    if (!all.some((line) => line.kind === "INGREDIENT")) return setError("Add at least one ingredient.");
    if (gone.length > 0) return setError(`Open ${gone[0].name} and say which orders use it.`);
    void run(async () => { fill(await kitchenSupplyService.saveRecipe(id, { portions: Number(portions), note: note.trim() || null, lines: all })); setSaved(true); setSaves((count) => count + 1); });
  };
  const remove = () => void run(async () => { await kitchenSupplyService.removeRecipe(id); back(); });

  const row = (line: RecipeLine) => {
    const only = line.optionId ? optionName(line.optionId) : null;
    const own = line.productId ? data.listings.find((entry) => entry.id === line.productId) : undefined;
    const pack = own?.pack ?? (line.packAmount && line.packUnit ? amountLine({ amount: line.packAmount, unit: line.packUnit }) : null);
    const price = own?.packMinor ?? line.packPrice;
    return (
      <Row
        key={line.id}
        title={line.name}
        right={amountLine(line)}
        lines={[only ? `Only for ${only}` : null, line.loss ? `${line.loss}% lost when you prepare it` : null, own ? (own.supplier ? `From ${own.supplier}` : "From your own foodstuffs") : null, pack && price !== null ? `${money(price, data.currency)} for ${pack}` : "No price yet"]}
        pill={line.optionId && !only ? { text: "Choice removed. Tap to fix", tone: "bad" } : undefined}
        onPress={() => open(toDraft(line))}
      />
    );
  };
  // A plain call, not a component: a new component on every key press would close the keyboard.
  const editor = (packaging: boolean) => (draft && draft.packaging === packaging ? (
    <Card key={draft.id}>
      <TextField label={packaging ? "Packaging" : "Ingredient"} value={draft.name} onChange={(name) => set({ name })} placeholder={packaging ? "Soup tub" : "Rice"} maxLength={80} autoCapitalize="sentences" />
      <TextField label="Amount for one batch" value={draft.amount} onChange={(amount) => set({ amount })} placeholder={packaging ? "5" : "500"} keyboardType="decimal-pad" maxLength={9} />
      <Chips label="Unit" options={data.units.map((unit) => ({ value: unit, label: unit }))} selected={[draft.unit]} onToggle={(unit) => set({ unit })} />
      {!packaging && data.listings.length > 0 ? (
        <>
          <FieldTitle>{sources.length > 1 ? "Where does it come from? (optional)" : `From ${source || "your own foodstuffs"} (optional)`}</FieldTitle>
          {sources.length > 1 ? <Chips label="Where it comes from" options={sources.map((name) => ({ value: name, label: name || "My own foodstuffs" }))} selected={source === null ? [] : [source]} onToggle={(name) => { setSource(source === name ? null : name); set({ productId: null }); }} /> : null}
          {source !== null ? <Chips label="Pick the item" options={choices.map((entry) => ({ value: entry.id, label: entry.title }))} selected={draft.productId ? [draft.productId] : []} onToggle={(productId) => set({ productId: draft.productId === productId ? null : productId, name: draft.name.trim() || data.listings.find((entry) => entry.id === productId)?.title || "" })} /> : null}
          {source !== null && choices.length < fromSource.length ? <Hint>Type the ingredient's name above to find more.</Hint> : null}
        </>
      ) : null}
      {listing?.pack ? <Hint>{`One pack is ${listing.pack}.${listing.packMinor !== null ? ` It costs you ${money(listing.packMinor, data.currency)}.` : ""}`}</Hint> : (
        <>
          <TextField label="How much is in one pack? (optional)" value={draft.packAmount} onChange={(packAmount) => set({ packAmount })} placeholder="5" keyboardType="decimal-pad" maxLength={9} />
          <Chips label="Pack unit" options={data.units.map((unit) => ({ value: unit, label: unit }))} selected={[draft.packUnit]} onToggle={(packUnit) => set({ packUnit })} />
        </>
      )}
      {listing?.pack && listing.packMinor !== null ? null : <TextField label={`What one pack costs you (${symbol}, optional)`} value={draft.packPrice} onChange={(packPrice) => set({ packPrice })} placeholder="12.50" keyboardType="decimal-pad" maxLength={10} />}
      {more ? (
        <>
          <TextField label="How much is lost when you peel, bone or trim it? (%)" value={draft.loss} onChange={(loss) => set({ loss })} placeholder="0" keyboardType="number-pad" maxLength={2} />
          {data.options.length > 0 ? (
            <>
              <FieldTitle>Which orders use it?</FieldTitle>
              <Chips label="Which orders use it" options={[{ value: "", label: "Every order" }, ...data.options.map((option) => ({ value: option.id, label: `Only ${option.label}` }))]} selected={[draft.optionId ?? ""]} onToggle={(value) => set({ optionId: value || null })} />
            </>
          ) : null}
        </>
      ) : <LinkButton title={data.options.length > 0 ? "Waste, or only for one choice" : "Add waste from peeling or trimming"} onPress={() => setMore(true)} />}
      {lineError ? <ErrorText>{lineError}</ErrorText> : null}
      <KitchenButton line title={lines.some((line) => line.id === draft.id) ? "Update" : "Add to recipe"} onPress={keep} />
      <LinkButton title={lines.some((line) => line.id === draft.id) ? `Remove ${draft.name.trim() || "this"}` : "Cancel"} onPress={() => { setLines(lines.filter((line) => line.id !== draft.id)); setDraft(null); }} />
    </Card>
  ) : null);

  const ingredients = lines.filter((line) => line.kind === "INGREDIENT" && line.id !== draft?.id);
  const packaging = lines.filter((line) => line.kind === "PACKAGING" && line.id !== draft?.id);
  return (
    <SetupScreen key={saves} title={`What goes into ${data.title}?`} subtitle="Add the ingredients for one batch. We'll work out what you need for each cooking day." onBack={back} action="Save recipe" onAction={save} busy={busy} error={error}>
      {data.recipe && data.cost ? (
        <Card>
          <Text style={styles.small}>What one portion costs you</Text>
          <Text style={styles.big}>{data.cost.perPortionMinor === null ? "Add prices to see it" : `About ${money(data.cost.perPortionMinor, data.currency)}`}</Text>
          {data.cost.choices.map((choice) => <Text key={choice.label} style={styles.text}>{`With ${choice.label}: ${money(choice.minor, data.currency)} more`}</Text>)}
          <Text style={styles.text}>{`You sell it from ${money(data.fromPriceMinor, data.currency)}. Based on the costs you entered: food and packaging only, not your time or gas.`}</Text>
          {data.cost.missing.length > 0 && data.cost.perPortionMinor !== null ? <Text style={styles.warn}>{`Not counted, no price yet: ${data.cost.missing.join(", ")}`}</Text> : null}
        </Card>
      ) : <Notice tone="info" title="Save your recipe once">Then we work out your shopping for every cooking day. Buyers never see it.</Notice>}
      {saved ? <Notice tone="good" title="Recipe saved" action="Make a shopping list" onAction={() => router.push("/(kitchen)/kitchen-shopping" as never)}>New shopping lists use this version.</Notice> : null}

      <TextField label="How many portions does one batch make?" value={portions} onChange={setPortions} placeholder="5" keyboardType="number-pad" maxLength={4} />
      <Heading>Ingredients for one batch</Heading>
      {ingredients.map(row)}
      {editor(false) ?? <AddButton title="Add ingredient" onPress={() => open(newLine(false))} />}

      <Heading>Packaging for one batch</Heading>
      {packaging.length === 0 && !draft?.packaging ? <Hint>Tubs, lids, bags and labels. Optional.</Hint> : null}
      {packaging.map(row)}
      {editor(true) ?? <AddButton title="Add packaging" onPress={() => open(newLine(true))} />}

      <TextField label="Notes for your kitchen (optional)" value={note} onChange={setNote} multiline maxLength={1000} placeholder="Soak the beans the night before" />
      {data.recipe ? <LinkButton title="Sell these ingredients as a kit" onPress={() => router.push(`/(kitchen)/kitchen-kit?mealId=${encodeURIComponent(id)}` as never)} /> : null}
      {data.recipe ? (asking ? <AskFirst question="Delete this recipe?" body="Shopping lists you already made keep their amounts." yes="Delete recipe" busy={busy} onYes={remove} onNo={() => setAsking(false)} /> : <LinkButton title="Delete this recipe" onPress={() => setAsking(true)} />) : null}
    </SetupScreen>
  );
}

const styles = StyleSheet.create({
  small: { color: "#687076", fontFamily: "Outfit-Medium", fontSize: 13 },
  big: { color: "#282828", fontFamily: "Manrope-ExtraBold", fontSize: 22 },
  text: { color: "#4B5157", fontFamily: "Outfit-Regular", fontSize: 14, lineHeight: 20 },
  warn: { color: "#6B5200", fontFamily: "Outfit-Medium", fontSize: 14, lineHeight: 20 },
});
