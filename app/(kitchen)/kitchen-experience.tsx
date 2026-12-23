import React, { useCallback, useEffect, useState } from "react";
import { Share } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";

import { useAllowancePrompt } from "../../components/home-cook/AllowancePrompt";
import { PhotoField, Tick } from "../../components/home-cook/KitchenInputs";
import { KitchenButton, Row } from "../../components/home-cook/KitchenRows";
import { Chips, FieldTitle, Heading, Hint, LinkButton, Notice, SetupScreen, TextField } from "../../components/home-cook/SetupUI";
import { useUnsaved } from "../../components/home-cook/Unsaved";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { bookingsService, EXPERIENCE_KINDS, type EventDate, type Experience, type ExperienceKind } from "../../services/bookingsService";
import { homeCookService } from "../../services/homeCookService";
import { money, shortDay } from "../../services/kitchenService";
import { reasonOf } from "../../services/kitchenToolsService";
import { classifyFailure } from "../../utils/disputeHelpers";
import { DATE_LOOK } from "./kitchen-events";
import { DIETARY_OPTIONS } from "../../utils/dietary";
import { withSharePlace } from "../../utils/shareLinks";

const LENGTHS = [90, 120, 150, 180, 240].map((value) => ({ value: String(value), label: value % 60 ? `${Math.floor(value / 60)}½ hours` : `${value / 60} hours` }));

/** E02: what guests come for. Dates and seats are added underneath. */
export default function KitchenExperienceScreen() {
  const router = useRouter();
  const allowance = useAllowancePrompt();
  const params = useLocalSearchParams<{ id?: string }>();
  const [saved, setSaved] = useState<(Experience & { sessions: EventDate[] }) | null>(null);
  const [allergenItems, setAllergenItems] = useState<{ value: string; label: string }[] | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<ExperienceKind>("SUPPER_CLUB");
  const [description, setDescription] = useState("");
  const [menu, setMenu] = useState("");
  const [length, setLength] = useState("180");
  const [language, setLanguage] = useState("");
  const [ageRule, setAgeRule] = useState("");
  const [accessibility, setAccessibility] = useState("");
  const [arrival, setArrival] = useState("");
  const [dietary, setDietary] = useState<string[]>([]);
  const [allergens, setAllergens] = useState<string[]>([]);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setFailure(null);
    try {
      const [state, entry] = await Promise.all([homeCookService.state(), params.id ? bookingsService.experience(params.id) : null]);
      setAllergenItems((state.place?.allergens.items ?? []).map((value) => ({ value, label: value })));
      if (entry) {
        setSaved(entry);
        setPhoto(entry.images[0] ?? null);
        setTitle(entry.title);
        setKind(entry.kind);
        setDescription(entry.description);
        setMenu(entry.menu);
        setLength(String(entry.durationMinutes));
        setLanguage(entry.language ?? "");
        setAgeRule(entry.ageRule ?? "");
        setAccessibility(entry.accessibility ?? "");
        setArrival(entry.arrivalNote ?? "");
        setDietary(entry.dietary);
        setAllergens(entry.allergens);
        setChecked(entry.allergensChecked);
      }
      unsaved.loaded(Boolean(entry));
    } catch (err) {
      setFailure(err);
    }
  }, [params.id]);
  useFocusEffect(useCallback(() => void load(), [load]));
  useEffect(() => setError(null), [photo, title, kind, description, menu, length, language, ageRule, accessibility, arrival, dietary, allergens, checked]);

  const heading = saved?.title ?? "What will your guests experience?";
  const back = () => (router.canGoBack() ? router.back() : router.replace("/(kitchen)/kitchen-events" as never));
  const unsaved = useUnsaved([photo, title, kind, description, menu, length, language, ageRule, accessibility, arrival, dietary, allergens, checked]);
  if (failure) return <SetupScreen title={heading} onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!allergenItems || (params.id && !saved)) return <SetupScreen title={heading} onBack={back}><LoadingState label="Loading..." /></SetupScreen>;

  const save = async (goLive: boolean) => {
    if (uploading) return setError("Wait for your photo to finish uploading.");
    if (goLive && !photo) return setError("Add a photo. It's the first thing guests see.");
    if (!title.trim()) return setError("Give the event a name.");
    if (description.trim().length < 20) return setError("Tell guests what the evening is like, in a sentence or two.");
    if (!menu.trim()) return setError("Write the menu, course by course.");
    if (!checked) return setError("Tick the box to say you've checked the allergens.");
    setBusy(true);
    setError(null);
    try {
      let next = await bookingsService.saveExperience(saved?.id ?? null, {
        title: title.trim(), kind, description: description.trim(), images: photo ? [photo] : [], menu: menu.trim(), durationMinutes: Number(length),
        language: language.trim(), ageRule: ageRule.trim(), accessibility: accessibility.trim(), arrivalNote: arrival.trim(),
        dietary, allergens, mayContain: (saved?.mayContain ?? []).filter((entry) => !allergens.includes(entry)), allergensChecked: checked,
      });
      // Kept even if going live is refused, so trying again edits this event instead of adding another.
      unsaved.saved();
      if (!saved) router.setParams({ id: next.id });
      setSaved(await bookingsService.experience(next.id));
      if (goLive && next.status !== "LIVE") {
        next = await bookingsService.setExperienceStatus(next.id, "LIVE");
        setSaved(await bookingsService.experience(next.id));
      }
    } catch (err) {
      if (allowance.caught(err)) return;
      setError(reasonOf(err, "The event wasn't saved. Try again."));
    } finally {
      setBusy(false);
    }
  };
  allowance.again.current = () => void save(true);
  const shareLink = () => {
    if (saved?.bookingUrl) void Share.share({ message: `Join me for ${saved.title}. See the dates and book your seats: ${withSharePlace(saved.bookingUrl, "more")}` }).catch(() => undefined);
  };
  const toggle = (list: string[], set: (next: string[]) => void) => (value: string) => set(list.includes(value) ? list.filter((entry) => entry !== value) : [...list, value]);

  return (
    <SetupScreen title={heading} subtitle={saved ? "Dining event" : "Description, menu, how long it lasts and dietary details"} onBack={back} action={saved?.status === "LIVE" ? "Save" : "Save and go live"} onAction={() => void save(true)} busy={busy} error={error}>
      {unsaved.prompt}
      {allowance.prompt}
      {allowance.drafted ? <Notice tone="wait" title="Saved as a draft">It isn't live. Publish it when you have room in your free allowance, or with membership.</Notice> : null}
      {saved ? (
        <>
          <Heading>Dates</Heading>
          {saved.status !== "LIVE" ? <Hint>Go live first, then open dates for guests to book.</Hint> : null}
          {saved.sessions.length === 0 ? <Hint>Add a date with a place, a time and how many seats.</Hint> : null}
          {saved.sessions.map((entry) => (
            <Row
              key={entry.id}
              title={`${shortDay(entry.date)}, ${entry.fromTime} to ${entry.toTime}`}
              lines={[`${entry.venueName} · ${entry.seatsPaid} of ${entry.capacity} paid`, entry.inviteOnly ? "Invite only" : null]}
              pill={DATE_LOOK(entry)}
              right={money(entry.priceInCents, entry.currency)}
              onPress={() => router.push(`/(kitchen)/kitchen-event-date?id=${encodeURIComponent(entry.id)}&experienceId=${encodeURIComponent(saved.id)}` as never)}
            />
          ))}
          <LinkButton title="Add a date" onPress={() => router.push(`/(kitchen)/kitchen-event-date?experienceId=${encodeURIComponent(saved.id)}` as never)} />
        </>
      ) : null}

      <Heading>The event</Heading>
      <PhotoField uri={photo} onChange={setPhoto} onBusy={setUploading} />
      <TextField label="Name" value={title} onChange={setTitle} placeholder="Lagos supper club" maxLength={120} />
      <FieldTitle>Kind</FieldTitle>
      <Chips label="Experience type" options={EXPERIENCE_KINDS} selected={[kind]} onToggle={(value) => setKind(value as ExperienceKind)} />
      <TextField label="What guests will eat, see and do" value={description} onChange={setDescription} multiline placeholder="Five courses and stories from home, at one long table" maxLength={2000} />
      <TextField label="Menu" value={menu} onChange={setMenu} multiline placeholder={"Pepper soup\nSuya\nJollof with chicken"} maxLength={3000} />
      <FieldTitle>About how long</FieldTitle>
      <Chips label="About how long" options={LENGTHS} selected={[length]} onToggle={setLength} />
      <TextField label="Language (optional)" value={language} onChange={setLanguage} placeholder="English" maxLength={60} />
      <TextField label="Age limit (optional)" value={ageRule} onChange={setAgeRule} placeholder="Adults only" maxLength={120} />
      <TextField label="Access (optional)" value={accessibility} onChange={setAccessibility} placeholder="Step-free, one floor" maxLength={300} />
      <TextField label="On arrival (optional)" value={arrival} onChange={setArrival} placeholder="Ring the green door" hint="On paid tickets only." maxLength={300} />

      <Heading>Allergens and dietary options</Heading>
      <FieldTitle>Suitable for</FieldTitle>
      <Chips label="Suitable for" options={DIETARY_OPTIONS} selected={dietary} onToggle={toggle(dietary, setDietary)} />
      <FieldTitle>Contains</FieldTitle>
      <Chips label="Contains" options={allergenItems} selected={allergens} onToggle={toggle(allergens, setAllergens)} />
      <Tick label="I've checked every allergen in this menu" on={checked} onChange={setChecked} />

      {!saved || saved.status === "DRAFT" ? <KitchenButton title="Save without going live" line busy={busy} onPress={() => void save(false)} /> : null}
      {saved?.status === "LIVE" ? <Notice tone="good" title="Your experience is ready to share" action={saved.bookingUrl ? "Share booking link" : undefined} onAction={shareLink}>Guests can book any open date from your store page.</Notice> : null}
    </SetupScreen>
  );
}
