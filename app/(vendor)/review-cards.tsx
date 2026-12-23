import React, { useCallback, useState } from "react";
import { useFocusEffect, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";

import { Row } from "../../components/home-cook/KitchenRows";
import { Hint, Notice, SetupScreen } from "../../components/home-cook/SetupUI";
import { FailureState, LoadingState } from "../../components/shared/ScreenStates";
import { reviewCardService, type ReviewCardList } from "../../services/sellerGrowthService";
import { classifyFailure } from "../../utils/disputeHelpers";
import { goBackOrReplace } from "../../utils/navigation";
import { PUBLIC_DOMAIN } from "../../utils/shareLinks";

const TITLE = "Share a review";

/** Handbook M07: real reviews, only with the buyer's yes, as a picture to post. */
export default function ReviewCardsScreen() {
  const router = useRouter();
  const [data, setData] = useState<ReviewCardList | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const load = useCallback(() => {
    setFailure(null);
    reviewCardService.list().then(setData).catch(setFailure);
  }, []);
  useFocusEffect(load);

  const back = () => goBackOrReplace(router, "/(vendor)/grow-sales" as never);
  if (failure) return <SetupScreen title={TITLE} onBack={back}><FailureState failure={classifyFailure(failure)} onRetry={load} /></SetupScreen>;
  if (!data) return <SetupScreen title={TITLE} onBack={back}><LoadingState label="Loading your reviews…" /></SetupScreen>;

  return (
    <SetupScreen title={TITLE} subtitle="Turn a review into a picture to post" onBack={back}>
      {!data.platformOn ? <Notice tone="wait" title="Not switched on yet">Eki hasn't switched on review cards yet.</Notice> : null}
      {data.items.length ? <Hint>Only reviews buyers agreed to share appear here. Tap one to make a picture for your Status or feed. Cards show the buyer's first name only.</Hint> : (
        <Notice tone="info" title="No reviews to share yet">When a buyer reviews a finished order, they choose if you may share it. Those reviews show up here.</Notice>
      )}
      {data.platformOn ? data.items.map((item) => (
        <Row
          key={item.id}
          icon="chatbubble-ellipses-outline"
          title={`${"★".repeat(item.rating)}${"☆".repeat(5 - item.rating)}  ${item.name}`}
          lines={[`“${item.quote}”`]}
          onPress={() => void WebBrowser.openBrowserAsync(`${PUBLIC_DOMAIN}${item.path}`)}
        />
      )) : null}
      {data.notShared > 0 ? <Hint>{data.notShared === 1 ? "1 other review can't be shared, because the buyer didn't say yes." : `${data.notShared} other reviews can't be shared, because the buyers didn't say yes.`}</Hint> : null}
    </SetupScreen>
  );
}
