import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "expo-router";

import { Chips, ChoiceCard, FieldTitle, Hint, SetupScreen } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { CHANNEL_COPY, METHOD_COPY, homeCookService, type HomeCookMethod, type HomeCookOptions, type HomeCookState } from "../../services/homeCookService";
import { classifyFailure } from "../../utils/disputeHelpers";

const HUB = "/(vendor-onboarding)/kitchen-setup" as never;

export default function KitchenMethodsScreen() {
  const router = useRouter();
  const [options, setOptions] = useState<HomeCookOptions | null>(null);
  const [state, setState] = useState<HomeCookState | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [methods, setMethods] = useState<HomeCookMethod[]>([]);
  const [channels, setChannels] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setFailure(null);
    try {
      const [nextOptions, nextState] = await Promise.all([homeCookService.options(), homeCookService.state()]);
      if (!nextState.kitchen) {
        router.replace("/(vendor-onboarding)/kitchen" as never);
        return;
      }
      setMethods(nextState.kitchen.methods);
      setChannels(nextState.kitchen.buyerChannels);
      setOptions(nextOptions);
      setState(nextState);
    } catch (err) {
      setFailure(err);
    }
  }, [router]);
  useEffect(() => {
    void load();
  }, [load]);

  // An old message must not stay once the answer it was about has changed.
  useEffect(() => setError(null), [methods, channels]);

  const back = () => router.dismissTo(HUB);
  if (failure) return <SetupScreen title="How would you like to sell?" onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!options || !state?.kitchen || !state.place) return <SetupScreen title="How would you like to sell?"><LoadingState label="Loading..." /></SetupScreen>;

  const { fromHome } = state.place;
  const atHome = state.kitchen.premisesType === "HOME";
  const noteFor = (method: HomeCookMethod) =>
    atHome && fromHome[method] !== "ALLOWED" ? "Needs a different kitchen or permit where you are" : null;
  const blocked = atHome && methods.some((method) => fromHome[method] === "NOT_ALLOWED");

  const toggle = <T extends string>(list: T[], value: T): T[] => (list.includes(value) ? list.filter((entry) => entry !== value) : [...list, value]);
  const pickChannel = (value: string) =>
    setChannels((current) => (value === "NOT_SELLING_YET" ? (current.includes(value) ? [] : [value]) : toggle(current.filter((entry) => entry !== "NOT_SELLING_YET"), value)));

  const save = async () => {
    if (methods.length === 0) return setError("Choose at least one way to sell.");
    setError(null);
    setBusy(true);
    try {
      await homeCookService.saveMethods(methods, channels);
      router.dismissTo(HUB);
    } catch (err) {
      setError(err instanceof Error ? err.message : "We couldn't save your choices. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <SetupScreen title="How would you like to sell?" subtitle="Choose all that apply. You can add more later." onBack={back} action="Continue" onAction={() => void save()} busy={busy} error={error}>
      {options.methods.map((method) => (
        <ChoiceCard
          key={method}
          multiple
          icon={METHOD_COPY[method].icon as never}
          title={METHOD_COPY[method].title}
          body={METHOD_COPY[method].body}
          note={noteFor(method)}
          selected={methods.includes(method)}
          onPress={() => setMethods((current) => toggle(current, method))}
        />
      ))}
      {blocked ? <Hint>{`Home-cooked meals need a local permit where you live. You can still sell from a licensed kitchen, sell foodstuffs, or cook at your buyers' homes. Your menu is saved. To use a shared or commercial kitchen, change it under "Your kitchen".`}</Hint> : null}
      <FieldTitle>Where do your buyers find you now?</FieldTitle>
      <Chips label="Where buyers find you" options={options.buyerChannels.map((value) => ({ value, label: CHANNEL_COPY[value] ?? value }))} selected={channels} onToggle={pickChannel} />
      <Hint>We'll tailor your sharing tools.</Hint>
    </SetupScreen>
  );
}
