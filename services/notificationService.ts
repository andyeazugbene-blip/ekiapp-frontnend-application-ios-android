/**
 * Notification and push-token service.
 */
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { Alert, Platform } from "react-native";
import { apiClient } from "./api";
import { API_BASE_URL } from "./api/config";
import { tokenStorage } from "./api/tokenStorage";

const isExpoGo = Constants.appOwnership === "expo";

export interface AppNotification {
  id: string;
  type: "order" | "message" | "payout" | "stock" | "verification" | "subscription" | "campaign" | "automation" | "system";
  title: string;
  body: string;
  read: boolean;
  data?: Record<string, string>;
  createdAt: string;
}

function normalizeNotificationType(type: unknown): AppNotification["type"] {
  const value = (type ?? "").toString().toUpperCase();
  if (value.startsWith("ORDER")) return "order";
  if (value.startsWith("PAYOUT")) return "payout";
  // Before MESSAGE: the server sends every automated reminder as AUTOMATION_MESSAGE.
  if (value.includes("AUTOMATION")) return "automation";
  if (value.includes("MESSAGE")) return "message";
  if (value.includes("STOCK")) return "stock";
  if (value.includes("VERIFICATION")) return "verification";
  if (value.includes("SUBSCRIPTION")) return "subscription";
  if (value.includes("COMMUNITY_CAMPAIGN")) return "campaign";
  return "system";
}

function normalizeNotification(n: any): AppNotification {
  return {
    id: n.id,
    type: normalizeNotificationType(n.type),
    title: n.title ?? "",
    body: n.body ?? "",
    read: n.readAt != null || n.read === true,
    data: n.data ?? undefined,
    createdAt: n.createdAt ?? new Date().toISOString(),
  };
}

export const notificationService = {
  async getNotifications(): Promise<AppNotification[]> {
    const res = await apiClient.get<{ items?: any[]; notifications?: any[]; nextCursor?: string | null }>("/api/notifications");
    return (res.items ?? res.notifications ?? []).map(normalizeNotification);
  },

  async markAsRead(notificationId: string): Promise<void> {
    await apiClient.patch<void>(`/api/notifications/${notificationId}/read`, {});
  },

  async markAllAsRead(): Promise<void> {
    await apiClient.patch<void>("/api/notifications/read-all", {});
  },

  async getPreferences(): Promise<{ smsMarketing: boolean; smsTransactional: boolean; marketingConsent: boolean }> {
    return apiClient.get("/api/notifications/preferences");
  },

  async updatePreferences(input: { smsMarketing?: boolean; smsTransactional?: boolean; marketingConsent?: boolean }): Promise<{ smsMarketing: boolean; smsTransactional: boolean; marketingConsent: boolean }> {
    return apiClient.patch("/api/notifications/preferences", input);
  },

  async getUnreadCount(): Promise<number> {
    const res = await apiClient.get<{ count: number }>("/api/notifications/unread-count");
    return res.count ?? 0;
  },
};

export type PushPermissionStatus = "granted" | "denied" | "undetermined" | "unsupported";

/** Why the last registration attempt on this phone didn't produce a token, if it didn't. */
export type PushRegistrationOutcome = { ok: true } | { ok: false; reason: "denied" | "error"; detail?: string };
let lastOutcome: PushRegistrationOutcome | null = null;

/**
 * Tells the backend why this phone isn't registered, so support can see it
 * on the user's admin page. Never throws: registration must not break the app.
 */
async function reportPushStatus(status: "denied" | "undetermined" | "error", detail: string | undefined, authToken?: string) {
  try {
    const savedToken = authToken ?? await tokenStorage.getToken();
    if (!savedToken) return;
    await fetch(`${API_BASE_URL}/api/push-tokens/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${savedToken}` },
      body: JSON.stringify({ status, detail: detail ? `${Platform.OS}: ${detail}` : Platform.OS }),
    });
  } catch {
    // Reporting is best effort.
  }
}

export const pushTokenService = {
  getLastOutcome(): PushRegistrationOutcome | null {
    return lastOutcome;
  },

  /** Read-only status check — never triggers the native OS prompt. Used by the branded lead-in screen (spec §16) to decide what to show before asking. */
  async getPermissionStatus(): Promise<{ status: PushPermissionStatus; canAskAgain: boolean }> {
    if (!Device.isDevice || isExpoGo) return { status: "unsupported", canAskAgain: false };
    const current = (await Notifications.getPermissionsAsync()) as unknown as { status: PushPermissionStatus; canAskAgain: boolean };
    return { status: current.status, canAskAgain: current.canAskAgain };
  },

  async registerPushToken(authToken?: string): Promise<string | null> {
    if (!Device.isDevice || isExpoGo) return null;

    // expo-notifications@55's NotificationPermissionsStatus type extends
    // PermissionResponse, but that base type doesn't resolve through this
    // SDK's package layout — the `status` field is present at runtime.
    const existingPermissions = (await Notifications.getPermissionsAsync()) as Notifications.NotificationPermissionsStatus & { status: string };
    let finalStatus = existingPermissions.status;

    if (finalStatus !== "granted") {
      const requestedPermissions = (await Notifications.requestPermissionsAsync()) as Notifications.NotificationPermissionsStatus & { status: string };
      finalStatus = requestedPermissions.status;
    }

    if (finalStatus !== "granted") {
      lastOutcome = { ok: false, reason: "denied" };
      void reportPushStatus(finalStatus === "undetermined" ? "undetermined" : "denied", undefined, authToken);
      return null;
    }

    // Must match app.json's extra.eas.projectId — a wrong/mismatched id
    // silently mints a token for the wrong Expo project, so pushes are
    // never delivered. Only fall back if the config truly isn't present.
    const projectId = Constants.expoConfig?.extra?.eas?.projectId;
    if (!projectId) {
      console.warn("[PushToken] no EAS projectId in app config — skipping push token registration");
      lastOutcome = { ok: false, reason: "error", detail: "no_project_id" };
      void reportPushStatus("error", "no_project_id", authToken);
      return null;
    }

    let pushToken: string;
    try {
      const tokenData = await Notifications.getExpoPushTokenAsync({ projectId });
      pushToken = tokenData.data;

      // DEV-ONLY diagnostic for testing the real push path on a physical
      // device — never runs in a production build (__DEV__ is stripped
      // false by the release bundler), never touches production UI, and
      // does not change the registration flow below in any way. Remove
      // once real-device push testing for this pass is done.
      if (__DEV__) {
        const looksValid = /^ExponentPushToken\[.+\]$/.test(pushToken);
        console.log(`[PushToken][DEV] ${looksValid ? "valid" : "UNEXPECTED"} format: ${pushToken}`);
        Alert.alert(
          "Dev: Expo Push Token",
          `${looksValid ? "" : "⚠ unexpected format\n\n"}${pushToken}`,
        );
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.warn("[PushToken] getExpoPushTokenAsync failed", message);
      lastOutcome = { ok: false, reason: "error", detail: message };
      void reportPushStatus("error", `token: ${message}`, authToken);
      return null;
    }

    const savedToken = authToken ?? await tokenStorage.getToken();
    try {
      const res = await fetch(`${API_BASE_URL}/api/push-tokens`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(savedToken ? { Authorization: `Bearer ${savedToken}` } : {}),
        },
        body: JSON.stringify({ token: pushToken, platform: Platform.OS }),
      });
      if (!res.ok) {
        console.warn("[PushToken] register failed", res.status);
        lastOutcome = { ok: false, reason: "error", detail: `save_failed_${res.status}` };
        void reportPushStatus("error", `save_failed_${res.status}`, savedToken ?? undefined);
        return null;
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.warn("[PushToken] register request failed", message);
      lastOutcome = { ok: false, reason: "error", detail: message };
      return null;
    }

    lastOutcome = { ok: true };
    return pushToken;
  },

  async unregisterPushToken(token: string): Promise<void> {
    const savedToken = await tokenStorage.getToken();
    if (savedToken) {
      await fetch(`${API_BASE_URL}/api/push-tokens/${encodeURIComponent(token)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${savedToken}` },
      });
    }
  },
};
