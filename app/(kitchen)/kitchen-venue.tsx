import React, { useCallback, useEffect, useState } from "react";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";

import { Card } from "../../components/home-cook/KitchenInputs";
import { Stepper } from "../../components/home-cook/KitchenRows";
import { Chips, FieldTitle, Heading, Hint, Notice, SetupScreen, TextField } from "../../components/home-cook/SetupUI";
import { PhotoAttach } from "../../components/shared/PhotoAttach";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { useAssetUpload } from "../../hooks/useAssetUpload";
import { bookingsService, type Venue, type VenueKind } from "../../services/bookingsService";
import { reasonOf } from "../../services/kitchenToolsService";
import { classifyFailure } from "../../utils/disputeHelpers";
import { VENUE_LOOK } from "./kitchen-events";

const KINDS = [{ value: "HOME", label: "My home" }, { value: "VENUE", label: "A hired venue" }, { value: "OUTDOOR", label: "Outdoors" }];
const MAX_BYTES = 10 * 1024 * 1024;

/** E01: a place where guests come to eat. Eki checks it before seats go on sale. */
export default function KitchenVenueScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string }>();
  const upload = useAssetUpload("verification", MAX_BYTES);
  const [venue, setVenue] = useState<Venue | null>(null);
  const [ready, setReady] = useState(!params.id);
  const [failure, setFailure] = useState<unknown>(null);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<VenueKind>("HOME");
  const [area, setArea] = useState("");
  const [address, setAddress] = useState("");
  const [capacity, setCapacity] = useState(8);
  const [access, setAccess] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const show = (next: Venue) => {
    setVenue(next);
    setName(next.name);
    setKind(next.kind);
    setArea(next.area);
    setAddress(next.address);
    setCapacity(next.capacity);
    setAccess(next.accessNotes ?? "");
  };
  const load = useCallback(async () => {
    if (!params.id) return;
    setFailure(null);
    try {
      const found = (await bookingsService.venues()).items.find((entry) => entry.id === params.id);
      if (found) show(found);
      setReady(true);
    } catch (err) {
      setFailure(err);
    }
  }, [params.id]);
  useFocusEffect(useCallback(() => void load(), [load]));
  useEffect(() => setError(null), [name, kind, area, address, capacity, access, upload.state.status]);

  const heading = venue?.name ?? "Confirm your venue details";
  const back = () => (router.canGoBack() ? router.back() : router.replace("/(kitchen)/kitchen-events" as never));
  if (failure) return <SetupScreen title={heading} onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={() => void load()} /></SetupScreen>;
  if (!ready) return <SetupScreen title={heading} onBack={back}><LoadingState label="Loading..." /></SetupScreen>;

  const locked = venue?.status === "SUBMITTED";
  const send = async () => {
    if (upload.state.status === "uploading") return setError("Wait for your document to finish uploading.");
    if (!name.trim()) return setError("Give the place a name guests will recognise.");
    if (!area.trim()) return setError("Write the area, like a neighbourhood. Guests see it before they pay.");
    if (address.trim().length < 6) return setError("Write the full address. Guests only see it once they've paid.");
    setBusy(true);
    setError(null);
    try {
      const input = { name: name.trim(), kind, area: area.trim(), address: address.trim(), capacity, accessNotes: access.trim() };
      const before = new Set((await bookingsService.venues()).items.map((entry) => entry.id));
      let list = (await bookingsService.saveVenue(venue?.id ?? null, input)).items;
      const mine = venue ? list.find((entry) => entry.id === venue.id) : list.find((entry) => !before.has(entry.id));
      if (!mine) throw new Error("The place wasn't saved. Try again.");
      if (upload.state.assetId) {
        list = (await bookingsService.venueDocument(mine.id, upload.state.assetId)).items;
        upload.reset();
      }
      const now = list.find((entry) => entry.id === mine.id)!;
      if (now.status !== "APPROVED" && now.status !== "SUBMITTED") list = (await bookingsService.submitVenue(mine.id)).items;
      show(list.find((entry) => entry.id === mine.id)!);
    } catch (err) {
      setError(reasonOf(err, "The place wasn't saved. Try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SetupScreen title={heading} subtitle={venue ? VENUE_LOOK[venue.status].text : "Where guests come to eat"} onBack={back} action={locked ? undefined : venue?.status === "APPROVED" ? "Save changes" : "Send to Eki to check"} onAction={() => void send()} busy={busy} error={error}>
      {venue?.status === "SUBMITTED" ? <Notice tone="wait" title="Eki is checking this place">We'll tell you when it's done. You can set up your event and dates meanwhile.</Notice> : null}
      {venue?.status === "APPROVED" ? <Notice tone="good" title="Approved">{venue.expiresOn ? `Your check runs until ${venue.expiresOn}. ` : ""}A new address or more guests sends it back for a quick check.</Notice> : null}
      {venue?.status === "CHANGES_NEEDED" || venue?.status === "DECLINED" ? <Notice tone="bad" title={venue.status === "DECLINED" ? "Not approved" : "Eki needs a change"}>{venue.sellerNote ?? "Contact Eki support to talk about it."}</Notice> : null}

      <TextField label="Name" value={name} onChange={setName} placeholder="Ada's dining room" maxLength={80} />
      <FieldTitle>What kind of place</FieldTitle>
      <Chips label="What kind of place" options={KINDS} selected={[kind]} onToggle={(value) => setKind(value as VenueKind)} />
      <TextField label="Area" value={area} onChange={setArea} placeholder="Headingley, Leeds" hint="Shown on your event page." maxLength={120} />
      <TextField label="Full address" value={address} onChange={setAddress} multiline placeholder="Number, street, postcode" hint="Only guests who've paid see it, on their ticket." maxLength={300} />
      <Card>
        <Stepper label="Most guests at once" value={capacity} min={1} max={200} onChange={setCapacity} />
      </Card>
      <TextField label="Getting in (optional)" value={access} onChange={setAccess} multiline placeholder="Two steps at the door, no lift" maxLength={500} />

      <Heading>Proof you can host here</Heading>
      <Hint>{kind === "HOME" ? "A photo of a recent bill or your tenancy with your name and this address." : "A photo of your booking or hire agreement for this place."} Only Eki's review team can open it.</Hint>
      {venue?.hasEvidence && !upload.state.previewUri ? <Hint>Your document is saved. Add another only to replace it.</Hint> : null}
      <PhotoAttach state={upload.state} onPick={(source) => void upload.pick(source)} onPickPdf={() => void upload.pickPdf()} onRetry={() => void upload.retry()} onRemove={upload.reset} maxLabel="Up to 10 MB." disabled={locked} />
    </SetupScreen>
  );
}
