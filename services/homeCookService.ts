/**
 * A seller's Home Cook kitchen: where they cook, how they sell and which
 * checks they need. The server decides what applies to each place; the app
 * shows it and never works out food rules on its own.
 */
import { apiClient } from "./api";
import { setKitchenLocale } from "./kitchenService";

export type HomeCookMethod = "COOKING_DAY" | "MADE_TO_ORDER" | "PARTY_ORDER" | "READY_MADE" | "PRIVATE_CHEF" | "DINING_EXPERIENCE";
export type KitchenStatus = "SETTING_UP" | "IN_REVIEW" | "CHANGES_NEEDED" | "APPROVED" | "DECLINED" | "PAUSED";
export type CheckStatus = "NOT_STARTED" | "SUBMITTED" | "APPROVED" | "CHANGES_NEEDED" | "DECLINED";
export type RegistrationAnswer = "YES" | "WAITING" | "NOT_YET" | "NOT_SURE";
export type MethodPermission = "ALLOWED" | "NEEDS_PERMIT" | "NOT_ALLOWED";

export interface HomeCookCountry {
  code: string;
  name: string;
  regionLabel: string | null;
  regions: { code: string; name: string }[];
}

export interface HomeCookOptions {
  countries: HomeCookCountry[];
  cuisines: string[];
  methods: HomeCookMethod[];
  buyerChannels: string[];
}

export interface PlaceRules {
  countryCode: string;
  regionCode: string;
  reviewed: boolean;
  ordersOpen: boolean;
  authority: string;
  registrationQuestion: string | null;
  registrationHelp: string | null;
  guidanceUrl: string | null;
  waiting: { kind: string; days: number | null };
  training: { label: string | null; required: boolean };
  buyerAddressRequired: boolean;
  allergens: { label: string; items: string[] };
  units: { volume: "L" | "QT"; weight: "KG" | "LB"; distance: "KM" | "MI" };
  words: { collection: string; takeaway: string; postcode: string };
  dateLocale: string;
  businessTip: string | null;
  /** May chilled and frozen meals go by courier here? Missing on older servers. */
  mealCourier?: boolean;
  fromHome: Record<HomeCookMethod, MethodPermission>;
  currency?: string;
}

export interface CheckState {
  status: CheckStatus;
  reference: string | null;
  effectiveOn: string | null;
  expiresOn: string | null;
  hasDocument: boolean;
  sellerNote: string | null;
}

export interface KitchenCheck extends CheckState {
  key: string;
  title: string;
  why: string;
  authority: string;
  evidence: string;
  required: boolean;
  needsDate: boolean;
  needsDocument: boolean;
  needsExpiry: boolean;
  /** Empty means it covers every way of selling. */
  methods: string[];
  /** Set once an approved document is within 30 days of its end date, or past it. */
  expiry: "SOON" | "EXPIRED" | null;
  renewal: CheckState | null;
}

export interface Kitchen {
  countryCode: string;
  countryName: string;
  regionCode: string;
  regionName: string | null;
  city: string;
  postalCode: string | null;
  premisesType: "HOME" | "PERMITTED_KITCHEN";
  businessForm: string | null;
  cuisines: string[];
  cookingStyle: string | null;
  serviceArea: string | null;
  buyerFacingAddress: string | null;
  /** Absent on older servers. */
  hygieneRatingUrl?: string | null;
  registrationAnswer: RegistrationAnswer | null;
  methods: HomeCookMethod[];
  buyerChannels: string[];
  kitchenDeclaredAt: string | null;
  allergenDeclaredAt: string | null;
}

export interface HomeCookState {
  enabled: boolean;
  store: { id: string; name: string; slug: string; currency: string; countryCode: string | null; description: string | null; avatar: string | null } | null;
  categories: { foodstuffs: boolean; homeCook: { status: KitchenStatus; sellerNote: string | null; submittedAt: string | null } | null } | null;
  kitchen: Kitchen | null;
  place?: PlaceRules;
  methods?: { method: HomeCookMethod; fromHome: MethodPermission; canTakeOrders: boolean; blockers: { code: string; message: string; availableFrom?: string }[] }[];
  checks?: KitchenCheck[];
  firstTradingDay?: string | null;
  identity?: { verified: boolean; neededBeforeOrders: boolean };
  payoutReady?: boolean;
  checklist?: { key: string; title: string; minutes: number; done: boolean }[];
  missingForReview?: string[];
}

export interface KitchenInput {
  storeName?: string;
  countryCode: string;
  regionCode?: string;
  city: string;
  postalCode?: string;
  premisesType: "HOME" | "PERMITTED_KITCHEN";
  businessForm?: string;
  cuisines: string[];
  cookingStyle?: string;
  serviceArea?: string;
  description?: string;
  registrationAnswer?: RegistrationAnswer | null;
  confirmNewReview?: boolean;
}

const BASE = "/api/home-cook";

export const homeCookService = {
  options: () => apiClient.get<HomeCookOptions>(`${BASE}/options`),
  place: (country: string, region = "") =>
    apiClient.get<PlaceRules>(`${BASE}/places?country=${encodeURIComponent(country)}&region=${encodeURIComponent(region)}`),
  state: async () => {
    const state = await apiClient.get<HomeCookState>(`${BASE}/me`);
    setKitchenLocale(state.place?.dateLocale);
    return state;
  },
  saveKitchen: (input: KitchenInput) => apiClient.put<HomeCookState>(`${BASE}/me/kitchen`, input),
  saveMethods: (methods: HomeCookMethod[], buyerChannels?: string[]) =>
    apiClient.put<HomeCookState>(`${BASE}/me/methods`, { methods, ...(buyerChannels?.length ? { buyerChannels } : {}) }),
  sendCheck: (key: string, input: { reference?: string; effectiveOn?: string | null; expiresOn?: string | null; documentId?: string | null }) =>
    apiClient.put<HomeCookState>(`${BASE}/me/checks/${encodeURIComponent(key)}`, input),
  saveStatements: (input: { kitchen: boolean; allergens: boolean; buyerFacingAddress?: string; hygieneRatingUrl?: string | null }) =>
    apiClient.put<HomeCookState>(`${BASE}/me/declarations`, input),
  submit: () => apiClient.post<HomeCookState>(`${BASE}/me/submit`, {}),
  joinWaitlist: () => apiClient.post<{ waiting: boolean }>(`${BASE}/me/waitlist`, {}),
};

export const METHOD_COPY: Record<HomeCookMethod, { title: string; body: string; icon: string }> = {
  COOKING_DAY: { title: "Cooking days", body: "Pick a day, take orders, cook once for everyone.", icon: "calendar-outline" },
  MADE_TO_ORDER: { title: "Made to order", body: "Cook each order when it comes in.", icon: "flame-outline" },
  PARTY_ORDER: { title: "Party orders", body: "Trays and bulk food, with a deposit first.", icon: "people-outline" },
  READY_MADE: { title: "Ready-made meals", body: "Chilled or frozen meals, ready to go.", icon: "snow-outline" },
  PRIVATE_CHEF: { title: "Private chef", body: "Cook at a buyer's home or event.", icon: "restaurant-outline" },
  DINING_EXPERIENCE: { title: "Dining experiences", body: "Sell seats at your table or a venue.", icon: "wine-outline" },
};

export const CHANNEL_COPY: Record<string, string> = {
  WHATSAPP: "WhatsApp",
  INSTAGRAM: "Instagram",
  TIKTOK: "TikTok",
  MARKETS: "Markets",
  NOT_SELLING_YET: "Not selling yet",
};

/** Shows a calendar day ("2026-12-29") the way people write dates where the seller is. */
export function dayText(day: string, locale: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  const options: Intl.DateTimeFormatOptions = { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" };
  try {
    return date.toLocaleDateString(locale, options);
  } catch {
    return date.toLocaleDateString(undefined, options);
  }
}
