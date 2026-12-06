import { LockScreen } from "@/components/LockScreen";
import { router, useLocalSearchParams } from "expo-router";
import React from "react";

/**
 * Apple's shield action can open Curfy on iOS 26.5+, but cannot specify
 * an Expo Router screen. Our one-time native handoff routes the exact app
 * here after a supported handoff. On older iOS the user opens Curfy manually
 * after tapping Go Home, then can reach this hold without reselecting.
 */
export default function Escape() {
  const { appIndex, revision } = useLocalSearchParams<{ appIndex?: string; revision?: string }>();
  const choice = typeof appIndex === "string" && /^\d+$/.test(appIndex) && typeof revision === "string"
    ? { index: Number(appIndex), revision } : undefined;
  return <LockScreen choice={choice} mode="escape" onExit={() => router.replace("/(tabs)")} />;
}
