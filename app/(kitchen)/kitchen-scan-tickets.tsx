import React, { useCallback, useRef, useState } from "react";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";

import { CodeScanner } from "../../components/home-cook/CodeScanner";
import { Card } from "../../components/home-cook/KitchenInputs";
import { KitchenButton } from "../../components/home-cook/KitchenRows";
import { Hint, Notice, SetupScreen, TextField } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { bookingsService, ticketCodeOf, type GuestList } from "../../services/bookingsService";
import { shortDay } from "../../services/kitchenService";
import { reasonOf } from "../../services/kitchenToolsService";
import { classifyFailure } from "../../utils/disputeHelpers";
import { isOffline } from "../../utils/stallSales";

interface Result { tone: "good" | "wait" | "bad"; title: string; body: string | null; next: string }

/** E09: scan the guest's ticket or enter their code. */
export default function KitchenScanTicketsScreen() {
  const router = useRouter();
  const { id = "" } = useLocalSearchParams<{ id?: string }>();
  const [list, setList] = useState<GuestList | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [code, setCode] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The camera reports the same ticket many times a second. Only the first one counts.
  const reading = useRef(false);

  const load = useCallback(async () => {
    setFailure(null);
    try { setList(await bookingsService.guests(id)); } catch (err) { setFailure(err); }
  }, [id]);
  useFocusEffect(useCallback(() => void load(), [load]));

  const back = () => (router.canGoBack() ? router.back() : router.replace("/(kitchen)/kitchen-events" as never));
  const check = async (text: string, typed: boolean) => {
    if (reading.current) return;
    const ticket = ticketCodeOf(text);
    if (!ticket) {
      if (typed) return setError("Type the 6 letters and numbers on the guest's ticket.");
      reading.current = true;
      return setResult({ tone: "bad", title: "This isn't an Eki ticket", body: "Ask the guest to open their ticket page and show the square there.", next: "Try another ticket" });
    }
    reading.current = true;
    setBusy(true);
    setError(null);
    try {
      const next = await bookingsService.checkIn(id, { code: ticket });
      setList(next);
      setCode("");
      const who = next.scanned;
      const food = who?.dietary ? `Food needs: ${who.dietary}` : null;
      setResult(next.already
        ? { tone: "wait", title: who ? `Already checked in at ${who.at}` : "Already checked in", body: who ? `${who.name}. If this is someone else, ask to see their booking.` : null, next: "Scan another ticket" }
        : { tone: "good", title: "Checked in", body: [who?.name, food].filter(Boolean).join(". ") || null, next: "Scan next ticket" });
    } catch (err) {
      const reason = (err as { code?: string }).code;
      if (reason === "TICKET_OTHER_DATE") setResult({ tone: "bad", title: "This ticket is for another date", body: "Nobody was checked in.", next: "Try another ticket" });
      else if (reason === "TICKET_NOT_FOUND") setResult({ tone: "bad", title: "We can't find this ticket", body: "It may have been cancelled or refunded. You can look for the guest's name in your list.", next: "Try another ticket" });
      else setResult({ tone: "bad", title: "Nobody was checked in", body: isOffline(err) ? "You're offline. Connect and try again." : reasonOf(err, "That didn't work. Try again."), next: "Try again" });
    } finally {
      setBusy(false);
    }
  };
  const again = () => { reading.current = false; setResult(null); setError(null); };

  if (failure) return <SetupScreen title="Check in" onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!list) return <SetupScreen title="Check in" onBack={back}><LoadingState label="Loading..." /></SetupScreen>;
  const { session } = list;
  return (
    <SetupScreen title="Check in" subtitle={`${session.title}, ${shortDay(session.date)}`} onBack={back} action={result?.next} onAction={again}>
      {result ? <Notice tone={result.tone} title={result.title}>{result.body}</Notice> : (
        <>
          <CodeScanner paused={busy} label="Point at the square on the ticket" why="Scan the square on each guest's ticket to check them in. Eki doesn't keep any pictures." onCode={(text) => void check(text, false)} />
          <Card>
            <TextField label="Ticket code" value={code} onChange={(value) => { setCode(value.toUpperCase()); setError(null); }} autoCapitalize="characters" placeholder="Enter code" maxLength={6} />
            {error ? <Notice tone="bad" title={error} /> : null}
            <KitchenButton title="Check in" busy={busy} onPress={() => void check(code, true)} />
          </Card>
          <Hint>Scan the guest's ticket or enter their code.</Hint>
        </>
      )}
      <Hint>{`${list.checkedIn} of ${list.guests.length} guests are in.`}</Hint>
    </SetupScreen>
  );
}
