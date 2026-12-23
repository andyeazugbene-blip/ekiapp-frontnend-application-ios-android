import { LoginCredentials, OAuthOutcome, RegisterPayload } from "../types/auth";
import { apiClient, ApiRequestError } from "./api";
import { tokenStorage } from "./api/tokenStorage";

export interface AccountDestinations {
  sell: { storeState: "none" | "setup" | "live" | "restricted"; ordersNeedingAttention: number };
  communityBuy: { activeCount: number };
  supply: { supplierState: string; invitationCount: number };
}

interface AuthResponse {
  user: any;
  token: string;
  refreshToken?: string;
}

interface MeResponse {
  user: any;
}

interface DeleteAccountResponse {
  message: string;
}

function normalizeUser(user: any): any {
  if (!user) return user;
  if (user.role && typeof user.role === "string") {
    user.role = user.role.toLowerCase();
  }
  // Community Buy Workstream 1/9: backend sends "BUY"/"SELL"/"SUPPLY" to
  // match its enum convention — lowercased here to match this app's own
  // role casing convention. A preference only (see LastDestination doc
  // comment in types/auth.ts) — never treated as an authority.
  if (user.lastDestination && typeof user.lastDestination === "string") {
    user.lastDestination = user.lastDestination.toLowerCase();
  }
  return user;
}

export const authService = {
  async login(credentials: LoginCredentials) {
    const response = await apiClient.post<AuthResponse>(
      "/api/auth/login",
      { email: credentials.email, password: credentials.password },
      { skipAuth: true, headers: credentials.code ? { "x-2fa-code": credentials.code } : undefined }
    );

    await tokenStorage.setToken(response.token);
    if (response.refreshToken) {
      await tokenStorage.setRefreshToken(response.refreshToken);
    }

    return { user: normalizeUser(response.user), token: response.token };
  },

  async register(payload: RegisterPayload) {
    const response = await apiClient.post<AuthResponse>(
      "/api/auth/register",
      {
        name: payload.name,
        email: payload.email,
        password: payload.password,
        phone: payload.phone,
        role: payload.role,
        storeName: payload.storeName,
        country: payload.country,
        city: payload.city,
        postcode: payload.postcode,
        deliveryAddress: payload.deliveryAddress,
        referralCode: payload.referralCode,
        partnerCode: payload.partnerCode,
      },
      { skipAuth: true }
    );

    await tokenStorage.setToken(response.token);
    if (response.refreshToken) {
      await tokenStorage.setRefreshToken(response.refreshToken);
    }

    return { user: normalizeUser(response.user), token: response.token };
  },

  async getMe() {
    const token = await tokenStorage.getToken();
    if (!token) return null;

    try {
      const response = await apiClient.get<MeResponse>("/api/auth/me");
      return { user: normalizeUser(response.user), token };
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 401) {
        await tokenStorage.clearTokens();
        return null;
      }
      throw err;
    }
  },

  async updateProfile(data: Record<string, unknown>) {
    return apiClient.patch<{ user: any }>("/api/auth/me", data);
  },

  /** Server-derived status for the post-login launcher cards. */
  async getDestinations(): Promise<AccountDestinations> {
    const res = await apiClient.get<{ destinations: AccountDestinations }>("/api/auth/me/destinations");
    return res.destinations;
  },

  async deleteAccount() {
    return apiClient.post<DeleteAccountResponse>("/api/me/delete-account");
  },

  async forgotPassword(email: string) {
    return apiClient.post<{ message: string }>(
      "/api/auth/forgot-password",
      { email },
      { skipAuth: true }
    );
  },

  async sendOtp(contact: string, purpose = "vendor_onboarding_email", channel: "email" | "sms" = "email") {
    return apiClient.post<{ message: string }>(
      "/api/auth/send-otp",
      { contact, purpose, channel },
      { skipAuth: true }
    );
  },

  async verifyOtp(contact: string, code: string, purpose = "vendor_onboarding_email") {
    return apiClient.post<{ verified: boolean; hasAccount?: boolean }>(
      "/api/auth/verify-otp",
      { contact, code, purpose },
      { skipAuth: true }
    );
  },

  async resetPassword(token: string, newPassword: string) {
    return apiClient.post<{ message: string }>(
      "/api/auth/reset-password",
      { token, password: newPassword },
      { skipAuth: true }
    );
  },

  /**
   * Signs this phone out at once, then revokes the token on the server.
   *
   * Bug fix 2026-12-03: the phone used to wait for the server call (up to 15
   * seconds on a slow connection) before forgetting the login. Closing the
   * app during that wait kept the old login, so the app reopened signed in.
   * The token is now forgotten first. The server call still revokes it, using
   * the token captured here, and also removes this phone's push registration.
   */
  async logout(pushToken?: string | null) {
    const token = await tokenStorage.getToken();
    await tokenStorage.clearTokens();
    if (token) {
      const auth = { skipAuth: true, timeout: 10000, headers: { Authorization: `Bearer ${token}` } };
      if (pushToken) void apiClient.delete(`/api/push-tokens/${encodeURIComponent(pushToken)}`, auth).catch(() => {});
      void apiClient.post("/api/auth/logout", undefined, auth).catch(() => {});
    }
    return true;
  },

  // ─── Google / Apple Sign-In ────────────────────────────────────────────
  // These three never store a token themselves for LINK_REQUIRED/
  // SIGNUP_REQUIRED (there isn't one yet) — only a LOGIN outcome, or a
  // completed link/signup, actually issues a session.

  async continueWithGoogle(idToken: string, name?: string): Promise<OAuthOutcome> {
    const outcome = await apiClient.post<OAuthOutcome>("/api/auth/oauth/google", { idToken, name }, { skipAuth: true });
    if (outcome.status === "LOGIN") {
      await tokenStorage.setToken(outcome.token);
      outcome.user = normalizeUser(outcome.user);
    }
    return outcome;
  },

  async continueWithApple(identityToken: string, fullName?: string): Promise<OAuthOutcome> {
    const outcome = await apiClient.post<OAuthOutcome>("/api/auth/oauth/apple", { identityToken, fullName }, { skipAuth: true });
    if (outcome.status === "LOGIN") {
      await tokenStorage.setToken(outcome.token);
      outcome.user = normalizeUser(outcome.user);
    }
    return outcome;
  },

  async linkOAuthAccount(ticket: string, email: string, password: string) {
    const response = await apiClient.post<AuthResponse>("/api/auth/oauth/link", { ticket, email, password }, { skipAuth: true });
    await tokenStorage.setToken(response.token);
    return { user: normalizeUser(response.user), token: response.token };
  },

  /**
   * Proves a web buyer's email with a code and brings their web orders into the
   * app. Returns that account's session without using it: the caller decides
   * whether to sign in with it (adoptSession).
   */
  async confirmWebOrder(input: { token?: string; email?: string; code: string }) {
    const response = await apiClient.post<AuthResponse & { saved: import("./webOrderService").SavedWebOrders }>("/api/web-orders/confirm", input, { skipAuth: true });
    return { user: normalizeUser(response.user), token: response.token, saved: response.saved };
  },

  async adoptSession(token: string) {
    await tokenStorage.setToken(token);
  },

  async completeOAuthSignup(payload: { ticket: string; name?: string; email?: string; role: "BUYER" | "VENDOR"; referralCode?: string; partnerCode?: string }) {
    const response = await apiClient.post<AuthResponse>("/api/auth/oauth/complete-signup", payload, { skipAuth: true });
    await tokenStorage.setToken(response.token);
    return { user: normalizeUser(response.user), token: response.token };
  },
};
