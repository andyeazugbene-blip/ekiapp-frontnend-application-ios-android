import React, { useState } from "react";
import { Linking, Share, StyleSheet, Text, View } from "react-native";

import type { OrderGift } from "../../types/order";
import { Card } from "./KitchenInputs";
import { KitchenButton } from "./KitchenRows";
import { Heading, LinkButton, Notice } from "./SetupUI";

/** For the person who paid. Eki never messages the person getting the food, so the payer sends them the page. */
export function PayerGiftCard({ gift }: { gift: OrderGift }) {
  const [said, setSaid] = useState<string | null>(null);
  const { url } = gift;
  if (!url) return null;
  const share = async () => {
    setSaid(null);
    try {
      await Share.share({ message: `${gift.fromName} sent you food. See what it is and when you get it: ${url}` });
    } catch {
      setSaid(`Couldn't open sharing. Copy this link: ${url}`);
    }
  };
  return (
    <Card>
      <Heading>{`Send ${gift.recipientName} their gift page`}</Heading>
      <Text style={styles.text}>It shows the food, allergens, time and code. It has no prices. We don't contact them, so please send it yourself.</Text>
      {said ? <Notice tone="bad">{said}</Notice> : null}
      <KitchenButton title="Send gift page" onPress={() => void share()} />
      <LinkButton title="See what they see" onPress={() => void Linking.openURL(url).catch(() => setSaid(`Couldn't open the page. The link is ${url}`))} />
    </Card>
  );
}

/** For the seller, above the buyer's details. */
export function SellerGiftNote({ gift }: { gift: OrderGift }) {
  return (
    <View style={styles.box} accessible>
      <Text style={styles.title}>{`Gift for ${gift.recipientName}, from ${gift.fromName}`}</Text>
      <Text style={styles.text}>Don't put a price or receipt in the bag.</Text>
      {gift.recipientPhone ? <Text style={styles.text}>{`Call on the day only if you can't find them: ${gift.recipientPhone}`}</Text> : null}
      {gift.note ? <Text style={styles.text}>{`Message for them: “${gift.note}”`}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { padding: 16, borderRadius: 16, backgroundColor: "#FFF6E0", marginBottom: 14 },
  title: { color: "#1F2A26", fontFamily: "Manrope-Bold", fontSize: 15, lineHeight: 22 },
  text: { color: "#5F6B66", fontFamily: "Outfit-Regular", fontSize: 14, lineHeight: 21, marginTop: 4 },
});
