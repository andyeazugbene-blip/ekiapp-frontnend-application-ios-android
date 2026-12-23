import * as WebBrowser from "expo-web-browser";

import { webOrderService } from "../services/webOrderService";
import { useAuthStore } from "../stores/authStore";
import { PUBLIC_DOMAIN } from "./shareLinks";

/**
 * Opens a page of the Eki website. A signed-in buyer carries a short pass, so
 * an order made there belongs to their account and counts as made in the app.
 * The pass rides in the fragment, which browsers never send.
 */
export async function openEkiPage(path: string): Promise<void> {
  const pass = useAuthStore.getState().isAuthenticated ? await webOrderService.handoff().then((answer) => answer.token).catch(() => "") : "";
  await WebBrowser.openBrowserAsync(`${PUBLIC_DOMAIN}${path}${pass ? `${path.includes("#") ? "&" : "#"}app=${encodeURIComponent(pass)}` : ""}`);
}

/** The path inside a pasted Eki link, or null if it isn't one of ours. */
export function ekiPath(text: string): string | null {
  const match = /^(?:https?:\/\/)?([a-z0-9.-]+(?::\d+)?)(\/[^\s]*)$/i.exec(text.trim());
  if (!match) return null;
  const host = match[1].toLowerCase().replace(/^www\./, "");
  const ours = PUBLIC_DOMAIN.replace(/^https?:\/\//, "").replace(/^www\./, "").toLowerCase();
  return host === ours || host === "culinarytales.app" ? match[2] : null;
}
