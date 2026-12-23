import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "expo-router";

import { Chips, ChoiceCard, ErrorText, FieldTitle, Heading, Hint, LinkButton, Notice, SetupScreen, TextField } from "../../components/home-cook/SetupUI";
import { SelectBox } from "../../components/onboarding/FigmaNativeUI";
import { CountrySelectField } from "../../components/shared/CountrySelectField";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { ApiRequestError } from "../../services/api";
import { homeCookService, type HomeCookOptions, type HomeCookState, type KitchenInput, type PlaceRules, type RegistrationAnswer } from "../../services/homeCookService";
import { useAuthStore } from "../../stores/authStore";
import { classifyFailure } from "../../utils/disputeHelpers";
import { goBackOrReplace } from "../../utils/navigation";

const ANSWERS: { value: RegistrationAnswer; label: string }[] = [
  { value: "YES", label: "Yes" },
  { value: "WAITING", label: "I've applied and I'm waiting" },
  { value: "NOT_YET", label: "Not yet" },
  { value: "NOT_SURE", label: "Not sure" },
];
const BUSINESS_FORMS = ["Just me", "Registered business", "Partnership", "Charity or community group"];

/** Only a suggestion: the seller always confirms where they cook. */
function suggestedCountry(options: HomeCookOptions): string {
  const user = useAuthStore.getState().user;
  const home = user && "country" in user ? user.country : undefined;
  const known = options.countries.find((country) => country.name === home || country.code === home);
  if (known) return known.code;
  const region = /-([A-Z]{2})\b/.exec(Intl.DateTimeFormat().resolvedOptions().locale)?.[1] ?? "";
  return options.countries.some((country) => country.code === region) ? region : "";
}

export default function KitchenScreen() {
  const router = useRouter();
  const checkAuth = useAuthStore((s) => s.checkAuth);
  const [options, setOptions] = useState<HomeCookOptions | null>(null);
  const [state, setState] = useState<HomeCookState | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [step, setStep] = useState<1 | 2>(1);
  const [place, setPlace] = useState<PlaceRules | null>(null);
  const [placeError, setPlaceError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [askNewReview, setAskNewReview] = useState(false);

  const [country, setCountry] = useState("");
  const [region, setRegion] = useState("");
  const [city, setCity] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [name, setName] = useState("");
  const [premises, setPremises] = useState<KitchenInput["premisesType"]>("HOME");
  const [businessForm, setBusinessForm] = useState("");
  const [cuisines, setCuisines] = useState<string[]>([]);
  const [style, setStyle] = useState("");
  const [serviceArea, setServiceArea] = useState("");
  const [description, setDescription] = useState("");
  const [answer, setAnswer] = useState<RegistrationAnswer | null>(null);

  const load = useCallback(async () => {
    setFailure(null);
    try {
      const [nextOptions, nextState] = await Promise.all([homeCookService.options(), homeCookService.state()]);
      const kitchen = nextState.kitchen;
      setCountry(kitchen?.countryCode ?? nextState.store?.countryCode ?? suggestedCountry(nextOptions));
      if (kitchen) {
        setRegion(kitchen.regionCode);
        setCity(kitchen.city);
        setPostalCode(kitchen.postalCode ?? "");
        setPremises(kitchen.premisesType);
        setBusinessForm(kitchen.businessForm ?? "");
        setCuisines(kitchen.cuisines);
        setStyle(kitchen.cookingStyle ?? "");
        setServiceArea(kitchen.serviceArea ?? "");
        setAnswer(kitchen.registrationAnswer);
      }
      setName(nextState.store?.name ?? "");
      setDescription(nextState.store?.description ?? "");
      setOptions(nextOptions);
      setState(nextState);
    } catch (err) {
      setFailure(err);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  // An old message must not stay once the answer it was about has changed.
  useEffect(() => setError(null), [country, region, city, name, premises, cuisines, answer]);

  const chosen = useMemo(() => options?.countries.find((entry) => entry.code === country) ?? null, [options, country]);
  const regionName = chosen?.regions.find((entry) => entry.code === region)?.name ?? "";
  const placeReady = Boolean(chosen) && (chosen!.regions.length === 0 || Boolean(regionName));

  useEffect(() => {
    if (!placeReady) {
      setPlace(null);
      return;
    }
    let active = true;
    setPlaceError(null);
    homeCookService.place(country, region).then(
      (value) => active && setPlace(value),
      () => active && setPlaceError("We couldn't load the details for this place. Check your connection and choose it again."),
    );
    return () => {
      active = false;
    };
  }, [country, region, placeReady]);

  if (failure) return <SetupScreen title="Set up your kitchen" onBack={() => goBackOrReplace(router, "/launcher")}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!options || !state) return <SetupScreen title="Set up your kitchen"><LoadingState label="Loading..." /></SetupScreen>;
  if (!state.enabled) {
    return (
      <SetupScreen title="Set up your kitchen" onBack={() => goBackOrReplace(router, "/launcher")}>
        <Notice tone="info" title="Home Cook isn't open yet">We'll let you know when you can add a kitchen.</Notice>
      </SetupScreen>
    );
  }

  const existingStore = state.store !== null;
  const postcodeLabel = place?.words.postcode ?? "Postcode";

  const next = () => {
    if (!chosen) return setError("Choose your country or territory.");
    if (!placeReady) return setError(`Choose your ${chosen.regionLabel?.toLowerCase() ?? "region"}.`);
    if (!city.trim()) return setError("Add your town or city.");
    if (!place) return setError("One moment, we're loading the details for this place.");
    setError(null);
    setStep(2);
  };

  const save = async (confirmNewReview = false) => {
    if (!existingStore && name.trim().length < 2) return setError("Add your kitchen name.");
    if (cuisines.length === 0) return setError("Choose at least one cuisine.");
    setError(null);
    setBusy(true);
    try {
      await homeCookService.saveKitchen({
        storeName: name.trim(),
        countryCode: country,
        regionCode: region || undefined,
        city: city.trim(),
        postalCode: postalCode.trim() || undefined,
        premisesType: premises,
        businessForm: businessForm || undefined,
        cuisines,
        cookingStyle: style.trim() || undefined,
        serviceArea: serviceArea.trim() || undefined,
        description: description.trim() || undefined,
        registrationAnswer: place?.registrationQuestion ? answer : null,
        ...(confirmNewReview ? { confirmNewReview: true } : {}),
      });
      if (!existingStore) {
        await checkAuth();
        useAuthStore.getState().setLastDestination("sell");
      }
      setAskNewReview(false);
      if (state.kitchen) router.dismissTo("/(vendor-onboarding)/kitchen-setup" as never);
      else router.replace("/(vendor-onboarding)/kitchen-methods" as never);
    } catch (err) {
      if (err instanceof ApiRequestError && err.code === "HOME_COOK_NEW_REVIEW_NEEDED") setAskNewReview(true);
      else setError(err instanceof Error ? err.message : "We couldn't save your kitchen. Try again.");
    } finally {
      setBusy(false);
    }
  };

  if (step === 1) {
    return (
      <SetupScreen
        title="Set up your kitchen"
        subtitle="Step 1 of 2"
        onBack={() => goBackOrReplace(router, "/launcher")}
        action="Continue"
        onAction={next}
        error={error}
      >
        <Heading>Where is your food business based?</Heading>
        <Hint>Choose where you prepare, store or serve food. We'll tailor your setup to this location.</Hint>
        <FieldTitle>Country or territory</FieldTitle>
        <CountrySelectField
          options={options.countries}
          value={country || null}
          onSelect={(code) => {
            setCountry(code);
            setRegion("");
            setError(null);
          }}
          sheetTitle="Country or territory"
          placeholder="Choose your country"
          accessibilityLabel={chosen ? `Country: ${chosen.name}` : "Choose your country"}
        />
        {chosen && chosen.regions.length > 0 ? (
          <>
            <FieldTitle>{chosen.regionLabel ?? "Region"}</FieldTitle>
            <SelectBox
              value={regionName}
              options={chosen.regions.map((entry) => entry.name)}
              onChange={(picked) => {
                setRegion(chosen.regions.find((entry) => entry.name === picked)?.code ?? "");
                setError(null);
              }}
              title={chosen.regionLabel ?? "Region"}
              placeholder="Choose one"
            />
          </>
        ) : null}
        <TextField label="Town or city" value={city} onChange={setCity} maxLength={100} autoCapitalize="words" />
        <TextField label={`${postcodeLabel} (optional)`} value={postalCode} onChange={setPostalCode} maxLength={16} autoCapitalize="characters" />
        {placeError ? <ErrorText>{placeError}</ErrorText> : null}
        {place && chosen ? (
          <Notice tone="good" title={`Selling in ${regionName ? `${regionName}, ` : ""}${chosen.name}`}>
            {`Prices in ${place.currency} · ${place.units.volume === "QT" ? "quarts and pounds" : "litres and kilograms"} · ${place.allergens.label}. Not right? Change it above.`}
          </Notice>
        ) : null}
        {place && !place.ordersOpen ? (
          <Notice tone="wait" title="You can start now">
            {`Eki isn't taking paid home-cooked orders in ${regionName || chosen?.name} yet. You can build your store and menu, and we'll tell you when it opens.`}
          </Notice>
        ) : null}
        <Hint>Buyers see your business name and service area. Your private address is shown only when a selected service requires it.</Hint>
      </SetupScreen>
    );
  }

  return (
    <SetupScreen
      title="Set up your kitchen"
      subtitle="Step 2 of 2"
      onBack={() => {
        setError(null);
        setAskNewReview(false);
        setStep(1);
      }}
      action={askNewReview ? "Save and check again" : "Save and continue"}
      onAction={() => void save(askNewReview)}
      busy={busy}
      error={error}
    >
      <FieldTitle>What should buyers know about your business?</FieldTitle>
      {existingStore ? (
        <Notice tone="info" title={name}>Your store name, buyers and earnings stay the same.</Notice>
      ) : (
        <TextField label="Kitchen name" value={name} onChange={setName} maxLength={80} autoCapitalize="words" hint="Use the name your customers already know." />
      )}

      <FieldTitle>Where do you cook?</FieldTitle>
      <ChoiceCard icon="home-outline" title="At home" selected={premises === "HOME"} onPress={() => setPremises("HOME")} />
      <ChoiceCard icon="business-outline" title="Shared or commercial kitchen" body="A kitchen that already has its own permit." selected={premises === "PERMITTED_KITCHEN"} onPress={() => setPremises("PERMITTED_KITCHEN")} />

      <FieldTitle>What do you cook? Pick up to three</FieldTitle>
      <Chips
        label="Cuisines"
        options={options.cuisines.map((entry) => ({ value: entry, label: entry }))}
        selected={cuisines}
        onToggle={(value) => setCuisines((current) => (current.includes(value) ? current.filter((entry) => entry !== value) : current.length < 3 ? [...current, value] : current))}
      />

      {place?.registrationQuestion ? (
        <>
          <FieldTitle>{place.registrationQuestion}</FieldTitle>
          {ANSWERS.map((entry) => (
            <ChoiceCard key={entry.value} title={entry.label} selected={answer === entry.value} onPress={() => setAnswer(entry.value)} />
          ))}
          <Hint>Your answer doesn't stop you setting up. It decides which help we show.</Hint>
        </>
      ) : null}

      <FieldTitle>Business type (optional)</FieldTitle>
      <SelectBox value={businessForm} options={BUSINESS_FORMS} onChange={setBusinessForm} title="Business type" placeholder="Choose one" />
      <TextField label="Region or style (optional)" value={style} onChange={setStyle} maxLength={80} placeholder="e.g. Yoruba, Igbo, Delta, Ashanti" />
      <TextField label="Service area (optional)" value={serviceArea} onChange={setServiceArea} maxLength={160} placeholder="e.g. Leeds and Bradford" />
      <TextField label="About your kitchen (optional)" value={description} onChange={setDescription} maxLength={1000} multiline placeholder="Tell buyers what you're known for" />
      {askNewReview ? (
        <>
          <Notice tone="wait" title="This needs a new check">Changing where you cook means Eki checks your kitchen again. New orders stop until that's done.</Notice>
          <LinkButton title="Keep my kitchen as it is" onPress={() => router.dismissTo("/(vendor-onboarding)/kitchen-setup" as never)} />
        </>
      ) : null}
    </SetupScreen>
  );
}
