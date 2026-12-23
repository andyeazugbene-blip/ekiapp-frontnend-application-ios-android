import React, { useCallback, useEffect, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";

import { AskFirst, KitchenButton, Row } from "../../components/home-cook/KitchenRows";
import { MonthGrid, TimeStepper } from "../../components/home-cook/KitchenInputs";
import { ChoiceCard, Chips, ErrorText, FieldTitle, Heading, Hint, LinkButton, Notice, SetupScreen, TextField } from "../../components/home-cook/SetupUI";
import { MessageCard } from "../../components/home-cook/MessageCard";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import {
  AUDIENCE_LABELS, STATUS_PILL, campaignService, leftOutLines, money,
  type Campaign, type CampaignAudience, type CampaignChannel, type CampaignInput, type CampaignLink, type CampaignOptions, type CampaignPreview,
} from "../../services/sellerCampaignService";
import { classifyFailure } from "../../utils/disputeHelpers";
import { goBackOrReplace } from "../../utils/navigation";

const AUDIENCES = Object.keys(AUDIENCE_LABELS) as CampaignAudience[];
const FIRST_AUDIENCES: CampaignAudience[] = ["all_buyers", "followers", "repeat_buyers", "lapsed_30"];
const LINKS: { value: CampaignLink; label: string }[] = [
  { value: "STORE", label: "My store" },
  { value: "COOKING_DAY", label: "A cooking day" },
  { value: "SEASON", label: "A seasonal page" },
  { value: "ITEM", label: "One meal or product" },
];
const CHANNELS: { value: CampaignChannel; label: string }[] = [
  { value: "BEST", label: "Best for each person" },
  { value: "APP", label: "App only" },
  { value: "EMAIL", label: "Email only" },
];
const WHATSAPP: { value: CampaignChannel; label: string } = { value: "WHATSAPP", label: "WhatsApp only" };
const EMPTY: CampaignInput = { audience: "all_buyers", productId: null, channel: "BEST", title: "", message: "", linkKind: "STORE", linkId: null, promoCodeId: null };
const people = (count: number) => `${count} ${count === 1 ? "person" : "people"}`;
const textOf = (problem: unknown) => (problem instanceof Error && problem.message ? problem.message : "Something went wrong. Please try again.");

type Params = { id?: string; audience?: string; season?: string; fresh?: string };

/** Tabs keep a screen alive, so each message gets a form of its own. */
export default function CampaignScreen() {
  const { id, audience, season, fresh } = useLocalSearchParams<Params>();
  return <CampaignForm key={id ?? [fresh, audience, season].join("|")} params={{ id, audience, season }} />;
}

/** Write a message, see who it reaches and what they read, then send or plan it. */
function CampaignForm({ params }: { params: Params }) {
  const router = useRouter();
  const [options, setOptions] = useState<CampaignOptions | null>(null);
  const [saved, setSaved] = useState<Campaign | null>(null);
  const [draft, setDraft] = useState<CampaignInput>({ ...EMPTY, audience: AUDIENCES.includes(params.audience as CampaignAudience) ? (params.audience as CampaignAudience) : "all_buyers", ...(params.season ? { linkKind: "SEASON" as const, linkId: params.season } : {}) });
  const [preview, setPreview] = useState<CampaignPreview | null>(null);
  const [step, setStep] = useState<"write" | "check" | "done">("write");
  const [allAudiences, setAllAudiences] = useState(false);
  const [planning, setPlanning] = useState(false);
  const [asking, setAsking] = useState<"now" | "later" | "cancel" | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [month, setMonth] = useState("");
  const [time, setTime] = useState("12:00");
  const [failure, setFailure] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const show = useCallback((campaign: Campaign) => {
    setSaved(campaign);
    const { audience, productId, channel, title, message, linkKind, linkId, promoCodeId } = campaign;
    setDraft({ audience, productId, channel, title, message, linkKind, linkId, promoCodeId });
    setStep(campaign.status === "DRAFT" ? "write" : "done");
  }, []);
  const load = useCallback(() => {
    setFailure(null);
    Promise.all([campaignService.options(), params.id ? campaignService.get(params.id) : null])
      .then(([choices, campaign]) => { setOptions(choices); setMonth(choices.today.slice(0, 7)); if (campaign) show(campaign); })
      .catch(setFailure);
  }, [params.id, show]);
  useEffect(load, [load]);

  const set = (change: Partial<CampaignInput>) => { setDraft((now) => ({ ...now, ...change })); setError(""); };
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try { await work(); } catch (problem) { setError(textOf(problem)); } finally { setBusy(false); }
  };
  const check = () => {
    if (draft.audience === "bought_item" && !draft.productId) return setError("Choose what they bought.");
    if (!draft.title.trim()) return setError("Add a title.");
    if (!draft.message.trim()) return setError("Write your message.");
    if (draft.linkKind !== "STORE" && !draft.linkId) return setError(draft.linkKind === "ITEM" ? "Choose the meal or product." : draft.linkKind === "SEASON" ? "Choose the seasonal page." : "Choose the cooking day.");
    void run(async () => {
      const campaign = await campaignService.save(saved?.id ?? null, draft);
      setSaved(campaign);
      setPreview(await campaignService.preview(draft));
      setPlanning(false);
      setStep("check");
    });
  };
  const send = (when: { sendOn: string; sendTime: string } | null) => run(async () => {
    if (!saved) return;
    show(await campaignService.schedule(saved.id, when));
    setAsking(null);
  });

  const back = () => (step === "check" ? setStep("write") : goBackOrReplace(router, "/(vendor)/campaigns" as never));
  const title = step === "done" ? "Your message" : step === "check" ? "Check and send" : "Write a message";
  if (failure) return <SetupScreen title={title} onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={load} /></SetupScreen>;
  if (!options) return <SetupScreen title={title} onBack={back}><LoadingState label="Loading…" /></SetupScreen>;

  if (step === "done" && saved) {
    const results = saved.results;
    return (
      <SetupScreen title={title} onBack={back} error={error}>
        <Row icon="megaphone-outline" title={saved.title} pill={STATUS_PILL[saved.status]} lines={[AUDIENCE_LABELS[saved.audience].title, saved.status === "SCHEDULED" ? `Goes out ${saved.sendAtText}` : saved.startedText ? `Sent ${saved.startedText}` : null]} />
        {saved.status === "HELD" ? <Notice tone="bad" title="This didn't go out">{`${saved.heldReason ?? ""} Nobody was messaged. Change it and send again.`}</Notice> : null}
        {saved.status === "SCHEDULED" ? <Hint>We check your stock, your code and each person's choice again just before it goes out. If something has closed, we hold it and tell you.</Hint> : null}
        {results ? (
          <>
            <Heading>See what brought buyers back</Heading>
            <Row icon="paper-plane-outline" title="Sent" right={String(results.sent)} lines={[results.byWhatsApp ? `${results.byWhatsApp} by WhatsApp, ${results.whatsAppDelivered ?? 0} known to have arrived` : `${results.byApp} in the app, ${results.byEmail} by email`, results.byEmail ? `${results.emailsDelivered} of ${results.byEmail} emails confirmed as delivered` : null, results.failed ? `${results.failed} couldn't be sent` : null]} />
            <Row icon="eye-outline" title="Opened your link" right={String(results.opened)} />
            <Row
              icon="bag-check-outline"
              title="Orders after opening"
              right={String(results.orders)}
              lines={results.sales.flatMap((line) => [`${money(line.amount, line.currency)} in sales, after refunds`, line.afterFoodCost === null ? null : `${money(line.afterFoodCost, line.currency)} after food costs`])}
            />
            <Row icon="notifications-off-outline" title="Stopped your messages" right={String(results.optedOut)} />
            <Hint>An order counts when the buyer opened this message's link first. They may have ordered anyway, so read it as a guide.</Hint>
            {leftOutLines(saved.leftOut).length ? <Hint>{`Left out: ${leftOutLines(saved.leftOut).join(", ")}.`}</Hint> : null}
          </>
        ) : null}
        <Heading>Your words</Heading>
        <Hint>{saved.message}</Hint>
        {saved.status === "HELD" || saved.status === "SCHEDULED" ? <KitchenButton title="Change it" line onPress={() => { setStep("write"); setError(""); }} /> : null}
        {saved.status === "SCHEDULED" || saved.status === "SENDING" ? (
          asking === "cancel" ? (
            <AskFirst question={saved.status === "SENDING" ? "Stop sending?" : "Cancel this message?"} body={saved.status === "SENDING" ? "Anyone who already got it keeps it." : "It won't go out."} yes="Yes, stop it" no="Keep it" busy={busy} onYes={() => void run(async () => { show(await campaignService.cancel(saved.id)); setAsking(null); })} onNo={() => setAsking(null)} />
          ) : <KitchenButton title={saved.status === "SENDING" ? "Stop sending" : "Cancel message"} line onPress={() => setAsking("cancel")} />
        ) : null}
      </SetupScreen>
    );
  }

  if (step === "check" && preview) {
    const left = leftOutLines(preview.leftOut, preview.gapDays);
    const stuck = Boolean(preview.problem) || preview.reach === 0;
    return (
      <SetupScreen title={title} onBack={back} error={error}>
        {preview.problem ? <Notice tone="bad" title="Fix this first">{preview.problem}</Notice> : null}
        <Row icon="people-outline" title={`Reaches ${people(preview.reach)}`} right="Free" lines={[preview.whatsApp ? `By WhatsApp, one message each. You have ${preview.whatsApp.left} left of ${preview.whatsApp.limit} in 30 days.` : `${preview.byApp} in the app, ${preview.byEmail} by email. One message each.`, preview.matched > preview.reach ? `Out of ${preview.matched} in this group.` : null, ...left]} />
        {preview.reach === 0 && !preview.problem ? <Notice tone="wait" title="Nobody to reach yet">{preview.matched === 0 ? "This group is empty. Choose another group." : "Nobody in this group can get messages from you right now. Choose another group, or share your store link instead."}</Notice> : null}
        <Heading>What they'll see</Heading>
        <MessageCard {...preview.sample} />
        <LinkButton title="Change the words or group" onPress={() => setStep("write")} />
        {stuck ? null : asking === "now" ? (
          <AskFirst question={`Send to ${people(preview.reach)} now?`} body="You can't take a message back once it's sent." yes="Send now" busy={busy} onYes={() => void send(null)} onNo={() => setAsking(null)} />
        ) : planning ? (
          <>
            <Heading>Send at the right time</Heading>
            <MonthGrid month={month} onMonth={setMonth} selected={day} onSelect={(next) => (next <= options.lastDay ? (setDay(next), setError("")) : setError("Choose a date in the next 60 days."))} today={options.today} />
            <TimeStepper label="Time" value={time} onChange={setTime} />
            <KitchenButton title="Plan message" busy={busy} disabled={!day} onPress={() => void send({ sendOn: day!, sendTime: time })} />
            <KitchenButton title="Not now" line onPress={() => setPlanning(false)} />
          </>
        ) : (
          <>
            <KitchenButton title="Send now" onPress={() => setAsking("now")} />
            <KitchenButton title="Choose a time" line onPress={() => setPlanning(true)} />
          </>
        )}
        <Hint>Saved as a draft. We can't promise sales; you'll see what happened after it goes out.</Hint>
      </SetupScreen>
    );
  }

  const shownAudiences = allAudiences || !FIRST_AUDIENCES.includes(draft.audience) ? AUDIENCES : FIRST_AUDIENCES;
  return (
    <SetupScreen title={title} subtitle="Only people who said yes get it" onBack={back} action="Check who gets it" onAction={check} busy={busy} error={error}>
      {saved?.status === "SCHEDULED" ? <Notice tone="wait">Changing this takes it off the plan. Choose a time again when you're done.</Notice> : null}
      <Heading>Who is it for?</Heading>
      {shownAudiences.map((audience) => <ChoiceCard key={audience} title={AUDIENCE_LABELS[audience].title} body={AUDIENCE_LABELS[audience].body} selected={draft.audience === audience} onPress={() => set({ audience })} />)}
      {shownAudiences.length < AUDIENCES.length ? <LinkButton title="More groups" onPress={() => setAllAudiences(true)} /> : null}
      {draft.audience === "bought_item" ? (
        <>
          <FieldTitle>What did they buy?</FieldTitle>
          {options.items.length ? <Chips label="What did they buy?" options={options.items.map((item) => ({ value: item.id, label: item.title }))} selected={draft.productId ? [draft.productId] : []} onToggle={(productId) => set({ productId })} /> : <Hint>You have nothing on sale yet.</Hint>}
        </>
      ) : null}
      <Heading>Your message</Heading>
      <TextField label="Title" value={draft.title} onChange={(value) => set({ title: value })} placeholder="Sunday jollof is on" maxLength={60} />
      <TextField label="Message" value={draft.message} onChange={(message) => set({ message })} placeholder="Tell them what you're cooking" multiline maxLength={500} hint="Leave out web addresses. Eki adds your link and the order deadline." />
      <FieldTitle>Opens</FieldTitle>
      <Chips label="Opens" options={LINKS} selected={[draft.linkKind]} onToggle={(value) => set({ linkKind: value as CampaignLink, linkId: null })} />
      {draft.linkKind === "COOKING_DAY" ? (options.cookingDays.length
        ? <Chips label="Cooking day" options={options.cookingDays.map((entry) => ({ value: entry.id, label: entry.title }))} selected={draft.linkId ? [draft.linkId] : []} onToggle={(linkId) => set({ linkId })} />
        : <Hint>No cooking day is taking orders from everyone right now.</Hint>) : null}
      {draft.linkKind === "SEASON" ? (options.seasons?.length
        ? <Chips label="Seasonal page" options={options.seasons.map((entry) => ({ value: entry.id, label: entry.title }))} selected={draft.linkId ? [draft.linkId] : []} onToggle={(linkId) => set({ linkId })} />
        : <Hint>No seasonal page is taking orders right now.</Hint>) : null}
      {draft.linkKind === "ITEM" ? (options.items.length
        ? <Chips label="Meal or product" options={options.items.map((item) => ({ value: item.id, label: item.title }))} selected={draft.linkId ? [draft.linkId] : []} onToggle={(linkId) => set({ linkId })} />
        : <Hint>You have nothing on sale yet.</Hint>) : null}
      {options.codes.length ? (
        <>
          <FieldTitle>Discount code, optional</FieldTitle>
          <Chips label="Discount code" options={options.codes.map((entry) => ({ value: entry.id, label: entry.code }))} selected={draft.promoCodeId ? [draft.promoCodeId] : []} onToggle={(value) => set({ promoCodeId: draft.promoCodeId === value ? null : value })} />
        </>
      ) : null}
      <FieldTitle>How it's sent</FieldTitle>
      <Chips label="How it's sent" options={options.whatsApp ? [...CHANNELS, WHATSAPP] : CHANNELS} selected={[draft.channel]} onToggle={(value) => set({ channel: value as CampaignChannel })} />
      {draft.channel === "WHATSAPP" && options.whatsApp ? <Hint>{`Goes only to buyers who ticked WhatsApp for your store. ${options.whatsApp.left} of ${options.whatsApp.limit} messages left in 30 days.`}</Hint> : null}
      {busy ? null : error ? <ErrorText>{error}</ErrorText> : null}
    </SetupScreen>
  );
}
