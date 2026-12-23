import { apiClient } from "./api/client";

/** Seller campaigns: one message to a group of your own buyers or followers. Counts only, never contacts. */
export type CampaignAudience =
  | "all_buyers" | "recent_buyers" | "repeat_buyers" | "first_time_buyers"
  | "lapsed_30" | "lapsed_60" | "lapsed_90" | "bought_item" | "followers" | "waiting" | "event_guests";
export type CampaignChannel = "BEST" | "APP" | "EMAIL" | "WHATSAPP";
export type CampaignLink = "STORE" | "ITEM" | "COOKING_DAY" | "SEASON";
export type CampaignStatus = "DRAFT" | "SCHEDULED" | "SENDING" | "SENT" | "HELD" | "CANCELLED";

export interface CampaignInput {
  audience: CampaignAudience;
  productId: string | null;
  channel: CampaignChannel;
  title: string;
  message: string;
  linkKind: CampaignLink;
  linkId: string | null;
  promoCodeId: string | null;
}
export interface CampaignResults {
  sent: number;
  failed: number;
  byApp: number;
  byEmail: number;
  emailsDelivered: number;
  byWhatsApp?: number;
  whatsAppDelivered?: number;
  opened: number;
  orders: number;
  sales: { currency: string; amount: number; afterFoodCost: number | null }[];
  optedOut: number;
}
export interface Campaign extends CampaignInput {
  id: string;
  status: CampaignStatus;
  sendAtText: string | null;
  startedText: string | null;
  heldReason: string | null;
  matched: number | null;
  leftOut: Record<string, number>;
  results: CampaignResults | null;
}
export interface CampaignList {
  platformOn: boolean;
  hours: { from: number; until: number };
  quota: { used: number; limit: number };
  windowDays: number;
  items: Campaign[];
}
export interface WhatsAppAllowance { limit: number; left: number }
export interface CampaignOptions {
  /** Missing or null: WhatsApp isn't open for this store. */
  whatsApp?: WhatsAppAllowance | null;
  today: string;
  lastDay: string;
  items: { id: string; title: string; meal: boolean }[];
  cookingDays: { id: string; title: string }[];
  codes: { id: string; code: string }[];
  seasons?: { id: string; title: string }[];
}
export interface CampaignPreview {
  matched: number;
  reach: number;
  byApp: number;
  byEmail: number;
  byWhatsApp?: number;
  whatsApp?: WhatsAppAllowance | null;
  leftOut: Record<string, number>;
  gapDays: number;
  quota: { used: number; limit: number };
  costMinor: number;
  problem: string | null;
  sample: { from: string; title: string; message: string; fact: string | null; codeLine: string | null; button: string };
}
export interface StoreMessage {
  storeName: string;
  storeSlug: string;
  title: string;
  message: string;
  fact: string | null;
  codeLine: string | null;
  button: string;
  code: string | null;
  gone: string | null;
  itemId: string | null;
  stopped: boolean;
}

const BASE = "/api/growth/campaigns";
const at = (id: string) => encodeURIComponent(id);

export const campaignService = {
  list: () => apiClient.get<CampaignList>(BASE),
  options: () => apiClient.get<CampaignOptions>(`${BASE}/options`),
  get: (id: string) => apiClient.get<Campaign>(`${BASE}/${at(id)}`),
  save: (id: string | null, input: CampaignInput) => (id ? apiClient.put<Campaign>(`${BASE}/${at(id)}`, input) : apiClient.post<Campaign>(BASE, input)),
  preview: (input: CampaignInput) => apiClient.post<CampaignPreview>(`${BASE}/preview`, input),
  /** No time sends it now. The time is in the store's own time zone. */
  schedule: (id: string, when: { sendOn: string; sendTime: string } | null) => apiClient.post<Campaign>(`${BASE}/${at(id)}/schedule`, when ?? {}),
  cancel: (id: string) => apiClient.post<Campaign>(`${BASE}/${at(id)}/cancel`, {}),
  openMessage: (token: string) => apiClient.post<StoreMessage>("/api/store-messages/open", { token }),
  stopMessages: (token: string) => apiClient.post<{ stopped: true }>("/api/store-messages/stop", { token }),
};

export const AUDIENCE_LABELS: Record<CampaignAudience, { title: string; body: string }> = {
  all_buyers: { title: "Everyone who has bought", body: "All your past buyers" },
  followers: { title: "Followers", body: "People who follow your store" },
  recent_buyers: { title: "Recent buyers", body: "Ordered in the last 30 days" },
  repeat_buyers: { title: "Regulars", body: "Ordered two times or more" },
  first_time_buyers: { title: "Ordered once", body: "Invite them back for a second order" },
  lapsed_30: { title: "Quiet for 30 days", body: "No order in the last 30 days" },
  lapsed_60: { title: "Quiet for 60 days", body: "No order in the last 60 days" },
  lapsed_90: { title: "Quiet for 90 days", body: "No order in the last 90 days" },
  bought_item: { title: "Bought one item", body: "People who ordered a meal or product you choose" },
  waiting: { title: "On a waitlist", body: "Waiting for one of your meals" },
  event_guests: { title: "Event guests", body: "Came to one of your events or classes" },
};

export function leftOutLines(leftOut: Record<string, number>, gapDays?: number): string[] {
  const gap = gapDays ? `in the last ${gapDays} ${gapDays === 1 ? "day" : "days"}` : "recently";
  const words: Record<string, [one: string, many: string]> = {
    no_marketing_consent: ["hasn't said yes to messages", "haven't said yes to messages"],
    recently_messaged: [`already had a message from you ${gap}`, `already had a message from you ${gap}`],
    not_on_this_channel: ["can't be reached this way", "can't be reached this way"],
    account_closed: ["closed their account", "closed their accounts"],
    test_account_boundary: ["is a test account", "are test accounts"],
  };
  return Object.entries(leftOut).filter(([, count]) => count > 0).map(([reason, count]) => `${count} ${words[reason]?.[count === 1 ? 0 : 1] ?? "can't get messages right now"}`);
}

export const STATUS_PILL: Record<CampaignStatus, { text: string; tone: "good" | "wait" | "plain" | "bad" }> = {
  DRAFT: { text: "Draft", tone: "plain" },
  SCHEDULED: { text: "Planned", tone: "wait" },
  SENDING: { text: "Sending", tone: "wait" },
  SENT: { text: "Sent", tone: "good" },
  HELD: { text: "Not sent", tone: "bad" },
  CANCELLED: { text: "Cancelled", tone: "plain" },
};
export const money = (minor: number, currency: string): string => {
  try { return new Intl.NumberFormat("en-GB", { style: "currency", currency }).format(minor / 100); }
  catch { return `${currency} ${(minor / 100).toFixed(2)}`; }
};
