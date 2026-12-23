import React, { useCallback, useEffect, useState } from "react";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";

import { useAllowancePrompt } from "../../components/home-cook/AllowancePrompt";
import { Card, PhotoField, Tick } from "../../components/home-cook/KitchenInputs";
import { AskFirst, KitchenButton, Stepper } from "../../components/home-cook/KitchenRows";
import { Chips, FieldTitle, Heading, Hint, Notice, SetupScreen, TextField } from "../../components/home-cook/SetupUI";
import { useUnsaved } from "../../components/home-cook/Unsaved";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { bookingsService, type ChefPackage, type Terms } from "../../services/bookingsService";
import { homeCookService } from "../../services/homeCookService";
import { fromCents, moneySign, toCents } from "../../services/kitchenService";
import { reasonOf } from "../../services/kitchenToolsService";
import { DIETARY_OPTIONS } from "../../utils/dietary";
import { classifyFailure } from "../../utils/disputeHelpers";
export const TERMS_OPTIONS: { value: Terms; label: string; words: string }[] = [
  { value: "FLEXIBLE", label: "Flexible", words: "Full refund up to 2 days before." },
  { value: "STANDARD", label: "Standard", words: "Full refund up to 14 days before, half up to 3 days before." },
  { value: "STRICT", label: "Firm", words: "Full refund up to 30 days before, half up to 7 days before." },
];
const DEPOSITS = [0, 10, 20, 25, 30, 40, 50].map((value) => ({ value: String(value), label: value === 0 ? "Pay in full" : `${value}%` }));
const LENGTHS = [120, 180, 240, 300, 360].map((value) => ({ value: String(value), label: `${value / 60} hours` }));

/** C02: a set menu at a set price, for a range of guests. */
export default function KitchenPackageScreen() {
  const router = useRouter();
  const allowance = useAllowancePrompt();
  const params = useLocalSearchParams<{ id?: string }>();
  const [saved, setSaved] = useState<ChefPackage | null>(null);
  const [allergenItems, setAllergenItems] = useState<{ value: string; label: string }[] | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [menu, setMenu] = useState("");
  const [price, setPrice] = useState("");
  const [perPerson, setPerPerson] = useState(true);
  const [minGuests, setMinGuests] = useState(2);
  const [maxGuests, setMaxGuests] = useState(8);
  const [length, setLength] = useState("180");
  const [includes, setIncludes] = useState("");
  const [ingredients, setIngredients] = useState(true);
  const [dietary, setDietary] = useState<string[]>([]);
  const [allergens, setAllergens] = useState<string[]>([]);
  const [checked, setChecked] = useState(false);
  const [terms, setTerms] = useState<Terms>("STANDARD");
  const [instant, setInstant] = useState(false);
  const [depositPercent, setDepositPercent] = useState("30");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);

  const load = useCallback(async () => {
    setFailure(null);
    try {
      const [state, entry] = await Promise.all([homeCookService.state(), params.id ? bookingsService.package(params.id) : null]);
      setAllergenItems((state.place?.allergens.items ?? []).map((value) => ({ value, label: value })));
      if (entry) {
        setSaved(entry);
        setPhoto(entry.images[0] ?? null);
        setTitle(entry.title);
        setDescription(entry.description);
        setMenu(entry.menu);
        setPrice(fromCents(entry.priceInCents));
        setPerPerson(entry.perPerson);
        setMinGuests(entry.minGuests);
        setMaxGuests(entry.maxGuests);
        setLength(String(entry.durationMinutes));
        setIncludes(entry.includes ?? "");
        setIngredients(entry.ingredientsIncluded);
        setDietary(entry.dietary);
        setAllergens(entry.allergens);
        setChecked(entry.allergensChecked);
        setTerms(entry.terms);
        setInstant(entry.instantBook);
        setDepositPercent(String(entry.depositPercent));
      }
      unsaved.loaded(Boolean(entry));
    } catch (err) {
      setFailure(err);
    }
  }, [params.id]);
  useFocusEffect(useCallback(() => void load(), [load]));
  useEffect(() => setError(null), [photo, title, description, menu, price, perPerson, minGuests, maxGuests, length, includes, ingredients, dietary, allergens, checked, terms, instant, depositPercent]);

  const heading = saved ? saved.title : "Create a chef package";
  const back = () => (router.canGoBack() ? router.back() : router.replace("/(kitchen)/kitchen-chef" as never));
  const unsaved = useUnsaved([photo, title, description, menu, price, perPerson, minGuests, maxGuests, length, includes, ingredients, dietary, allergens, checked, terms, instant, depositPercent]);
  if (failure) return <SetupScreen title={heading} onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!allergenItems || (params.id && !saved)) return <SetupScreen title={heading} onBack={back}><LoadingState label="Loading..." /></SetupScreen>;

  const currency = saved?.currency ?? "GBP";
  const problem = (): string | null => {
    if (uploading) return "Wait for your photo to finish uploading.";
    if (!title.trim()) return "Give the package a name.";
    if (!menu.trim()) return "Write the menu, course by course.";
    if (toCents(price) === null || toCents(price) === 0) return "Check the price.";
    if (minGuests > maxGuests) return "The fewest guests can't be more than the most.";
    if (!checked) return "Tick the box to say you've checked the allergens.";
    return null;
  };
  const save = async (goLive: boolean) => {
    const stop = problem() ?? (goLive && !photo ? "Add a photo. It's the first thing buyers see." : null);
    if (stop) return setError(stop);
    setBusy(true);
    setError(null);
    try {
      let next = await bookingsService.savePackage(saved?.id ?? null, {
        title: title.trim(), description: description.trim(), images: photo ? [photo] : [], menu: menu.trim(),
        priceInCents: toCents(price)!, perPerson, minGuests, maxGuests, durationMinutes: Number(length),
        includes: includes.trim(), ingredientsIncluded: ingredients, dietary, allergens, mayContain: (saved?.mayContain ?? []).filter((entry) => !allergens.includes(entry)), allergensChecked: checked,
        terms, instantBook: instant, depositPercent: Number(depositPercent),
      });
      setSaved(next);
      unsaved.saved();
      if (goLive && next.status !== "LIVE") next = await bookingsService.setPackageStatus(next.id, "LIVE");
      setSaved(next);
      back();
    } catch (err) {
      if (allowance.caught(err)) return;
      setError(reasonOf(err, "The package wasn't saved. Try again."));
    } finally {
      setBusy(false);
    }
  };
  allowance.again.current = () => void save(true);
  const pause = async () => {
    if (!saved) return;
    setBusy(true);
    try {
      setSaved(await bookingsService.setPackageStatus(saved.id, saved.status === "LIVE" ? "PAUSED" : "LIVE"));
    } catch (err) {
      setError(reasonOf(err, "Nothing was changed. Try again."));
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!saved) return;
    setBusy(true);
    try {
      await bookingsService.removePackage(saved.id);
      unsaved.saved();
      back();
    } catch (err) {
      setError(reasonOf(err, "The package wasn't removed. Try again."));
      setBusy(false);
    }
  };
  const toggle = (list: string[], set: (next: string[]) => void) => (value: string) => set(list.includes(value) ? list.filter((entry) => entry !== value) : [...list, value]);

  return (
    <SetupScreen title={heading} subtitle="Private chef package" onBack={back} action={saved?.status === "LIVE" ? "Save" : "Save and go live"} onAction={() => void save(true)} busy={busy} error={error}>
      {unsaved.prompt}
      {allowance.prompt}
      {allowance.drafted ? <Notice tone="wait" title="Saved as a draft">It isn't live. Publish it when you have room in your free allowance, or with membership.</Notice> : null}
      {saved?.status === "PAUSED" ? <Notice tone="wait" title="Paused">Buyers can't book this package until you turn it back on.</Notice> : null}
      <PhotoField uri={photo} onChange={setPhoto} onBusy={setUploading} />
      <TextField label="Name" value={title} onChange={setTitle} placeholder="Supper for 6" maxLength={120} />
      <TextField label="Short description (optional)" value={description} onChange={setDescription} multiline placeholder="A relaxed evening of West African food, cooked in your kitchen" maxLength={2000} />
      <TextField label="Menu" value={menu} onChange={setMenu} multiline placeholder={"Suya skewers\nJollof rice with chicken\nPuff-puff"} maxLength={3000} />

      <Heading>Price and guests</Heading>
      <TextField label={`Price (${moneySign(currency)})`} value={price} onChange={setPrice} keyboardType="decimal-pad" placeholder="60.00" maxLength={10} />
      <FieldTitle>Price is</FieldTitle>
      <Chips label="Price is" options={[{ value: "yes", label: "Per person" }, { value: "no", label: "For the whole group" }]} selected={[perPerson ? "yes" : "no"]} onToggle={(value) => setPerPerson(value === "yes")} />
      <Card>
        <Stepper label="Fewest guests" value={minGuests} min={1} max={200} onChange={setMinGuests} />
        <Stepper label="Most guests" value={maxGuests} min={1} max={200} onChange={setMaxGuests} />
      </Card>
      <FieldTitle>About how long</FieldTitle>
      <Chips label="About how long" options={LENGTHS} selected={[length]} onToggle={setLength} />
      <Tick label="Ingredients are included in the price" on={ingredients} onChange={setIngredients} />
      <TextField label="Also included (optional)" value={includes} onChange={setIncludes} placeholder="Serving and washing up" maxLength={500} />

      <Heading>Allergens and dietary options you can cater for</Heading>
      <FieldTitle>Suitable for</FieldTitle>
      <Chips label="Suitable for" options={DIETARY_OPTIONS} selected={dietary} onToggle={toggle(dietary, setDietary)} />
      <FieldTitle>Contains</FieldTitle>
      <Chips label="Contains" options={allergenItems} selected={allergens} onToggle={toggle(allergens, setAllergens)} />
      <Tick label="I've checked every allergen in this menu" on={checked} onChange={setChecked} />

      <Heading>Booking</Heading>
      <Tick label="Let buyers book free dates straight away" on={instant} onChange={setInstant} />
      <Hint>{instant ? "If you're free, the buyer gets this price and pays straight away. Busy dates still come to you as a request." : "Every booking comes to you as a request first."}</Hint>
      <FieldTitle>Deposit to book</FieldTitle>
      <Chips label="Deposit to book" options={DEPOSITS} selected={[depositPercent]} onToggle={setDepositPercent} />
      <FieldTitle>Cancelling</FieldTitle>
      <Chips label="Cancellation terms" options={TERMS_OPTIONS} selected={[terms]} onToggle={(value) => setTerms(value as Terms)} />
      <Hint>{`${TERMS_OPTIONS.find((entry) => entry.value === terms)?.words} If you cancel, the buyer gets everything back.`}</Hint>

      {saved && saved.status !== "DRAFT" ? <KitchenButton title={saved.status === "LIVE" ? "Pause bookings" : "Turn bookings back on"} line busy={busy} onPress={() => void pause()} /> : null}
      {!saved || saved.status === "DRAFT" ? <KitchenButton title="Save without going live" line busy={busy} onPress={() => void save(false)} /> : null}
      {saved ? <KitchenButton title="Remove package" line onPress={() => setAsking(true)} /> : null}
      {asking ? <AskFirst question="Remove this package?" body="Bookings already made stay as they are." yes="Remove" no="Keep it" busy={busy} onYes={() => void remove()} onNo={() => setAsking(false)} /> : null}
    </SetupScreen>
  );
}
