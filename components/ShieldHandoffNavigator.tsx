import { consumeCurfyShieldHandoff } from "@/modules/curfy-protected-apps";
import { useSleep } from "@/context/SleepContext";
import { router, usePathname, useRootNavigationState } from "expo-router";
import { useEffect, useState } from "react";
import { AppState } from "react-native";

/**
 * Apple opens the controlling APP, not an Expo Router route. Handle the exact
 * private app choice only after the root navigator and saved setup are ready.
 *
 * A new shield tap increments activation on a cold launch or foreground
 * return. The iOS native module consumes its short-lived record once and
 * verifies that it still refers to the actual active protected-app selection.
 * Stale/missing records leave the normal Home chooser fully functional.
 */
export function ShieldHandoffNavigator() {
  const { isLoading, isOnboardingComplete, storageError } = useSleep();
  const rootNavigation = useRootNavigationState();
  const pathname = usePathname();
  const [activation, setActivation] = useState(0);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", next => {
      if (next === "active") setActivation(value => value + 1);
    });
    // On a cold iOS start, React Native may briefly report "unknown"
    // before the first AppState transition. That must not discard the only
    // freshly written shield handoff. Native still checks its short expiry.
    if (AppState.currentState !== "background" && AppState.currentState !== "inactive") {
      setActivation(value => value + 1);
    }
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!activation || !rootNavigation?.key || isLoading ||
        !isOnboardingComplete || storageError ||
        AppState.currentState === "background" || AppState.currentState === "inactive") return;
    try {
      const handoff = consumeCurfyShieldHandoff();
      if (!handoff) return;
      // No intermediate Home selection. Escape re-reads the protected-app
      // revision, prepares the exact single-app ticket, and still requires
      // the original continuous 120-second hold before any native unshield.
      const destination = {
        pathname: "/escape" as const,
        params: { appIndex: String(handoff.index), revision: handoff.revision },
      };
      // A user can try another blocked app while the previous 120-second
      // hold was suspended. Replace that old hold instead of stacking a
      // second full-screen modal behind the new one.
      if (pathname === "/escape") router.replace(destination);
      else router.push(destination);
    } catch (error) {
      // Never synthesize an app index when Apple's saved selection is stale.
      // Users can still choose their protected app from Home manually.
      console.warn("[Curfy] Could not open shield-requested app hold", error);
    }
  }, [activation, rootNavigation?.key, pathname, isLoading, isOnboardingComplete, storageError]);

  return null;
}
