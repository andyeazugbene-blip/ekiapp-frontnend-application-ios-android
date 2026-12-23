export type UserRole = "buyer" | "vendor" | "admin";

// Community Buy Workstream 1 (backend spec §3.2) — derived, server-computed
// capabilities, added alongside (not replacing) role/hasVendor during the
// dual-read migration. canSelfSupply is intentionally NOT tied to
// canSupply: self-supply is an organiser sourcing goods for their OWN
// campaign (no supplier/vendor relationship needed at all), while
// canSupply is the marketplace-wide ability to accept OTHER organisers'
// campaigns via an approved SupplierAccount.
export interface AuthCapabilities {
  canBuy: boolean;
  canOrganise: boolean;
  canSell: boolean;
  canSupply: boolean;
  canSelfSupply: boolean;
  canReceiveSupplierPayouts: boolean;
}

// A preference, never an authority (backend spec §3.1) — the server's
// value is a best-guess default; this app is free to override it locally
// based on actual navigation (e.g. "community_buy", which the server has
// no way to know), exactly as the existing lastRole field already does.
export type LastDestination = "buy" | "sell" | "supply" | "community_buy";

export interface User {
  id: string;
  name: string;
  email: string;
  phone?: string;
  role: UserRole;
  hasVendor?: boolean;
  avatar?: string;
  referralCode?: string;
  createdAt: string;
  capabilities?: AuthCapabilities;
  lastDestination?: LastDestination;
  // True for an OAuth account (provider already verified the email) or
  // once OTP verification succeeds for an email/password account.
  // Optional (not `?? true`) so an older cached session predating this
  // field is treated as unverified and re-checked, never assumed clean.
  emailVerified?: boolean;
}

export interface BuyerProfile extends User {
  role: "buyer";
  country: string;
  deliveryAddress?: string;
  walletBalance: number;
}

export interface VendorProfile extends User {
  role: "vendor";
  storeName: string;
  storeSlug?: string;
  shareUrl?: string;
  storeDescription?: string;
  businessType?: "individual" | "registered";
  sellerRegion?: "africa" | "abroad";
  country: string;
  city: string;
  verificationStatus: VendorVerificationStatus;
  subscriptionPlan: "free" | "growth" | "pro";
  rating: number;
  totalReviews: number;
  joinedAt: string;
  coverImage?: string;
  currency?: string;
}

export interface AdminProfile extends User {
  role: "admin";
  permissions: string[];
}

export type VendorVerificationStatus =
  | "pending_docs"
  | "under_review"
  | "verified"
  | "rejected";

export interface AuthState {
  user: BuyerProfile | VendorProfile | AdminProfile | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
}

export interface LoginCredentials {
  email: string;
  password: string;
  /** Admins with two-factor on: the authenticator or backup code. */
  code?: string;
}

export interface RegisterPayload {
  name: string;
  email: string;
  password: string;
  phone?: string;
  role: UserRole;
  storeName?: string;
  country?: string;
  city?: string;
  postcode?: string;
  deliveryAddress?: string;
  referralCode?: string;
  partnerCode?: string;
}

// Google/Apple Sign-In — mirrors the backend's three-state resolution
// (backend/src/modules/auth/oauth/oauth.service.ts). The ticket is an
// opaque, short-lived (15m) signed token the client never inspects —
// it's forwarded as-is to /oauth/link or /oauth/complete-signup.
export type OAuthOutcome =
  | { status: "LOGIN"; user: any; token: string }
  | { status: "LINK_REQUIRED"; ticket: string; email: string }
  | { status: "SIGNUP_REQUIRED"; ticket: string; prefill: { name: string | null; email: string | null }; missingFields: string[] };
