/** Home Cook stages 5 and 6: party orders, private chef and dining events, seller side. */
import { apiClient } from "./api";

const BASE = "/api/home-cook";
const at = encodeURIComponent;

export type BookingKind = "PARTY_ORDER" | "PRIVATE_CHEF";
export type BookingStatus = "REQUESTED" | "QUOTED" | "BOOKED" | "COMPLETED" | "DECLINED" | "EXPIRED" | "CANCELLED" | "CLOSED";
export type BookingTab = "NEW" | "QUOTED" | "CONFIRMED" | "BALANCE_DUE" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
export type Terms = "FLEXIBLE" | "STANDARD" | "STRICT";

export const TAB_NAMES: Record<BookingTab, string> = {
  NEW: "New", QUOTED: "Quoted", CONFIRMED: "Confirmed", BALANCE_DUE: "Balance due", IN_PROGRESS: "Today", COMPLETED: "Done", CANCELLED: "Closed",
};
export const KIND_NAMES: Record<BookingKind, string> = { PARTY_ORDER: "Party food", PRIVATE_CHEF: "Private chef" };

export interface BookingRow {
  id: string;
  reference: string;
  kind: BookingKind;
  status: BookingStatus;
  group: BookingTab;
  occasion: string;
  date: string;
  fromTime: string;
  guests: number;
  area: string;
  budgetInCents: number | null;
  buyer: string;
  totalInCents: number | null;
  balanceInCents: number;
  replyBy: string | null;
  currency: string;
}
export interface QuoteLine { name: string; amountInCents: number }
export interface Quote {
  id: string;
  version: number;
  status: "SENT" | "ACCEPTED" | "REPLACED" | "WITHDRAWN";
  lines: QuoteLine[];
  totalInCents: number;
  depositInCents: number;
  balanceInCents: number;
  balanceDueOn: string | null;
  balanceDueWords: string | null;
  currency: string;
  terms: Terms;
  termsInWords: string;
  date: string;
  dateWords: string;
  fromTime: string;
  toTime: string;
  guests: number;
  portions: number;
  note: string | null;
  expiresAt: string;
}
export interface Booking {
  id: string;
  reference: string;
  kind: BookingKind;
  status: BookingStatus;
  occasion: string;
  date: string;
  dateWords: string;
  fromTime: string;
  guests: number;
  area: string;
  handover: "COLLECTION" | "LOCAL_DELIVERY" | "AT_EVENT";
  budgetInCents: number | null;
  dietary: string | null;
  details: string | null;
  replyBy: string | null;
  currency: string;
  quote: Quote | null;
  revision: Quote | null;
  paidInCents: number;
  totalInCents: number;
  balanceInCents: number;
  balanceDueOn: string | null;
  balanceLate: boolean;
  payingNow: boolean;
  payments: { orderId: string; orderNumber: string; part: "DEPOSIT" | "BALANCE" | "FULL"; amountInCents: number; status: string }[];
  started: boolean;
  /** Absent on older servers. */
  isToday?: boolean;
  canArrive?: boolean;
  arrivedAt?: string | null;
  cancelledBy: string | null;
  cancelReason: string | null;
  refundPercent: number | null;
  buyer: { name: string; email: string | null; phone: string | null; address: string | null };
  messages: { id: string; from: "BUYER" | "SELLER" | "EKI"; body: string; at: string }[];
  canQuote: boolean;
  canDecline: boolean;
  canCancel: boolean;
  canComplete: boolean;
  quoteRules: { terms: { key: Terms; name: string; words: string }[]; maxDepositPercent: number };
}
export interface QuoteInput {
  lines: QuoteLine[];
  depositInCents: number;
  terms: Terms;
  date?: string;
  fromTime?: string;
  toTime: string;
  guests?: number;
  handover?: "COLLECTION" | "LOCAL_DELIVERY";
  portions?: number;
  note?: string;
  balanceDueOn?: string | null;
  expiresInDays?: number;
}

export interface ChefProfile {
  headline: string;
  bio: string | null;
  experience: string | null;
  languages: string[];
  photos: string[];
  serviceArea: string;
  travelFeeInCents: number;
  leadDays: number;
  weekdays: number[];
  maxPartiesPerDay: number;
  bufferBeforeMinutes: number;
  bufferAfterMinutes: number;
}
export interface ChefPackage {
  id: string;
  title: string;
  description: string;
  images: string[];
  priceInCents: number;
  currency: string;
  status: "DRAFT" | "LIVE" | "PAUSED";
  menu: string;
  perPerson: boolean;
  minGuests: number;
  maxGuests: number;
  durationMinutes: number;
  includes: string | null;
  ingredientsIncluded: boolean;
  dietary: string[];
  allergens: string[];
  mayContain: string[];
  allergensChecked: boolean;
  terms: Terms;
  termsInWords: string;
  instantBook: boolean;
  depositPercent: number;
  missing: string[];
}
export type PackageInput = Omit<ChefPackage, "id" | "currency" | "status" | "termsInWords" | "missing" | "description" | "includes"> & { description: string; includes: string };

export type VenueKind = "HOME" | "VENUE" | "OUTDOOR";
export interface Venue {
  id: string;
  name: string;
  kind: VenueKind;
  area: string;
  address: string;
  capacity: number;
  accessNotes: string | null;
  hasEvidence: boolean;
  status: "NOT_STARTED" | "SUBMITTED" | "APPROVED" | "CHANGES_NEEDED" | "DECLINED";
  sellerNote: string | null;
  expiresOn: string | null;
}
export type VenueInput = { name: string; kind: VenueKind; area: string; address: string; capacity: number; accessNotes: string };

export type ExperienceKind = "SUPPER_CLUB" | "TASTING" | "CHEFS_TABLE" | "CLASS" | "CULTURAL";
export const EXPERIENCE_KINDS: { value: ExperienceKind; label: string }[] = [
  { value: "SUPPER_CLUB", label: "Supper club" }, { value: "TASTING", label: "Tasting menu" }, { value: "CHEFS_TABLE", label: "Chef's table" },
  { value: "CLASS", label: "Cooking class" }, { value: "CULTURAL", label: "Food and culture" },
];
export interface Experience {
  id: string;
  title: string;
  description: string;
  images: string[];
  currency: string;
  status: "DRAFT" | "LIVE" | "PAUSED";
  kind: ExperienceKind;
  menu: string;
  durationMinutes: number;
  language: string | null;
  ageRule: string | null;
  accessibility: string | null;
  arrivalNote: string | null;
  dietary: string[];
  allergens: string[];
  mayContain: string[];
  allergensChecked: boolean;
  missing: string[];
  /** Set once guests can book it. Missing from older servers. */
  bookingUrl?: string | null;
}
export interface EventDate {
  id: string;
  experienceId: string;
  title: string;
  venueId: string;
  venueName: string;
  date: string;
  fromTime: string;
  toTime: string;
  capacity: number;
  minGuests: number;
  priceInCents: number;
  currency: string;
  maxPerOrder: number;
  bookBy: string;
  terms: Terms;
  termsInWords: string;
  inviteOnly: boolean;
  status: "DRAFT" | "OPEN" | "CANCELLED";
  movedFrom: string | null;
  goAhead: boolean;
  cancelReason: string | null;
  seatsTaken: number;
  seatsPaid: number;
  seatsLeft: number;
  inviteLink: string | null;
}
export interface EventDateInput {
  experienceId: string;
  venueId: string;
  date: string;
  fromTime: string;
  toTime: string;
  capacity: number;
  minGuests: number;
  priceInCents: number;
  maxPerOrder: number;
  bookByHours: number;
  terms: Terms;
  inviteOnly: boolean;
}
export interface GuestList {
  session: EventDate;
  checkedIn: number;
  /** Absent on older servers. */
  listUrl?: string;
  guests: { id: string; name: string; dietary: string | null; orderNumber: string; checkedIn: boolean; code: string | null }[];
}

/** Who the code belonged to and when they came in. Absent on older servers. */
export type CheckInAnswer = GuestList & { already?: boolean; scanned?: { id: string; name: string; dietary: string | null; at: string } };

/** The ticket's code from the square on it or from typing, or null when it isn't one of ours. */
export function ticketCodeOf(text: string): string | null {
  const code = text.trim().toUpperCase().replace(/^EKI-TICKET:/, "");
  return /^[A-Z0-9]{6}$/.test(code) ? code : null;
}

export const bookingsService = {
  list: (tab?: BookingTab) => apiClient.get<{ counts: Record<BookingTab, number>; items: BookingRow[] }>(`${BASE}/me/bookings${tab ? `?tab=${tab}` : ""}`),
  get: (id: string) => apiClient.get<Booking>(`${BASE}/me/bookings/${at(id)}`),
  quote: (id: string, input: QuoteInput) => apiClient.post<Booking>(`${BASE}/me/bookings/${at(id)}/quote`, input),
  decline: (id: string, reason: string) => apiClient.post<unknown>(`${BASE}/me/bookings/${at(id)}/decline`, { reason }),
  cancel: (id: string, reason: string, lateBalance = false) => apiClient.post<unknown>(`${BASE}/me/bookings/${at(id)}/cancel`, { reason, lateBalance }),
  arrived: (id: string) => apiClient.post<Booking>(`${BASE}/me/bookings/${at(id)}/arrived`, {}),
  complete: (id: string) => apiClient.post<unknown>(`${BASE}/me/bookings/${at(id)}/complete`, {}),
  message: (id: string, body: string) => apiClient.post<unknown>(`${BASE}/me/bookings/${at(id)}/messages`, { body }),

  chef: () => apiClient.get<{ profile: ChefProfile | null }>(`${BASE}/me/chef`),
  saveChef: (input: Omit<ChefProfile, "bio" | "experience"> & { bio: string; experience: string }) => apiClient.put<{ profile: ChefProfile }>(`${BASE}/me/chef`, input),
  packages: () => apiClient.get<{ items: ChefPackage[] }>(`${BASE}/me/packages`),
  package: (id: string) => apiClient.get<ChefPackage>(`${BASE}/me/packages/${at(id)}`),
  savePackage: (id: string | null, input: PackageInput) =>
    id ? apiClient.put<ChefPackage>(`${BASE}/me/packages/${at(id)}`, input) : apiClient.post<ChefPackage>(`${BASE}/me/packages`, input),
  setPackageStatus: (id: string, status: "LIVE" | "PAUSED") => apiClient.post<ChefPackage>(`${BASE}/me/packages/${at(id)}/status`, { status }),
  removePackage: (id: string) => apiClient.delete<void>(`${BASE}/me/packages/${at(id)}`),

  venues: () => apiClient.get<{ items: Venue[] }>(`${BASE}/me/venues`),
  saveVenue: (id: string | null, input: VenueInput) =>
    id ? apiClient.put<{ items: Venue[] }>(`${BASE}/me/venues/${at(id)}`, input) : apiClient.post<{ items: Venue[] }>(`${BASE}/me/venues`, input),
  venueDocument: (id: string, documentId: string) => apiClient.put<{ items: Venue[] }>(`${BASE}/me/venues/${at(id)}/document`, { documentId }),
  submitVenue: (id: string) => apiClient.post<{ items: Venue[] }>(`${BASE}/me/venues/${at(id)}/submit`, {}),

  experiences: () => apiClient.get<{ items: Experience[]; sessions: EventDate[] }>(`${BASE}/me/experiences`),
  experience: (id: string) => apiClient.get<Experience & { sessions: EventDate[] }>(`${BASE}/me/experiences/${at(id)}`),
  saveExperience: (id: string | null, input: Record<string, unknown>) =>
    id ? apiClient.put<Experience>(`${BASE}/me/experiences/${at(id)}`, input) : apiClient.post<Experience>(`${BASE}/me/experiences`, input),
  setExperienceStatus: (id: string, status: "LIVE" | "PAUSED") => apiClient.post<Experience>(`${BASE}/me/experiences/${at(id)}/status`, { status }),

  saveDate: (id: string | null, input: EventDateInput) =>
    id ? apiClient.put<EventDate>(`${BASE}/me/sessions/${at(id)}`, input) : apiClient.post<EventDate>(`${BASE}/me/sessions`, input),
  openDate: (id: string) => apiClient.post<EventDate>(`${BASE}/me/sessions/${at(id)}/open`, {}),
  moveDate: (id: string, input: { date: string; fromTime: string; toTime: string; reason: string }) => apiClient.post<EventDate>(`${BASE}/me/sessions/${at(id)}/move`, input),
  repeatDate: (id: string, every: "WEEKLY" | "MONTHLY", times: number) => apiClient.post<{ added: string[]; skipped: { date: string; reason: string }[] }>(`${BASE}/me/sessions/${at(id)}/repeat`, { every, times }),
  messageGuests: (id: string, message: string) => apiClient.post<{ sent: number }>(`${BASE}/me/sessions/${at(id)}/message`, { message }),
  cancelDate: (id: string, reason: string) => apiClient.post<unknown>(`${BASE}/me/sessions/${at(id)}/cancel`, { reason }),
  guests: (id: string) => apiClient.get<GuestList>(`${BASE}/me/sessions/${at(id)}/guests`),
  checkIn: (id: string, input: { code?: string; ticketId?: string; undo?: boolean }) => apiClient.post<CheckInAnswer>(`${BASE}/me/sessions/${at(id)}/check-in`, input),
};

/** Bookings the signed-in buyer made. Each opens its private page on the web. */
export interface MyBooking { id: string; reference: string; kind: BookingKind; status: BookingStatus; occasion: string; date: string; fromTime: string; storeName: string; url: string }
export const myBookingsService = {
  list: () => apiClient.get<{ items: MyBooking[] }>(`${BASE}/my-bookings`),
};
