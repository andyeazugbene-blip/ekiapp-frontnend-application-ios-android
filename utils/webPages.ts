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

/** Opens a pasted Eki link: a store in the app, anything else on its web page. */
export async function openEkiLink(path: string, openStore: (slug: string) => void): Promise<void> {
  const store = /^\/store\/([^/?#]+)\/?(?:[?#].*)?$/.exec(path);
  if (store) openStore(store[1]);
  else await openEkiPage(path);
}

/** The path inside a pasted Eki link, or null if it isn't one of ours. */
export function ekiPath(text: string): string | null {
  const match = /^(?:https?:\/\/)?([a-z0-9.-]+(?::\d+)?)(\/[^\s]*)$/i.exec(text.trim());
  if (!match) return null;
  const host = match[1].toLowerCase().replace(/^www\./, "");
  const ours = PUBLIC_DOMAIN.replace(/^https?:\/\//, "").replace(/^www\./, "").toLowerCase();
  return host === ours || host === "culinarytales.app" ? match[2] : null;
}
