import type { ImperativeRouter } from "expo-router";

/** The first screen for anyone who isn't signed in: "What do you want to do on Eki?" */
export const START_SCREEN = "/(auth)/role-select";

/** After signing out: start again, with nothing of the last person's behind the back button. */
export function goToStart(router: ImperativeRouter): void {
  if (router.canDismiss()) router.dismissAll();
  router.replace(START_SCREEN as never);
}
