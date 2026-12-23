import React, { useCallback, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";

import { Row } from "../../components/home-cook/KitchenRows";
import { Hint, Notice, SetupScreen } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { AUDIENCE_LABELS, STATUS_PILL, campaignService, money, type Campaign, type CampaignList } from "../../services/sellerCampaignService";
import { classifyFailure } from "../../utils/disputeHelpers";
import { goBackOrReplace } from "../../utils/navigation";

const TITLE = "Tell buyers you're cooking";

function summary(campaign: Campaign): (string | null)[] {
  const results = campaign.results;
  return [
    AUDIENCE_LABELS[campaign.audience].title,
    campaign.status === "SCHEDULED" ? `Goes out ${campaign.sendAtText}` : campaign.status === "HELD" ? campaign.heldReason : campaign.startedText ? `Sent ${campaign.startedText}` : null,
    results && results.sent > 0 ? `${results.sent} sent · ${results.opened} opened · ${results.orders} ${results.orders === 1 ? "order" : "orders"}${results.sales.length ? ` · ${results.sales.map((line) => money(line.amount, line.currency)).join(" + ")}` : ""}` : null,
  ];
}

/** Handbook M02, M04 and M12: messages to your own buyers and followers, now or planned. */
export default function CampaignsScreen() {
  const router = useRouter();
  const [data, setData] = useState<CampaignList | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const load = useCallback(() => {
    setFailure(null);
    campaignService.list().then(setData).catch(setFailure);
  }, []);
  useFocusEffect(load);

  const back = () => goBackOrReplace(router, "/(vendor)/grow-sales" as never);
  if (failure) return <SetupScreen title={TITLE} onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={load} /></SetupScreen>;
  if (!data) return <SetupScreen title={TITLE} onBack={back}><LoadingState label="Loading your messages…" /></SetupScreen>;

  return (
    <SetupScreen title={TITLE} subtitle="Only buyers who agreed to hear from you get a message" onBack={back} action="Write a message" onAction={() => router.push(`/(vendor)/campaign?fresh=${Date.now()}` as never)} actionDisabled={!data.platformOn}>
      {!data.platformOn ? <Notice tone="wait" title="Not switched on yet">Eki hasn't switched on messages to groups of buyers yet.</Notice> : null}
      <Hint>{`Free to send. ${data.quota.used} of ${data.quota.limit} used in the last 30 days. Only people who said yes to messages get them, between ${String(data.hours.from).padStart(2, "0")}:00 and ${data.hours.until}:00.`}</Hint>
      {data.items.length === 0 ? (
        <Notice tone="info" title="No messages yet">Write to people who bought before, your followers, or buyers who have gone quiet. You see who it reaches before anything goes out.</Notice>
      ) : data.items.map((campaign) => (
        <Row key={campaign.id} icon="megaphone-outline" title={campaign.title} pill={STATUS_PILL[campaign.status]} lines={summary(campaign)} onPress={() => router.push(`/(vendor)/campaign?id=${encodeURIComponent(campaign.id)}` as never)} />
      ))}
    </SetupScreen>
  );
}
