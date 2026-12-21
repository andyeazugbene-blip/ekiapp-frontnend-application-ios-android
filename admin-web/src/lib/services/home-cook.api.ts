import { apiClient } from "../api";

export type KitchenStatus = "SETTING_UP" | "IN_REVIEW" | "CHANGES_NEEDED" | "APPROVED" | "DECLINED" | "PAUSED";
export type KitchenDecision = "approve" | "request_changes" | "decline" | "pause" | "resume" | "reopen";
export type CheckDecision = "APPROVED" | "CHANGES_NEEDED" | "DECLINED";

export interface KitchenRow {
  vendorId: string;
  storeName: string;
  isTest: boolean;
  status: KitchenStatus;
  submittedAt: string | null;
  city: string | null;
  country: string | null;
  methods: string[];
}

export interface KitchenList {
  status: KitchenStatus;
  counts: Record<KitchenStatus, number>;
  items: KitchenRow[];
  nextCursor: string | null;
  newDocuments: { vendorId: string; storeName: string; key: string; submittedAt: string | null }[];
}

export interface KitchenCheck {
  key: string;
  title: string;
  authority: string;
  evidence: string;
  required: boolean;
  renewal: boolean;
  status: "NOT_STARTED" | "SUBMITTED" | "APPROVED" | "CHANGES_NEEDED" | "DECLINED";
  reference: string | null;
  effectiveOn: string | null;
  expiresOn: string | null;
  sellerNote: string | null;
  submittedAt: string | null;
  documentUrl: string | null;
}

export interface KitchenDetail {
  vendorId: string;
  storeName: string;
  isTest: boolean;
  owner: { name: string; email: string };
  status: KitchenStatus;
  submittedAt: string | null;
  sellerNote: string | null;
  identityStatus: string;
  kitchen: {
    countryName: string;
    regionName: string | null;
    city: string;
    postalCode: string | null;
    premisesType: "HOME" | "PERMITTED_KITCHEN";
    businessForm: string | null;
    cuisines: string[];
    methods: string[];
    buyerFacingAddress: string | null;
    registrationAnswer: string | null;
    kitchenDeclaredAt: string | null;
    allergenDeclaredAt: string | null;
  };
  place: { reviewed: boolean; ordersOpen: boolean; authority: string };
  checks: KitchenCheck[];
}

export type MethodPermission = "ALLOWED" | "NEEDS_PERMIT" | "NOT_ALLOWED";

export interface FoodRules {
  authority: string;
  registrationQuestion: string | null;
  registrationHelp: string | null;
  guidanceUrl: string | null;
  waiting: { kind: "NONE" | "FIXED_DAYS" | "ON_NOTIFICATION" | "ON_APPROVAL" | "NOT_SET"; days: number | null };
  training: { label: string | null; required: boolean };
  chefEvidence: string | null;
  hostEvidence: string | null;
  buyerAddressRequired: boolean;
  allergenList: "UK_EU_14" | "US_9" | "CA_PRIORITY" | "FSANZ";
  units: { volume: "L" | "QT"; weight: "KG" | "LB"; distance: "KM" | "MI" };
  tax: { display: "INCLUDED" | "ADDED_AT_CHECKOUT"; label: string };
  words: { collection: string; takeaway: string; postcode: string };
  dateLocale: string;
  businessTip: string | null;
  fromHome: Record<string, MethodPermission>;
}

export interface FoodRuleVersion {
  id: string;
  regionCode: string;
  placeName: string;
  version: number;
  status: "DRAFT" | "APPROVED";
  current: boolean;
  ordersOpen: boolean;
  rules: FoodRules;
  legalReviewer: string | null;
  legalReviewRef: string | null;
  approvedAt: string | null;
  effectiveFrom: string | null;
}

export interface FoodRuleCountry {
  code: string;
  name: string;
  regionLabel: string | null;
  regions: { code: string; name: string }[];
  reviewedByRegion: boolean;
  hasStartingValues: boolean;
  sellers: number;
  current: { reviewed: boolean; ordersOpen: boolean; rules: FoodRules };
  versions: FoodRuleVersion[];
}

const BASE = "/admin/home-cook";

export const homeCookAPI = {
  kitchens(params: { status: KitchenStatus; q?: string; cursor?: string }) {
    const query = new URLSearchParams({ status: params.status });
    if (params.q) query.set("q", params.q);
    if (params.cursor) query.set("cursor", params.cursor);
    return apiClient.get<KitchenList>(`${BASE}/kitchens?${query}`);
  },
  kitchen: (vendorId: string) => apiClient.get<KitchenDetail>(`${BASE}/kitchens/${encodeURIComponent(vendorId)}`),
  decideCheck: (vendorId: string, check: KitchenCheck, decision: CheckDecision, note: string) =>
    apiClient.post<KitchenDetail>(`${BASE}/kitchens/${encodeURIComponent(vendorId)}/checks/${encodeURIComponent(check.key)}`, { decision, note, submittedAt: check.submittedAt }),
  decide: (vendorId: string, decision: KitchenDecision, note: string) =>
    apiClient.post<KitchenDetail>(`${BASE}/kitchens/${encodeURIComponent(vendorId)}/decision`, { decision, note }),

  async foodRules() {
    return (await apiClient.get<{ countries: FoodRuleCountry[] }>(`${BASE}/food-rules`)).countries;
  },
  createDraft: (countryCode: string, regionCode: string) => apiClient.post<{ rule: FoodRuleVersion }>(`${BASE}/food-rules`, { countryCode, regionCode }),
  saveDraft: (id: string, rules: FoodRules) => apiClient.put<{ rule: FoodRuleVersion }>(`${BASE}/food-rules/${id}`, { rules }),
  discardDraft: (id: string) => apiClient.delete(`${BASE}/food-rules/${id}`),
  approve: (id: string, input: { reason: string; legalReviewer: string; legalReviewRef: string }) => apiClient.post(`${BASE}/food-rules/${id}/approve`, input),
  setOrders: (id: string, open: boolean, reason: string) => apiClient.post(`${BASE}/food-rules/${id}/orders`, { open, reason }),
};

export const METHOD_LABEL: Record<string, string> = {
  COOKING_DAY: "Cooking days",
  MADE_TO_ORDER: "Made to order",
  PARTY_ORDER: "Party orders",
  READY_MADE: "Ready-made meals",
  PRIVATE_CHEF: "Private chef",
  DINING_EXPERIENCE: "Dining experiences",
};
