import { Redirect, type Href } from "expo-router";

/** Checkout shows its own confirmation. Old links to this screen open My orders, with the real amounts and currency. */
export default function OrderConfirmationScreen() {
  return <Redirect href={"/(buyer)/orders" as Href} />;
}
