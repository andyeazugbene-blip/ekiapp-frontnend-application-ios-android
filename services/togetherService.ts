/** Two kitchens cooking on one day, sold from one page. Each is paid for the food it makes. */
import { apiClient } from "./api";

export type TogetherStatus = "INVITED" | "ACCEPTED" | "LIVE" | "DECLINED" | "ENDED";
export interface TogetherSummary { id: string; status: TogetherStatus; hosting: boolean; date: string; over: boolean; with: string }
export interface ShareableDay { id: string; date: string; name: string | null; status: "DRAFT" | "OPEN"; meals: number }
export interface TogetherDay {
  id: string;
  name: string | null;
  date: string;
  status: "DRAFT" | "OPEN" | "CLOSED" | "CANCELLED";
  orderByDate: string;
  orderByTime: string;
  windows: { from: string; to: string }[];
  collection: boolean;
  delivery: boolean;
  points: { name: string; from: string; to: string }[];
  meals: { title: string; fromPriceInCents: number; allergens: string[] }[];
}
export interface Together {
  id: string;
  status: TogetherStatus;
  hosting: boolean;
  /** The day has passed. */
  over: boolean;
  date: string;
  message: string | null;
  other: { storeName: string; storeSlug: string; city: string | null };
  endedByYou: boolean;
  currency: string;
  yours: TogetherDay | null;
  /** Null until they choose a cooking day, and again once it is over. */
  theirs: TogetherDay | null;
  /** This kitchen's own orders. Never the other one's. */
  orders: number;
  portions: number;
  salesInCents: number;
  shareUrl: string;
}

/** What a day looks like from this side of it. */
export function togetherLook(item: Pick<TogetherSummary, "status" | "hosting" | "over">): { text: string; tone: "good" | "wait" | "plain" | "bad" } {
  if (item.status === "DECLINED") return { text: item.hosting ? "They said no" : "You said no", tone: "plain" };
  if (item.status === "ENDED") return { text: "Ended", tone: "plain" };
  if (item.over) return { text: item.status === "LIVE" ? "Finished" : "Out of date", tone: "plain" };
  if (item.status === "LIVE") return { text: "Page open", tone: "good" };
  if (item.status === "ACCEPTED") return item.hosting ? { text: "Open your page", tone: "wait" } : { text: "Waiting for them", tone: "plain" };
  return item.hosting ? { text: "Waiting for an answer", tone: "plain" } : { text: "Answer this invite", tone: "wait" };
}

const BASE = "/api/home-cook/me/together";
const at = (id: string) => encodeURIComponent(id);

export const togetherService = {
  list: () => apiClient.get<{ on: boolean; items: TogetherSummary[]; days: ShareableDay[] }>(BASE),
  get: (id: string) => apiClient.get<Together>(`${BASE}/${at(id)}`),
  invite: (input: { store: string; dayId: string; message: string; agree: boolean }) => apiClient.post<Together>(BASE, input),
  accept: (id: string, dayId: string) => apiClient.post<Together>(`${BASE}/${at(id)}/accept`, { dayId, agree: true }),
  open: (id: string) => apiClient.post<Together>(`${BASE}/${at(id)}/open`, {}),
  end: (id: string) => apiClient.post<Together>(`${BASE}/${at(id)}/end`, {}),
};
