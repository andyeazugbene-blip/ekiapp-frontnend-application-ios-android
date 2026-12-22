import AsyncStorage from "@react-native-async-storage/async-storage";

import { stallService, type SaleInput, type Stall } from "../services/stallService";

/**
 * Markets often have no signal. Cash and card-machine sales wait here and are
 * sent later, each with its own key, so sending one twice never makes two.
 * Payment links are never kept: Eki has to confirm those payments itself.
 */
export interface WaitingSale { sale: SaleInput & { soldAt: string }; label: string[]; totalInCents: number; problem?: string }

const queueKey = (stallId: string) => `eki.stall.sales.${stallId}`;
const copyKey = (stallId: string) => `eki.stall.copy.${stallId}`;
export const isOffline = (error: unknown): boolean => (error as { name?: string } | null)?.name === "NetworkError";

async function read<T>(key: string): Promise<T | null> {
  try {
    return JSON.parse((await AsyncStorage.getItem(key)) ?? "null") as T | null;
  } catch {
    return null;
  }
}

// One change at a time, so two screens can't write over each other.
let turn: Promise<unknown> = Promise.resolve();
const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
  const next = turn.then(work, work);
  turn = next.catch(() => undefined);
  return next;
};

export const waitingSales = async (stallId: string): Promise<WaitingSale[]> => (await read<WaitingSale[]>(queueKey(stallId))) ?? [];
const change = (stallId: string, edit: (sales: WaitingSale[]) => WaitingSale[]) =>
  inTurn(async () => {
    const next = edit(await waitingSales(stallId));
    if (next.length > 0) await AsyncStorage.setItem(queueKey(stallId), JSON.stringify(next));
    else await AsyncStorage.removeItem(queueKey(stallId));
    return next;
  });

/** Rejects when the phone can't store it, so the cook is never told a lost sale was saved. */
export const keepSale = (stallId: string, waiting: WaitingSale) => change(stallId, (sales) => [...sales.filter((entry) => entry.sale.clientKey !== waiting.sale.clientKey), waiting]);
export const dropSale = (stallId: string, clientKey: string) => change(stallId, (sales) => sales.filter((entry) => entry.sale.clientKey !== clientKey));

/** Sends what is waiting. Stops at the first one that finds no connection. */
export async function sendWaiting(stallId: string): Promise<WaitingSale[]> {
  for (const waiting of await waitingSales(stallId)) {
    try {
      await stallService.addSale(stallId, { ...waiting.sale, goOver: true });
      await dropSale(stallId, waiting.sale.clientKey);
    } catch (error) {
      const status = (error as { status?: number }).status ?? 0;
      // Only a clear "no" is shown as a problem. Anything else is tried again.
      if (isOffline(error) || status === 0 || status >= 500 || status === 401 || status === 429) break;
      await change(stallId, (sales) => sales.map((entry) => (entry.sale.clientKey === waiting.sale.clientKey ? { ...entry, problem: error instanceof Error ? error.message : "This sale couldn't be saved." } : entry)));
    }
  }
  return waitingSales(stallId);
}

/** The last numbers seen, so sales can still be added with no signal. */
export async function loadStall(stallId: string): Promise<{ stall: Stall; offline: boolean; waiting: WaitingSale[] }> {
  try {
    const waiting = await sendWaiting(stallId);
    const stall = await stallService.get(stallId);
    void AsyncStorage.setItem(copyKey(stallId), JSON.stringify(stall)).catch(() => undefined);
    return { stall, offline: false, waiting };
  } catch (error) {
    const copy = isOffline(error) ? await read<Stall>(copyKey(stallId)) : null;
    if (!copy) throw error;
    return { stall: copy, offline: true, waiting: await waitingSales(stallId) };
  }
}
