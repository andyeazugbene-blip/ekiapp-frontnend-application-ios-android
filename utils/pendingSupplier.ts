import AsyncStorage from "@react-native-async-storage/async-storage";

import { ApiRequestError } from "../services/api";
import { supplierService } from "../services/supplierService";

/** Keeps a supplier's invitation while a new cook makes an account and a kitchen. */
const KEY = "eki_pending_supplier";
const KEEP_MS = 30 * 86_400_000;

export async function rememberSupplier(code: string): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify({ code, at: Date.now() })).catch(() => undefined);
}
export async function pendingSupplier(): Promise<string | null> {
  try {
    const saved = JSON.parse((await AsyncStorage.getItem(KEY)) ?? "null") as { code?: string; at?: number } | null;
    return saved?.code && Date.now() - (saved.at ?? 0) < KEEP_MS ? saved.code : null;
  } catch {
    return null;
  }
}
export async function forgetSupplier(): Promise<void> {
  await AsyncStorage.removeItem(KEY).catch(() => undefined);
}

/** Saves the supplier who invited this cook, once they have a kitchen. Returns the supplier's name when it was just saved. */
export async function savePendingSupplier(): Promise<string | null> {
  const code = await pendingSupplier();
  if (!code) return null;
  try {
    const { name } = await supplierService.save(code);
    await forgetSupplier();
    return name;
  } catch (err) {
    // A dead link is forgotten; a lost connection is tried again next time.
    if (err instanceof ApiRequestError && err.status >= 400 && err.status < 500 && err.status !== 401 && err.status !== 429 && err.code !== "HOME_COOK_KITCHEN_NEEDED") await forgetSupplier();
    return null;
  }
}
