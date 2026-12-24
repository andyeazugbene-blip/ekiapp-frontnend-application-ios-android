import React, { useEffect, useState } from "react";

interface Props {
  route: { key: string; name: string };
  navigation: {
    addListener: (event: "focus" | "blur", listener: () => void) => () => void;
    getState: () => { history?: unknown[] };
    isFocused: () => boolean;
  };
  /** Screens on the bottom bar, which stay open. */
  keep: readonly string[];
  children: React.ReactNode;
}

/**
 * Bottom tabs keep every screen they have shown in memory. So a form the person closed came back with
 * the old text in it: adding a second foodstuff started from the first one, and "new offer" after
 * editing an offer still held that offer. This closes a screen once it's no longer on the way back.
 */
export function CloseWhenLeft({ route, navigation, keep, children }: Props) {
  const [closed, setClosed] = useState(false);
  const stays = keep.includes(route.name);

  useEffect(() => {
    if (stays) return;
    const offBlur = navigation.addListener("blur", () => {
      const onTheWayBack = navigation.getState().history?.some((entry) => (entry as { key?: string }).key === route.key);
      if (!onTheWayBack) setClosed(true);
    });
    const offFocus = navigation.addListener("focus", () => setClosed(false));
    return () => {
      offBlur();
      offFocus();
    };
  }, [navigation, route.key, stays]);

  return closed && !navigation.isFocused() ? null : <>{children}</>;
}
