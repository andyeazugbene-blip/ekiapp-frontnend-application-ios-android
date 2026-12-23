import React, { useCallback, useEffect, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";

import { Card, PhotoField } from "../../components/home-cook/KitchenInputs";
import { Row, Stepper } from "../../components/home-cook/KitchenRows";
import { Chips, FieldTitle, Heading, Hint, LinkButton, Notice, SetupScreen, TextField } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { bookingsService, type ChefPackage, type ChefProfile } from "../../services/bookingsService";
import { WEEKDAYS, fromCents, money, moneySign, toCents } from "../../services/kitchenService";
import { reasonOf } from "../../services/kitchenToolsService";
import { classifyFailure } from "../../utils/disputeHelpers";

const TITLE = "Set up your chef profile";
const GAPS = [0, 30, 60, 90, 120, 180, 240].map((minutes) => ({ value: String(minutes), label: minutes === 0 ? "None" : minutes < 60 ? `${minutes} min` : `${minutes / 60} h`.replace(".5 h", "½ h") }));
const LOOK = { DRAFT: { text: "Not live", tone: "plain" }, LIVE: { text: "Live", tone: "good" }, PAUSED: { text: "Paused", tone: "wait" } } as const;

/** C01 to C03: how the chef presents themself, when they work, and their packages. */
export default function KitchenChefScreen() {
  const router = useRouter();
  const [loaded, setLoaded] = useState<{ profile: ChefProfile | null; packages: ChefPackage[]; currency: string } | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [headline, setHeadline] = useState("");
  const [bio, setBio] = useState("");
  const [experience, setExperience] = useState("");
  const [languages, setLanguages] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [area, setArea] = useState("");
  const [travel, setTravel] = useState("");
  const [leadDays, setLeadDays] = useState(3);
  const [weekdays, setWeekdays] = useState<string[]>(["5", "6", "0"]);
  const [perDay, setPerDay] = useState(1);
  const [before, setBefore] = useState(120);
  const [after, setAfter] = useState(60);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const load = useCallback(async () => {
    setFailure(null);
    try {
      const [{ profile }, { items }] = await Promise.all([bookingsService.chef(), bookingsService.packages()]);
      setLoaded({ profile, packages: items, currency: items[0]?.currency ?? "GBP" });
      if (profile) {
        setHeadline(profile.headline);
        setBio(profile.bio ?? "");
        setExperience(profile.experience ?? "");
        setLanguages(profile.languages.join(", "));
        setPhoto(profile.photos[0] ?? null);
        setArea(profile.serviceArea);
        setTravel(profile.travelFeeInCents ? fromCents(profile.travelFeeInCents) : "");
        setLeadDays(profile.leadDays);
        setWeekdays(profile.weekdays.map(String));
        setPerDay(profile.maxPartiesPerDay);
        setBefore(profile.bufferBeforeMinutes);
        setAfter(profile.bufferAfterMinutes);
      }
    } catch (err) {
      setFailure(err);
    }
  }, []);
  useFocusEffect(useCallback(() => void load(), [load]));
  useEffect(() => { setError(null); setSaved(false); }, [headline, bio, experience, languages, photo, area, travel, leadDays, weekdays, perDay, before, after]);

  const back = () => (router.canGoBack() ? router.back() : router.replace("/(vendor-onboarding)/kitchen-setup" as never));
  if (failure) return <SetupScreen title={TITLE} onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!loaded) return <SetupScreen title={TITLE} onBack={back}><LoadingState label="Loading..." /></SetupScreen>;

  const save = async () => {
    if (uploading) return setError("Wait for your photo to finish uploading.");
    if (!headline.trim()) return setError("Write a headline, like \"West African tasting menus\".");
    if (!area.trim()) return setError("Say where you'll travel to cook.");
    if (travel.trim() && toCents(travel) === null) return setError("Check the travel fee.");
    if (weekdays.length === 0) return setError("Choose at least one day you cook for guests.");
    setBusy(true);
    setError(null);
    try {
      const { profile } = await bookingsService.saveChef({
        headline: headline.trim(), bio: bio.trim(), experience: experience.trim(),
        languages: languages.split(",").map((entry) => entry.trim()).filter(Boolean).slice(0, 8),
        photos: photo ? [photo] : [], serviceArea: area.trim(), travelFeeInCents: toCents(travel) ?? 0,
        leadDays, weekdays: weekdays.map(Number), maxPartiesPerDay: perDay, bufferBeforeMinutes: before, bufferAfterMinutes: after,
      });
      setLoaded((now) => (now ? { ...now, profile } : now));
      setSaved(true);
    } catch (err) {
      setError(reasonOf(err, "Your profile wasn't saved. Try again."));
    } finally {
      setBusy(false);
    }
  };
  const toggleDay = (value: string) => setWeekdays((all) => (all.includes(value) ? all.filter((entry) => entry !== value) : [...all, value]));

  return (
    <SetupScreen title={TITLE} subtitle="Tell buyers what you cook, add photos and your service area." onBack={back} action="Save profile" onAction={() => void save()} busy={busy} error={error}>
      {saved ? <Notice tone="good" title="Saved">Buyers see this on your store page.</Notice> : null}
      {!loaded.profile ? <Notice tone="info" title="Start with your profile">Buyers read it before they book. Then add a package with a set menu and price.</Notice> : null}

      <Heading>Your packages</Heading>
      {loaded.packages.length === 0 ? <Hint>A package is a set menu at a set price, like "Supper for 6". Buyers can also ask you for something custom.</Hint> : null}
      {loaded.packages.map((entry) => (
        <Row
          key={entry.id}
          title={entry.title}
          lines={[`${money(entry.priceInCents, entry.currency)}${entry.perPerson ? " a person" : ""} · ${entry.minGuests} to ${entry.maxGuests} guests`, entry.missing.length ? `To do: ${entry.missing.join(", ")}` : entry.instantBook ? "Buyers can book free dates straight away" : "Buyers ask, you quote"]}
          pill={LOOK[entry.status]}
          onPress={() => router.push(`/(kitchen)/kitchen-package?id=${encodeURIComponent(entry.id)}` as never)}
        />
      ))}
      <LinkButton title="Add a package" onPress={() => router.push("/(kitchen)/kitchen-package" as never)} />

      <Heading>About you</Heading>
      <PhotoField uri={photo} onChange={setPhoto} onBusy={setUploading} />
      <TextField label="Headline" value={headline} onChange={setHeadline} placeholder="West African tasting menus" maxLength={120} />
      <TextField label="About you (optional)" value={bio} onChange={setBio} multiline placeholder="Where you learned to cook and what you love making" maxLength={2000} />
      <TextField label="Experience (optional)" value={experience} onChange={setExperience} multiline placeholder="Ten years in restaurant kitchens" maxLength={1000} />
      <TextField label="Languages (optional)" value={languages} onChange={setLanguages} placeholder="English, Yoruba" maxLength={200} />

      <Heading>When can you cook for guests?</Heading>
      <TextField label="How far will you travel?" value={area} onChange={setArea} placeholder="Leeds and York" maxLength={200} />
      <TextField label={`Travel fee (${moneySign(loaded.currency)}, optional)`} value={travel} onChange={setTravel} keyboardType="decimal-pad" placeholder="No travel fee" hint="Added to every quote." maxLength={8} />
      <FieldTitle>Available days</FieldTitle>
      <Chips label="Available days" options={WEEKDAYS} selected={weekdays} onToggle={toggleDay} />
      <Card>
        <Stepper label="Days' notice you need" value={leadDays} min={1} max={90} onChange={setLeadDays} />
        <Stepper label="Bookings per day" value={perDay} min={1} max={5} onChange={setPerDay} />
      </Card>
      <FieldTitle>Time to get there and set up</FieldTitle>
      <Chips label="Time to get there and set up" options={GAPS} selected={[String(before)]} onToggle={(value) => setBefore(Number(value))} />
      <FieldTitle>Time to clear up after</FieldTitle>
      <Chips label="Time to clear up after" options={GAPS} selected={[String(after)]} onToggle={(value) => setAfter(Number(value))} />
      <Hint>We use these to stop two bookings landing on top of each other, including your cooking days and events.</Hint>
    </SetupScreen>
  );
}
