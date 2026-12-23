import React, { useCallback, useEffect, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";

import { MonthGrid } from "../../components/home-cook/KitchenInputs";
import { Chips, FieldTitle, Hint, SetupScreen, TextField } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { addDays, shortDay } from "../../services/kitchenService";
import { kitchenToolsService, reasonOf } from "../../services/kitchenToolsService";
import { classifyFailure } from "../../utils/disputeHelpers";

const TITLE = "Batch details";
const STORAGE = ["Keep in the fridge, below 5°C", "Keep frozen, at -18°C", "Keep in a cool, dry place", "Keep hot, eat straight away"];

/** What goes on the label for food made in one go. Every date is the cook's own answer. */
export default function KitchenBatchScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id: string; date: string; title?: string }>();
  const [today, setToday] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [madeOn, setMadeOn] = useState("");
  const [useBy, setUseBy] = useState<string | null>(null);
  const [month, setMonth] = useState(params.date.slice(0, 7));
  const [storage, setStorage] = useState("");
  const [heating, setHeating] = useState("");
  const [failure, setFailure] = useState<unknown>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setFailure(null);
    try {
      const prep = await kitchenToolsService.prep(params.date);
      const saved = prep.batches.find((batch) => batch.mealId === params.id);
      setCode(saved?.code ?? params.date.slice(5).replace("-", ""));
      setMadeOn(saved?.madeOn ?? (prep.today < params.date ? prep.today : params.date));
      setUseBy(saved?.useBy ?? null);
      setStorage(saved?.storage ?? "");
      setHeating(saved?.heating ?? "");
      setToday(prep.today);
    } catch (err) {
      setFailure(err);
    }
  }, [params.date, params.id]);
  useEffect(() => void load(), [load]);
  useEffect(() => setError(null), [code]);

  const back = () => (router.canGoBack() ? router.back() : router.replace(`/(kitchen)/kitchen-prep?date=${params.date}` as never));
  if (failure) return <SetupScreen title={TITLE} onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!today) return <SetupScreen title={TITLE} onBack={back}><LoadingState label="Loading..." /></SetupScreen>;

  const made = [...new Set([0, 1, 2, 3].map((back_) => addDays(params.date, -back_)).filter((day) => day <= today || day === madeOn).concat(madeOn))].sort();
  const save = async () => {
    if (!code.trim()) return setError("Give this batch a short name.");
    setBusy(true);
    setError(null);
    try {
      await kitchenToolsService.saveBatch(params.id, { date: params.date, code: code.trim(), madeOn, useBy, storage: storage.trim(), heating: heating.trim() });
      back();
    } catch (err) {
      setError(reasonOf(err, "We couldn't save this batch. Try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SetupScreen title={TITLE} subtitle={`${params.title ? `${params.title}, ` : ""}${shortDay(params.date)}`} onBack={back} action="Save batch" onAction={() => void save()} busy={busy} error={error}>
      <Hint>This prints on every label for this meal. If something goes wrong, it shows us exactly who got this food.</Hint>
      <TextField label="Batch name" value={code} onChange={setCode} maxLength={30} />
      <FieldTitle>Made on</FieldTitle>
      <Chips label="Made on" options={made.map((day) => ({ value: day, label: day === today ? "Today" : shortDay(day) }))} selected={[madeOn]} onToggle={setMadeOn} />
      <FieldTitle>{useBy ? `Use by ${shortDay(useBy)}` : "Use by"}</FieldTitle>
      <MonthGrid month={month} onMonth={setMonth} selected={useBy} onSelect={(day) => setUseBy(day === useBy ? null : day)} today={params.date} />
      <Hint>Choose the date yourself, from how you cooked and stored it. We never guess it.</Hint>
      <FieldTitle>How to store it</FieldTitle>
      <Chips label="How to store it" options={STORAGE.map((text) => ({ value: text, label: text }))} selected={[storage]} onToggle={(text) => setStorage(text === storage ? "" : text)} />
      <TextField label="How to heat it (optional)" value={heating} onChange={setHeating} placeholder="Heat until piping hot all through" maxLength={200} />
    </SetupScreen>
  );
}
