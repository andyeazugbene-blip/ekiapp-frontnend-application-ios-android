/**
 * API Client
 * Central HTTP client with auth interceptor and error handling.
 * Uses fetch() — no external HTTP library needed.
 */
import { API_BASE_URL } from "./config";
import { tokenStorage } from "./tokenStorage";
import { Platform } from "react-native";

// ─── Types ─────────────────────────────────────────────────────────────────────

export interface ApiResponse<T = unknown> {
  success: boolean;
  data: T;
  message?: string;
}

export interface ApiError {
  status: number;
  message: string;
  code?: string;
}

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

interface RequestOptions {
  method?: HttpMethod;
  body?: unknown;
  headers?: Record<string, string>;
  /** Skip auth token injection (for login/register) */
  skipAuth?: boolean;
  /** Custom timeout in ms (default 15000) */
  timeout?: number;
  /** The screen already has its own box for the admin code. */
  ownCodeBox?: boolean;
}

// ─── Error Classes ─────────────────────────────────────────────────────────────

export class ApiRequestError extends Error {
  status: number;
  code?: string;
  // Community Buy Workstream 2: backend structured errors (e.g.
  // submit()'s { missing: string[] }) travel here — see
  // shared/errors/app-error.ts's `details` field on the backend.
  details?: unknown;

  constructor(status: number, message: string, code?: string, details?: unknown) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export class NetworkError extends Error {
  constructor(message = "Network request failed. Check your connection.") {
    super(message);
    this.name = "NetworkError";
  }
}

// ─── Listeners ─────────────────────────────────────────────────────────────────

type UnauthorizedListener = () => void;
let onUnauthorized: UnauthorizedListener | null = null;

export function setOnUnauthorized(listener: UnauthorizedListener) {
  onUnauthorized = listener;
}

/** Asks an admin for their authenticator code. Null when they cancel. */
type CodePrompter = () => Promise<string | null>;
let askForCode: CodePrompter | null = null;

export function setCodePrompter(prompter: CodePrompter | null) {
  askForCode = prompter;
}

type ErrorReporter = (err: unknown, context?: Record<string, unknown>) => void;
let errorReporter: ErrorReporter | null = null;

export function setApiErrorReporter(reporter: ErrorReporter | null) {
  errorReporter = reporter;
}

// ─── Core Request Function ─────────────────────────────────────────────────────

/** Sends the request. When the server wants an admin's code, asks for it and sends the request once more. */
async function request<T>(endpoint: string, options: RequestOptions = {}): Promise<T> {
  try {
    return await sendRequest<T>(endpoint, options);
  } catch (err) {
    const wantsCode = err instanceof ApiRequestError && err.code === "2FA_REQUIRED";
    if (!wantsCode || !askForCode || options.skipAuth || options.ownCodeBox || options.headers?.["x-2fa-code"]) throw err;
    const code = await askForCode();
    if (!code) throw new ApiRequestError(403, "Nothing was changed. This needs your authenticator code.", "2FA_CANCELLED");
    return sendRequest<T>(endpoint, { ...options, headers: { ...options.headers, "x-2fa-code": code } });
  }
}

async function sendRequest<T>(endpoint: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", body, headers = {}, skipAuth = false, timeout = 15000 } = options;

  // Build URL
  const url = endpoint.startsWith("http") ? endpoint : `${API_BASE_URL}${endpoint}`;

  // Build headers
  const requestHeaders: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
    ...headers,
  };

  requestHeaders["X-Client-Platform"] =
    Platform.OS === "web" ? "web" : Platform.OS;
  requestHeaders["X-Client-App"] = "eki-mobile";

  // Inject auth token
  let authToken: string | null = null;
  if (!skipAuth) {
    authToken = await tokenStorage.getToken();
    if (authToken) {
      requestHeaders.Authorization = `Bearer ${authToken}`;
    }
  }
  const isAuthenticatedRequest = !skipAuth && Boolean(authToken);

  // Build fetch options
  const fetchOptions: RequestInit = {
    method,
    headers: requestHeaders,
  };

  if (body && method !== "GET") {
    fetchOptions.body = JSON.stringify(body);
  }

  // Execute with timeout
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeout);
  fetchOptions.signal = controller.signal;

  let response: Response;

  try {
    response = await fetch(url, fetchOptions);
  } catch (err: unknown) {
    clearTimeout(timeoutId);
    if (err instanceof Error && err.name === "AbortError") {
      const timeoutErr = new NetworkError("Request timed out. Please try again.");
      errorReporter?.(timeoutErr, { endpoint, method });
      throw timeoutErr;
    }
    const networkErr = new NetworkError();
    // The OS itself cancels an in-flight request when the app is
    // backgrounded mid-fetch (iOS: FetchRequestCanceledException from
    // Expo's native fetch module; Android's OkHttp phrases its own
    // cancellation similarly) — expected behavior, not a connectivity
    // problem, and happens constantly for anyone who switches apps or
    // locks their phone mid-request. Reporting every one of these to
    // Sentry as an "error" would drown out real network failures.
    const rawMessage = err instanceof Error ? err.message : String(err);
    if (!/cancel/i.test(rawMessage)) {
      errorReporter?.(networkErr, { endpoint, method, raw: rawMessage });
    }
    throw networkErr;
  } finally {
    clearTimeout(timeoutId);
  }

  // ─── Error Handling ────────────────────────────────────────────────────────

  if (!response.ok) {
    let errorMessage = "Something went wrong";
    let errorCode: string | undefined;
    let errorDetails: unknown;

    try {
      const errorBody = await response.json();
      errorMessage = errorBody.message || errorBody.error || errorMessage;
      errorCode = errorBody.code;
      errorDetails = errorBody.details ?? undefined;
    } catch {}

    const status = response.status;

    switch (status) {
      case 401:
        if (isAuthenticatedRequest) {
          await tokenStorage.clearTokens();
          onUnauthorized?.();
          throw new ApiRequestError(401, "Session expired. Please log in again.", errorCode);
        }
        throw new ApiRequestError(401, errorMessage || "Please log in to continue.", errorCode);

      case 403:
        throw new ApiRequestError(403, errorMessage || "You don't have permission to perform this action.", errorCode, errorDetails);

      case 423:
        // Account locked/suspended
        throw new ApiRequestError(423, errorMessage || "Your account has been suspended.", errorCode);

      case 429:
        throw new ApiRequestError(429, "Too many requests. Please wait a moment.", errorCode);

      case 500:
      case 502:
      case 503: {
        const serverErr = new ApiRequestError(status, "Server error. Please try again later.", errorCode);
        errorReporter?.(serverErr, { endpoint, method, status, message: errorMessage });
        throw serverErr;
      }

      default:
        throw new ApiRequestError(status, errorMessage, errorCode, errorDetails);
    }
  }

  // ─── Success Response ──────────────────────────────────────────────────────

  // Handle 204 No Content
  if (response.status === 204) {
    return undefined as unknown as T;
  }

  const data = await response.json();
  return data as T;
}

// ─── Typed HTTP Methods ────────────────────────────────────────────────────────

export const apiClient = {
  get<T>(endpoint: string, options?: Omit<RequestOptions, "method" | "body">) {
    return request<T>(endpoint, { ...options, method: "GET" });
  },

  post<T>(endpoint: string, body?: unknown, options?: Omit<RequestOptions, "method" | "body">) {
    return request<T>(endpoint, { ...options, method: "POST", body });
  },

  put<T>(endpoint: string, body?: unknown, options?: Omit<RequestOptions, "method" | "body">) {
    return request<T>(endpoint, { ...options, method: "PUT", body });
  },

  patch<T>(endpoint: string, body?: unknown, options?: Omit<RequestOptions, "method" | "body">) {
    return request<T>(endpoint, { ...options, method: "PATCH", body });
  },

  delete<T>(endpoint: string, options?: Omit<RequestOptions, "method" | "body">) {
    return request<T>(endpoint, { ...options, method: "DELETE" });
  },
};
