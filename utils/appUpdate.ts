import * as Updates from "expo-updates";

let download: Promise<boolean> | null = null;
let restarting = false;

/** Looks for a newer version once per launch. True when one has been downloaded and is waiting for a restart. */
export function downloadUpdate(): Promise<boolean> {
  download ??= (async () => {
    if (!Updates.isEnabled) return false;
    try {
      if (!(await Updates.checkForUpdateAsync()).isAvailable) return false;
      return (await Updates.fetchUpdateAsync()).isNew;
    } catch {
      return false; // No network or no update server: keep the version already here.
    }
  })();
  return download;
}

/** True while the first launch is about to restart by itself, so nobody is also asked to restart. */
export const isRestarting = (): boolean => restarting;

/**
 * A new install starts on the version packed in the store, which can be months
 * old. Before that person sees anything, wait briefly for today's version and
 * start on it. After the wait they carry on with the packed one.
 */
export async function startNewInstallOnLatest(waitMs = 8000): Promise<void> {
  if (!Updates.isEnabled || !Updates.isEmbeddedLaunch) return;
  restarting = true;
  const ready = await Promise.race([downloadUpdate(), new Promise<false>((resolve) => setTimeout(() => resolve(false), waitMs))]);
  if (ready) await Updates.reloadAsync().catch(() => {});
  restarting = false;
}
