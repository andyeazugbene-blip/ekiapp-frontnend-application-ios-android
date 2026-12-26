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
  stuckRefunds: { orderId: string; orderNumber: string; storeName: string; problem: string | null }[];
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
  meals: { id: string; title: string; status: "DRAFT" | "LIVE" | "PAUSED"; fromPriceInCents: number; currency: string; soldBy: string[]; allergens: string[]; mayContain: string[] }[];
}

export type FoodReportStatus = "OPEN" | "CONTACTED" | "RESOLVED";
export interface FoodReportRow {
  id: string;
  kind: string;
  status: FoodReportStatus;
  reportedBy: "COOK" | "BUYER";
  storeName: string;
  vendorId: string;
  meal: string | null;
  date: string | null;
  createdAt: string;
  assignedTo: string | null;
}
export interface FoodReportDetail extends Omit<FoodReportRow, "meal" | "assignedTo"> {
  assignedToId: string | null;
  team: { id: string; name: string }[];
  description: string;
  buyersToldAt: string | null;
  adminNote: string | null;
  meal: { title: string; status: string; allergens: string[] } | null;
  batch: { code: string; madeOn: string; useBy: string | null } | null;
  orders: { id: string; orderNumber: string; status: string; buyer: string; email: string; phone: string | null }[];
  outsideBuyers: { reference: string; buyer: string; contact: string | null }[];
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
  serviceInsurance: boolean;
  buyerAddressRequired: boolean;
  allergenList: "UK_EU_14" | "US_9" | "CA_PRIORITY" | "FSANZ";
  units: { volume: "L" | "QT"; weight: "KG" | "LB"; distance: "KM" | "MI" };
  tax: { display: "INCLUDED" | "ADDED_AT_CHECKOUT"; label: string };
  words: { collection: string; takeaway: string; postcode: string };
  dateLocale: string;
  businessTip: string | null;
  mealCourier: boolean;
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

export type BookingStatus = "REQUESTED" | "QUOTED" | "BOOKED" | "COMPLETED" | "DECLINED" | "EXPIRED" | "CANCELLED" | "CLOSED";
export interface AdminBookingRow {
  id: string;
  reference: string;
  kind: "PARTY_ORDER" | "PRIVATE_CHEF";
  status: BookingStatus;
  storeName: string;
  vendorId: string;
  occasion: string;
  date: string;
  guests: number;
  totalInCents: number | null;
  paidInCents: number;
  currency: string;
  createdAt: string;
}
export interface AdminBooking {
  id: string;
  reference: string;
  kind: "PARTY_ORDER" | "PRIVATE_CHEF";
  status: BookingStatus;
  vendorId: string;
  storeName: string;
  occasion: string;
  date: string;
  dateWords: string;
  fromTime: string;
  guests: number;
  area: string;
  dietary: string | null;
  details: string | null;
  currency: string;
  totalInCents: number;
  paidInCents: number;
  balanceInCents: number;
  balanceLate: boolean;
  cancelReason: string | null;
  refundPercent: number | null;
  buyer: { name: string; email: string; phone: string | null; address: string | null };
  quote: { lines: { name: string; amountInCents: number }[]; totalInCents: number; depositInCents: number; termsInWords: string; dateWords: string; fromTime: string; toTime: string } | null;
  payments: { orderId: string; orderNumber: string; part: string; amountInCents: number; status: string }[];
  messages: { id: string; from: "BUYER" | "SELLER" | "EKI"; body: string; at: string }[];
}
export interface AdminVenue {
  id: string;
  name: string;
  kind: string;
  area: string;
  address: string;
  capacity: number;
  accessNotes: string | null;
  status: "NOT_STARTED" | "SUBMITTED" | "APPROVED" | "CHANGES_NEEDED" | "DECLINED";
  sellerNote: string | null;
  submittedAt: string | null;
  storeName: string;
  vendorId: string;
  documentUrl: string | null;
}
export interface AdminEventDate {
  id: string;
  title: string;
  storeName: string;
  vendorId: string;
  venueName: string;
  date: string;
  fromTime: string;
  toTime: string;
  capacity: number;
  minGuests: number;
  seatsPaid: number;
  priceInCents: number;
  currency: string;
  status: "DRAFT" | "OPEN" | "CANCELLED";
  goAhead: boolean;
  cancelReason: string | null;
}

const BASE = "/admin/home-cook";

/** Sellers and buyers who use foodstuffs and cooked food together. */
export interface BothSidesTotals { days: number; approvedCooks: number; sellersOfBoth: number; ordersWithBoth: number; kitsOnSale: number; kitOrders: number; dishOrders: number }

export interface KitchenActivation {
  days: number; total: number; country: string | null; countries: { code: string; name: string }[]; day60: { of: number; selling: number }; day90: { of: number; paying: number };
  steps: { key: string; label: string; means: string; reached: number; ofAll: number; nudge: string | null; waitingCount: number; waiting: { vendorId: string; storeName: string; startedAt: string; days: number; remindedAt: string | null }[] }[];
}
type Money = { currency: string; amountMinor: number }[];
type Demand = { joined: number; told: number; bought: number };
type Used = { used: number; of: number; percent: number };
export interface KitchenSales {
  days: number;
  types: { key: string; label: string; orders: number; sales: Money; fees: Money; refunds: Money }[];
  places: { portions: Used; seats: Used };
  buyers: { total: number; repeat: number; percent: number };
  web: { started: number; paid: number; percent: number };
  shares: { place: string; visits: number }[];
  follows: { source: string; count: number }[];
  permissions: { given: { source: string; count: number }[]; stopped: number };
  demand: { waitlists: Demand; polls: Demand };
  plans: { active: number; paused: number };
  campaigns: { app: number; email: number; opened: number };
}
export interface Membership {
  vendorId: string; storeName: string; state: "ACTIVE" | "PAST_DUE" | "TRIAL" | "CANCELLED" | "ENDED" | "FREE"; plan: string; until: string | null;
  liveListings: number; campaigns: number; promoMonths: number; overFairUse: boolean; offer?: { text: string; waiting: boolean; unsure: boolean; until: string | null } | null;
}
export interface MembershipList { tiles: Record<string, number>; show: string; page: number; total: number; pageSize: number; campaignLimit: number; rows: Membership[] }

export const homeCookAPI = {
  activation: (days: number, country: string) => apiClient.get<KitchenActivation>(`${BASE}/activation?days=${days}${country ? `&country=${country}` : ""}`),
  remindKitchen: (vendorId: string, message: string) => apiClient.post<{ sent: boolean }>(`${BASE}/activation/${encodeURIComponent(vendorId)}/remind`, { message }),
  sales: (days: number) => apiClient.get<KitchenSales>(`${BASE}/sales?days=${days}`),
  memberships: (params: { show: string; q: string; page: number }) => apiClient.get<MembershipList>(`${BASE}/memberships?${new URLSearchParams({ show: params.show, page: String(params.page), ...(params.q ? { q: params.q } : {}) })}`),
  assignFoodReport: (id: string, assignedToId: string | null) => apiClient.post<FoodReportDetail>(`${BASE}/food-reports/${encodeURIComponent(id)}/actions`, { action: "ASSIGN", assignedToId }),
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

  async foodReports(status: FoodReportStatus) {
    return (await apiClient.get<{ items: FoodReportRow[] }>(`${BASE}/food-reports?status=${status}`)).items;
  },
  foodReport: (id: string) => apiClient.get<FoodReportDetail>(`${BASE}/food-reports/${encodeURIComponent(id)}`),
  actOnFoodReport: (id: string, action: "TELL_BUYERS" | "RESOLVE" | "NOTE", text: string) =>
    apiClient.post<FoodReportDetail>(`${BASE}/food-reports/${encodeURIComponent(id)}/actions`, { action, ...(action === "TELL_BUYERS" ? { message: text } : { note: text }) }),

  async foodRules() {
    return (await apiClient.get<{ countries: FoodRuleCountry[] }>(`${BASE}/food-rules`)).countries;
  },
  createDraft: (countryCode: string, regionCode: string) => apiClient.post<{ rule: FoodRuleVersion }>(`${BASE}/food-rules`, { countryCode, regionCode }),
  saveDraft: (id: string, rules: FoodRules) => apiClient.put<{ rule: FoodRuleVersion }>(`${BASE}/food-rules/${id}`, { rules }),
  discardDraft: (id: string) => apiClient.delete(`${BASE}/food-rules/${id}`),
  approve: (id: string, input: { reason: string; legalReviewer: string; legalReviewRef: string }) => apiClient.post(`${BASE}/food-rules/${id}/approve`, input),

  bookings(status: BookingStatus | "", q: string) {
    const query = new URLSearchParams();
    if (status) query.set("status", status);
    if (q.trim()) query.set("q", q.trim());
    return apiClient.get<{ items: AdminBookingRow[]; refundsToFinish: { id: string; reference: string }[] }>(`${BASE}/bookings?${query}`);
  },
  bothSides: (days: number) => apiClient.get<BothSidesTotals>(`${BASE}/both-sides?days=${days}`),
  booking: (id: string) => apiClient.get<AdminBooking>(`${BASE}/bookings/${encodeURIComponent(id)}`),
  actOnBooking: (id: string, action: "CANCEL" | "RETRY_REFUNDS" | "MESSAGE", reason: string) =>
    apiClient.post<AdminBooking>(`${BASE}/bookings/${encodeURIComponent(id)}/actions`, { action, reason, percent: 100 }),
  async venues(status: AdminVenue["status"]) {
    return (await apiClient.get<{ items: AdminVenue[] }>(`${BASE}/venues?status=${status}`)).items;
  },
  reviewVenue: (id: string, decision: "APPROVED" | "CHANGES_NEEDED" | "DECLINED", note: string) =>
    apiClient.post<{ items: AdminVenue[] }>(`${BASE}/venues/${encodeURIComponent(id)}/review`, { decision, note }),
  async eventDates() {
    return (await apiClient.get<{ items: AdminEventDate[] }>(`${BASE}/sessions`)).items;
  },
  cancelEventDate: (id: string, reason: string) => apiClient.post<{ items: AdminEventDate[] }>(`${BASE}/sessions/${encodeURIComponent(id)}/cancel`, { reason }),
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
