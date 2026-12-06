import { protectionOperationPending } from "@/lib/protectionOperation";
import { CURFY_PRIVACY_URL, CURFY_SUPPORT_URL } from "@/lib/publicLinks";
import { LeaderboardSettings } from "@/components/LeaderboardConsent";
import { PremiumSettings } from "@/components/PremiumSettings";
import { usePremium } from "@/context/PremiumContext";
import { CurfyAppLabel, readProtectedAppChoices, type CurfyProtectedAppsSnapshot } from "@/modules/curfy-protected-apps";
import { allPremiumAppsHaveActiveExceptions } from "@/lib/premiumProtection";
import { queueDeferredAppSelection, readDeferredAppSelection, cancelDeferredAppSelection, discardInvalidDeferredAppSelection, reconcileDeferredAppSelection, type DeferredAppSelection } from "@/lib/deferredAppSelection";
import { StarBackground } from "@/components/StarBackground";
import { TimePicker } from "@/components/TimePicker";
import { ProtectionRoutine, cutoffDayLabel, clockLabel, inferRoutineFromStart } from "@/lib/protectionRoutine";
import { Colors, Fonts, Layout } from "@/constants/theme";
import { useSleep } from "@/context/SleepContext";
import {
  BLOCK_MODE_PRESETS,
  BlockModeId,
  getSelectionCount,
  draftSelectionIdForMode,
  prepareSelectionDraft,
  selectionDraftChanged,
  selectionIdForMode,
  activeExceptionExpiresAt,
  getScreenTimeAccessStatus,
} from "@/lib/screenTime";
import { isBedtimeWindowActive } from "@/lib/bedtimeWindow";
import * as DeviceActivity from "react-native-device-activity";
import { normalizeActivitySelectionMetadata, selectionIssueForEntitlement, type SelectionPolicyIssue } from "@/lib/premiumPolicy";
import { waitForPersistedPickerCommit } from "@/lib/pickerSettlement";
import { allowProtectionReconfiguration, protectionSettingsChanged, shouldQueueProtectedAppChange } from "@/lib/protectionSettingsPolicy";
import { Ionicons } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import {
  ActivitySelectionMetadata,
  DeviceActivitySelectionSheetViewPersisted,
  activitySelectionMetadata,
} from "react-native-device-activity";
import {
  Alert,
  Linking,
  NativeSyntheticEvent,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function Settings() {
  const openPublicPage = async (url: string) => {
    try { await Linking.openURL(url); }
    catch { Alert.alert("Couldn't open the page", `Please try again, or contact sleepingcurfy@gmail.com.\n\n${url}`); }
  };
  const { entitlement } = usePremium();
  const selectionIssue = (metadata: ActivitySelectionMetadata | null | undefined) => selectionIssueForEntitlement(metadata, entitlement);
  const {
    saveSettings,
    bedtime,
    wakeTime,
    protectionRoutine,
    blockMode,
    userName,
    motivation,
    signOut,
    deleteAccount,
    devSkipLock,
    setDevSkipLock,
  } = useSleep();
  const [localBedtime, setLocalBedtime] = useState(bedtime);
  const [localWakeTime, setLocalWakeTime] = useState(wakeTime);
  const [localRoutine, setLocalRoutine] = useState<ProtectionRoutine>(protectionRoutine);
  const [localBlockMode, setLocalBlockMode] = useState<BlockModeId | null>(
    (blockMode as BlockModeId) || null
  );
  const [localName, setLocalName] = useState(userName);
  const [localMotivation, setLocalMotivation] = useState(motivation);
  // Apple's native label renders the app names/icons on-device. JS receives
  // only an opaque selection revision and count, never an application token.
  const [savedAppSnapshot, setSavedAppSnapshot] = useState<CurfyProtectedAppsSnapshot | null>(() => {
    if (blockMode !== "custom" && blockMode !== "social" && blockMode !== "most") return null;
    try { return readProtectedAppChoices(selectionIdForMode(blockMode)); }
    catch { return null; } // Retain the saved-count fallback when native labels are unavailable.
  });
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const saveInFlight = useRef(false);
  const [deleting, setDeleting] = useState(false);
  const [pickerMode, setPickerMode] = useState<BlockModeId | null>(null);
  const pendingPickerCommit = useRef<Promise<void> | null>(null);
  const sawNativeSelectionEvent = useRef(false);
  const pickerIsClosing = useRef(false);
  const [stagedMode, setStagedMode] = useState<BlockModeId | null>(null);
  const [pickerIssue, setPickerIssue] = useState<SelectionPolicyIssue | null>(null);
  const [draftAppCount, setDraftAppCount] = useState<number | null>(null);
  const [hasPendingAppChanges, setHasPendingAppChanges] = useState(false);
  const [deferredSelection, setDeferredSelection] = useState<DeferredAppSelection | null>(null);
  const [deferredError, setDeferredError] = useState(false);
  const pickerVerificationFailed = useRef(false);
  // These counts describe the COMMITTED selection, not a draft in Apple's
  // picker. Never label an uncommitted app as protected.
  // Read once on mount from the native side (not persisted app state) —
  // this is what actually lets the UI show the saved app count without
  // reopening the picker. Refresh ONLY after a verified Settings save.
  const [appCounts, setAppCounts] = useState<Partial<Record<BlockModeId, number>>>(() => {
    const counts: Partial<Record<BlockModeId, number>> = {};
    for (const preset of BLOCK_MODE_PRESETS) {
      try {
        const count = getSelectionCount(preset.id);
        if (count !== null) counts[preset.id] = count;
      } catch (error) {
        // Permission revocation or an unavailable native bridge must not crash
        // Settings or prevent users from restoring their Screen Time setup.
        console.warn("[Curfy] Could not read protected app count", error);
      }
    }
    return counts;
  });

  useEffect(() => {
    try {
      // If the iOS end callback was delayed, finish a due selection safely
      // while outside the protected window. The native monitor handles this
      // while Curfy is closed, including before the next start callback.
      const applied = reconcileDeferredAppSelection(bedtime, wakeTime);
      setDeferredSelection(readDeferredAppSelection());
      setDeferredError(false);
      if (applied && blockMode && (blockMode === "custom" || blockMode === "social" || blockMode === "most")) {
        try {
          setAppCounts(old => ({ ...old, [blockMode]: getSelectionCount(blockMode) ?? old[blockMode] }));
          setSavedAppSnapshot(readProtectedAppChoices(selectionIdForMode(blockMode)));
        } catch (error) {
          console.warn("[Curfy] Couldn't reload activated native selection", error);
        }
      }
    } catch (error) {
      setDeferredError(true);
      console.warn("[Curfy] Could not reconcile queued app selection", error);
    }
  }, [bedtime, wakeTime, blockMode]);

  const performSave = async () => {
    if (!localBlockMode) {
      Alert.alert("Choose an app", "Select an app to protect before saving.");
      return;
    }
    // The native picker persists with a 100ms debounce; wait before reading
    // its opaque draft and never trust potentially stale React state.
    if (pendingPickerCommit.current) {
      try {
        await pendingPickerCommit.current;
      } catch {
        Alert.alert("Selection wasn't confirmed",
          "Curfy couldn't verify Apple's saved app choice. Reopen the picker and try again.");
        return;
      }
    }
    if (pickerVerificationFailed.current) {
      Alert.alert("App choice not verified",
        "iOS couldn't confirm the change in Apple's picker. Reopen the picker before saving.");
      return;
    }
    let confirmedPickerIssue: SelectionPolicyIssue | null = null;
    try {
      confirmedPickerIssue = stagedMode === localBlockMode
        ? selectionIssue(activitySelectionMetadata({ activitySelectionId: draftSelectionIdForMode(localBlockMode) }))
        : null;
    } catch (error) {
      console.warn("[Curfy] Couldn't verify saved Settings app choice", error);
      Alert.alert("Can't verify selected app",
        "iOS couldn't confirm the saved app selection. Reopen Apple's picker and try again.");
      return;
    }
    setPickerIssue(confirmedPickerIssue);
    if (confirmedPickerIssue) {
      Alert.alert("Check your app selection",
        confirmedPickerIssue === "categories-and-websites-not-supported"
          ? "Choose individual apps only. Categories and websites aren't supported."
          : confirmedPickerIssue === "choose-one-app" ? "Choose at least one individual app."
          : confirmedPickerIssue === "purchase-status-unavailable"
            ? "Curfy couldn't verify Premium ownership. Try Restore purchases above before choosing multiple apps."
            : "Free protects exactly one app. Choose one, or purchase Curfy Premium to protect multiple apps.");
      return;
    }
    const pickerEdited = stagedMode === localBlockMode &&
      selectionDraftChanged(localBlockMode);
    const protectionChanged = protectionSettingsChanged(
      { bedtime, wakeTime, blockMode, routine: protectionRoutine },
      { bedtime: localBedtime, wakeTime: localWakeTime, blockMode: localBlockMode, routine: localRoutine },
      pickerEdited
    );
    const scheduled = { bedtime, wakeTime, blockMode, routine: protectionRoutine };
    const proposed = { bedtime: localBedtime, wakeTime: localWakeTime, blockMode: localBlockMode, routine: localRoutine };
    const protectionActive = isBedtimeWindowActive(new Date(), bedtime, wakeTime);
    const authorized = getScreenTimeAccessStatus() === "authorized";
    const hasConfiguredApp = blockMode === "custom" || blockMode === "social" || blockMode === "most";
    const queueAppOnly = shouldQueueProtectedAppChange({
      saved: scheduled, draft: proposed, pickerEdited,
      insideCurrentBedtime: protectionActive, authorized, hasConfiguredApp,
    });
    if (deferredError && protectionChanged) {
      Alert.alert("Queued app change needs recovery",
        "Curfy could not verify a previous queued change. Your current protection was not changed. Reopen Settings or contact support before editing protection again.");
      return;
    }
    if (!queueAppOnly && !allowProtectionReconfiguration({
      changingProtection: protectionChanged, insideCurrentBedtime: protectionActive,
      authorized, hasConfiguredApp,
      activeException: activeExceptionExpiresAt() !== null ||
        (!!blockMode && allPremiumAppsHaveActiveExceptions(selectionIdForMode(blockMode as BlockModeId))),
    })) {
      Alert.alert("Your bedtime boundary is active",
        "Protected app choices can be scheduled without a hold. For changes to protection hours, finish the current hold or wait until this window ends. Your current apps remain shielded.");
      return;
    }
    try {
      if (protectionChanged && !queueAppOnly && readDeferredAppSelection()) {
        Alert.alert("A change is already queued",
          "Cancel the scheduled app choice before replacing the protection schedule. The current shield is unchanged.");
        return;
      }
      if (queueAppOnly) {
        if (!hasConfiguredApp || !blockMode) throw new Error("The existing protected app is unavailable.");
        const activeMode = blockMode as BlockModeId;
        // Profile fields are independent of protected-app choices. Commit
        // those without native rescheduling before writing the queued choice.
        if (localName.trim() !== userName || localMotivation.trim() !== motivation) {
          await saveSettings({
            bedtime, wakeTime, blockMode: activeMode, routine: protectionRoutine,
            userName: localName.trim(), motivation: localMotivation.trim(),
          }, false);
        }
        const record = await queueDeferredAppSelection({
          committedSelectionId: selectionIdForMode(activeMode),
          draftSelectionId: draftSelectionIdForMode(localBlockMode),
          bedtime, wakeTime,
        });
        setDeferredSelection(record);
        setDeferredError(false);
        setHasPendingAppChanges(false);
        setSaved(true);
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        Alert.alert("App changes scheduled",
          "Your current apps stay protected for the rest of this window. Your new selection will be used at the next bedtime. You do not need to hold to schedule the change.",
          [{ text: "Done", onPress: () => router.back() }]);
        return;
      }
      await saveSettings({
        bedtime: localBedtime, wakeTime: localWakeTime, blockMode: localBlockMode,
        routine: localRoutine, userName: localName.trim(), motivation: localMotivation.trim(),
      }, protectionChanged, pickerEdited ? draftSelectionIdForMode(localBlockMode) : undefined);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setSaved(true);
      if (protectionChanged) {
        // A successful native commit is the source of truth. Check the committed
        // choice only AFTER saveSettings resolves; a draft count is not proof.
        let committedCount: number | null = null;
        try { committedCount = getSelectionCount(localBlockMode); }
        catch (error) { console.warn("[Curfy] Saved app-count read unavailable", error); }
        if (committedCount !== null) {
          setAppCounts(prev => ({ ...prev, [localBlockMode]: committedCount }));
        }
        try { setSavedAppSnapshot(readProtectedAppChoices(selectionIdForMode(localBlockMode))); }
        catch { setSavedAppSnapshot(null); }
        setHasPendingAppChanges(false);
        const message = committedCount === null || committedCount < 1
          ? "Curfy saved your protection changes. Open Settings again if you need to verify the app count."
          : `Saved ${committedCount} protected app${committedCount === 1 ? "" : "s"}. Your updated selection and hours are now in Curfy's protection schedule.`;
        Alert.alert("Protection updated", message, [{ text: "Done", onPress: () => router.back() }]);
      } else {
        setTimeout(() => router.back(), 800);
      }
    } catch (error) {
      console.warn("[Curfy] Failed to save Settings", error);
      Alert.alert("Settings couldn't be fully saved",
        error instanceof Error ? error.message : "Please try saving again.");
    }
  };

  const onSave = async () => {
    if (saveInFlight.current || protectionOperationPending() || saved || deleting) return;
    saveInFlight.current = true;
    setSaving(true);
    try { await performSave(); }
    finally { saveInFlight.current = false; setSaving(false); }
  };

  const handlePickApps = (mode: BlockModeId) => {
    if (saveInFlight.current || protectionOperationPending() || deleting) return;
    try {
      // The picker edits a distinct opaque selection. Leaving Settings
      // without Save cannot change tokens used by the active iOS monitor.
      if (stagedMode !== mode) {
        const queued = readDeferredAppSelection();
        if (queued && queued.committedSelectionId === selectionIdForMode(mode)) {
          const queuedTokens = DeviceActivity.getFamilyActivitySelectionId(queued.pendingSelectionId);
          if (!queuedTokens) throw new Error("iOS cannot read your pending app choices. Cancel the queued selection and try again.");
          DeviceActivity.setFamilyActivitySelectionId({ id: draftSelectionIdForMode(mode), familyActivitySelection: queuedTokens });
        } else {
          prepareSelectionDraft(mode);
        }
        setHasPendingAppChanges(false);
      }
      pendingPickerCommit.current = null;
      pickerVerificationFailed.current = false;
      sawNativeSelectionEvent.current = false;
      pickerIsClosing.current = false;
      const draftMetadata = activitySelectionMetadata({ activitySelectionId: draftSelectionIdForMode(mode) });
      setDraftAppCount(normalizeActivitySelectionMetadata(draftMetadata)?.applicationCount ?? null);
      setPickerIssue(selectionIssue(draftMetadata));
      setStagedMode(mode);
      setLocalBlockMode(mode);
      setPickerMode(mode);
    } catch (error) {
      Alert.alert("Couldn't open app picker",
        error instanceof Error ? error.message : "Please try again.");
    }
  };

  const applySelectionMetadata = (mode: BlockModeId, metadata: ActivitySelectionMetadata) => {
    // Picker events describe only a draft; the committed count must stay intact.
    const counts = normalizeActivitySelectionMetadata(metadata);
    setDraftAppCount(counts?.applicationCount ?? null);
    setPickerIssue(selectionIssue(metadata));
  };

  const handleSelectionChange = (event: NativeSyntheticEvent<ActivitySelectionMetadata>) => {
    if (!pickerMode) return;
    sawNativeSelectionEvent.current = true;
    applySelectionMetadata(pickerMode, event.nativeEvent);
  };

  const onBack = () => {
    let pending = hasPendingAppChanges;
    if (stagedMode) {
      try { pending = pending || selectionDraftChanged(stagedMode); }
      catch { pending = true; } // Do not silently discard an unverified draft.
    }
    if (!saved && pending) {
      Alert.alert("Discard app changes?",
        "Your new app selection has not been saved to Curfy protection.",
        [
          { text: "Keep editing", style: "cancel" },
          { text: "Discard draft", style: "destructive", onPress: () => router.back() },
        ]);
      return;
    }
    router.back();
  };

  const onSignOut = () => {
    if (saveInFlight.current || deleting) return;
    Alert.alert(
      "Restart setup?",
      "This restarts onboarding and ends the current protection schedule. During bedtime, complete the 120-second hold from Home first. Your saved history and online profile remain.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Restart Setup",
          style: "default",
          onPress: () => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            signOut().catch((error) => {
              Alert.alert("Couldn't restart setup",
                error instanceof Error ? error.message : "Please try again.");
            });
          },
        },
      ]
    );
  };

  const onDeleteAccount = () => {
    if (saveInFlight.current || deleting) return;
    Alert.alert(
      "Delete everything?",
      "Delete your online Curfy account and local history? If online deletion cannot be confirmed, nothing on this device will be erased. This cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete Everything",
          style: "destructive",
          onPress: () => {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
            if (deleting) return;
            setDeleting(true);
            deleteAccount()
              .catch((error) => {
                Alert.alert("Account deletion wasn't completed",
                  error instanceof Error ? error.message : "Please try again while online.");
              })
              .finally(() => setDeleting(false));
          },
        },
      ]
    );
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top", "bottom"]}>
      <StarBackground />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
      >
        <TouchableOpacity onPress={onBack} accessibilityRole="button" accessibilityLabel="Back to Curfy">
          <Text style={styles.back}>← Back</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Settings</Text>
        <PremiumSettings />
        <View style={styles.section}>
          <Text style={styles.label}>PROTECTED APPS</Text>
          <Text style={styles.tierStatus}>
            {entitlement === "owned" ? "PREMIUM ACTIVE · MULTIPLE APPS" :
              entitlement === "free" ? "FREE · ONE APP" : "PREMIUM STATUS UNAVAILABLE"}
          </Text>
          <Text style={styles.hint}>
            {entitlement === "owned"
              ? "Premium lets you choose several individual apps. Each one still requires its own 120-second hold to unlock."
              : entitlement === "free"
                ? "Free protects exactly one individual app. Get Premium above to protect multiple apps."
                : "Your saved apps are unchanged. Curfy must verify Premium before saving multiple-app changes. Use Restore purchases above if needed."}
          </Text>
          <Text style={[styles.hint, { marginTop: 9 }]}>
            To change your selection: tap Change protected apps, make your choices in Apple's picker, tap Done, then Save changes below. Changes do not take effect until Save succeeds.
          </Text>
          <Text style={[styles.hint, { marginTop: 5 }]}>
            During bedtime, you can schedule a different app selection without holding. Current apps stay protected until the window ends; new choices take effect at the next bedtime. To use a blocked app now, its own 120-second hold is still required.
          </Text>
          {deferredError && (
            <View style={styles.draftNotice}>
              <Text style={styles.draftTitle}>QUEUED CHANGE NEEDS ATTENTION</Text>
              <Text style={styles.hint}>iOS couldn't verify the queued app selection. Your current protected apps have not been changed by this Settings screen.</Text>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Clear unverified queued change"
                onPress={() => Alert.alert("Clear queued app change?",
                  "This cancels only the pending choice. Your currently protected apps and the 120-second hold remain unchanged.",
                  [{ text: "Keep it", style: "cancel" }, {
                    text: "Clear queued change", style: "destructive", onPress: () => {
                      try {
                        try { cancelDeferredAppSelection(); }
                        catch { discardInvalidDeferredAppSelection(); }
                        setDeferredSelection(null);
                        setDeferredError(false);
                        Alert.alert("Queued change cleared", "Your current protected apps are unchanged.");
                      } catch (error) {
                        Alert.alert("Couldn't clear queued change",
                          error instanceof Error ? error.message : "Please try again.");
                      }
                    },
                  }])}
              >
                <Text style={styles.savedSelection}>Clear unverified queued change</Text>
              </TouchableOpacity>
            </View>
          )}
          {deferredSelection && !deferredError && (
            <View style={styles.draftNotice}>
              <Text style={styles.draftTitle}>SCHEDULED FOR NEXT BEDTIME</Text>
              <Text style={styles.hint}>
                Your current selection remains protected through {clockLabel(wakeTime)}. The queued selection activates after this window ends, even with Curfy closed.
              </Text>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Cancel scheduled app change"
                onPress={() => {
                  try {
                    cancelDeferredAppSelection();
                    setDeferredSelection(null);
                    Alert.alert("Scheduled change cancelled", "Your current protected apps are unchanged.");
                  } catch (error) {
                    Alert.alert("Couldn't cancel the scheduled change",
                      error instanceof Error ? error.message : "Please retry.");
                  }
                }}
              >
                <Text style={styles.savedSelection}>Cancel scheduled change</Text>
              </TouchableOpacity>
            </View>
          )}
          <View style={{ gap: 8, marginTop: 12 }}>
            {BLOCK_MODE_PRESETS.filter((preset) => preset.id === (blockMode === "social" || blockMode === "most" ? blockMode : "custom")).map((preset) => {
              const isSelected = localBlockMode === preset.id;
              const savedCount = savedAppSnapshot?.count ?? (
                blockMode === "custom" || blockMode === "social" || blockMode === "most"
                  ? appCounts[blockMode] : undefined
              );
              return (
                <View key={preset.id} style={{ gap: 8 }}>
                  <Text style={styles.savedSelection} accessibilityRole="text">
                    {savedCount === undefined
                      ? "Saved app count unavailable"
                      : `Saved selection: ${savedCount} app${savedCount === 1 ? "" : "s"}`}
                  </Text>
                  {savedAppSnapshot && (blockMode === "custom" || blockMode === "social" || blockMode === "most") && (
                    <View style={styles.savedAppList}>
                      {Array.from({ length: Math.min(savedAppSnapshot.count, 8) }, (_, index) => (
                        <View key={`${savedAppSnapshot.revision}-${index}`} style={styles.savedAppRow}>
                          <CurfyAppLabel
                            selectionId={selectionIdForMode(blockMode)}
                            revision={savedAppSnapshot.revision}
                            index={index}
                            style={styles.savedAppNativeLabel}
                          />
                        </View>
                      ))}
                      {savedAppSnapshot.count > 8 && (
                        <Text style={styles.hint}>
                          And {savedAppSnapshot.count - 8} more. Open the picker to review the full selection.
                        </Text>
                      )}
                    </View>
                  )}
                  <TouchableOpacity
                    onPress={() => handlePickApps(preset.id)}
                    accessibilityRole="button"
                    accessibilityLabel="Change protected apps"
                    accessibilityHint={entitlement === "owned"
                      ? "Opens Apple's private picker to select multiple individual apps. Save changes afterward."
                      : "Opens Apple's private picker to select one app. Save changes afterward."}
                    activeOpacity={0.85}
                    style={[styles.presetCard, isSelected && styles.presetCardSelected]}
                  >
                    <View style={[styles.presetIconWrap, isSelected && styles.presetIconWrapSelected]}>
                      <Ionicons name={preset.icon} size={18} color={isSelected ? Colors.primaryCyan : Colors.textMuted} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.presetTitle}>Change protected apps</Text>
                      <Text style={styles.presetDesc}>Choose apps in Apple's private picker</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={20} color={Colors.primaryCyan} />
                  </TouchableOpacity>
                </View>
              );
            })}
          </View>

          {stagedMode === localBlockMode && hasPendingAppChanges && (
            <View style={styles.draftNotice}>
              <Text style={styles.draftTitle}>NOT SAVED YET</Text>
              <Text style={styles.hint}>
                {pickerIssue
                  ? "Your draft needs attention before it can become active. Your previously saved apps are unchanged."
                  : draftAppCount === null
                    ? "Your new selection is pending. Tap Save changes to apply it."
                    : `Draft: ${draftAppCount} app${draftAppCount === 1 ? "" : "s"}. Tap Save changes to apply. Your previously saved apps are unchanged.`}
              </Text>
            </View>
          )}

          {stagedMode && pickerIssue && (
            <View style={styles.freeLimitNotice}>
              <Text style={styles.freeLimitTitle}>
                {pickerIssue === "categories-and-websites-not-supported" ? "Select individual apps only" :
                  pickerIssue === "choose-one-app" ? "Choose at least one app" :
                  pickerIssue === "purchase-status-unavailable" ? "Verify your Premium purchase" :
                  "Free allows one app"}
              </Text>
              <Text style={styles.hint}>
                {pickerIssue === "categories-and-websites-not-supported"
                  ? "Remove categories and websites before saving."
                  : pickerIssue === "choose-one-app"
                    ? "Open the picker and select an individual app."
                    : pickerIssue === "purchase-status-unavailable"
                      ? "Use Restore purchases above before saving multiple apps."
                      : "Select only one individual app, or get Premium above to save multiple apps."}
              </Text>
            </View>
          )}

          {pickerMode && (
            <DeviceActivitySelectionSheetViewPersisted
              style={{ width: 1, height: 1, position: "absolute" }}
              familyActivitySelectionId={draftSelectionIdForMode(pickerMode)}
              includeEntireCategory={false}
              headerText={entitlement === "owned"
                ? "Premium: select multiple individual apps"
                : entitlement === "free"
                  ? "Free: select exactly one app"
                  : "Premium unverified: restore before saving multiple apps"}
              onSelectionChange={handleSelectionChange}
              onDismissRequest={() => {
                if (pickerIsClosing.current) return;
                pickerIsClosing.current = true;
                const closingMode = pickerMode;
                const commit = (async () => {
                  await waitForPersistedPickerCommit(() => sawNativeSelectionEvent.current);
                  const metadata = activitySelectionMetadata({
                    activitySelectionId: draftSelectionIdForMode(closingMode),
                  });
                  if (!metadata) {
                    throw new Error("iOS did not provide a saved app selection.");
                  }
                  applySelectionMetadata(closingMode, metadata);
                  setHasPendingAppChanges(selectionDraftChanged(closingMode));
                  const issue = selectionIssue(metadata);
                  if (issue === "categories-and-websites-not-supported") {
                    Alert.alert("Choose individual apps",
                      "Remove categories and websites before saving Curfy protection.");
                  } else if (issue === "premium-required") {
                    Alert.alert("Free protects one app",
                      "You've selected multiple apps. Choose just one or get Curfy Premium above, then save.");
                  } else if (issue === "purchase-status-unavailable") {
                    Alert.alert("Premium not verified",
                      "Use Restore purchases above to verify Premium before saving multiple apps.");
                  }
                })();
                pendingPickerCommit.current = commit;
                void commit.catch(error => {
                  pickerVerificationFailed.current = true;
                  console.warn("[Curfy] Settings picker save/metadata unavailable", error);
                  Alert.alert("Selection wasn't confirmed",
                    "Curfy couldn't verify Apple's saved app choice. Reopen the picker and try again.");
                }).finally(() => {
                  if (pendingPickerCommit.current === commit) pendingPickerCommit.current = null;
                  setPickerMode(null);
                  pickerIsClosing.current = false;
                });
              }}
            />
          )}
        </View>

        <LeaderboardSettings />

        <View style={styles.section}>
          <Text style={styles.label}>YOUR NAME</Text>
          <Text style={styles.hint}>Optional display name for your Curfy activity log</Text>
          <TextInput
            style={styles.input}
            value={localName}
            onChangeText={setLocalName}
            placeholder="Your name"
            placeholderTextColor={Colors.textGhost}
          />
        </View>

        <View style={styles.section}>
          <Text style={styles.label}>PROTECTION START</Text>
          <Text style={styles.hint}>Curfy starts shielding your selected app at this time every day.</Text>
          <View style={{ marginTop: 12 }}>
            <TimePicker value={localBedtime} onChange={value => { setLocalBedtime(value); setLocalRoutine(inferRoutineFromStart(value)); }} digitSize={48} />
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.label}>APPS AVAILABLE AGAIN</Text>
          <Text style={styles.hint}>Your app becomes available again at {clockLabel(localWakeTime)} ({cutoffDayLabel(localBedtime, localWakeTime)}).</Text>
          <View style={{ marginTop: 12 }}>
            <TimePicker value={localWakeTime} onChange={setLocalWakeTime} digitSize={48} />
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.label}>WHY ARE YOU DOING THIS?</Text>
          <Text style={styles.hint}>
            An optional reminder of why you chose this boundary.
          </Text>
          <TextInput
            style={[styles.input, styles.motivationInput]}
            value={localMotivation}
            onChangeText={setLocalMotivation}
            placeholder="e.g. I want to start the day on my terms"
            placeholderTextColor={Colors.textGhost}
            multiline
          />
        </View>

        <View style={styles.notice}>
          <Text style={styles.noticeText}>
            {localRoutine === "morning"
              ? "Morning-only mode doesn't send bedtime reminders."
              : "Curfy can remind you 10 and 2 minutes before evening protection starts, if notifications are enabled."}
          </Text>
        </View>

        <View style={styles.previewSection}>
          <TouchableOpacity
            style={styles.previewBtn}
            onPress={() => router.push("/preview-lock")}
          >
            <Text style={styles.previewBtnText}>Preview Lock Screen</Text>
          </TouchableOpacity>
          <Text style={styles.previewHint}>
            Preview only — no apps will unlock, even after the full
            120-second hold. Use Exit to return to Settings.
          </Text>
        </View>

        {__DEV__ && (
          <View style={styles.devSection}>
            <View style={styles.devRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>DISABLE AUTO-LOCK</Text>
                <Text style={styles.hint}>
                  Dev builds only — stops the real bedtime window from
                  locking you out while you test other screens. Use
                  "Preview Lock Screen" above to still see the lock UI.
                </Text>
              </View>
              <Switch
                value={devSkipLock}
                onValueChange={setDevSkipLock}
                trackColor={{ false: Colors.border, true: Colors.primaryCyan }}
                thumbColor={Colors.textPrimary}
              />
            </View>
          </View>
        )}

        <TouchableOpacity
          style={[styles.saveBtn, saved && styles.saveBtnSaved]}
          onPress={onSave}
          disabled={saved || saving || deleting}
        >
          <Text style={styles.saveBtnText}>
            {saved ? "Saved" : saving ? "Saving..." : "Save changes"}
          </Text>
        </TouchableOpacity>

        <View style={styles.accountSection}>
          <TouchableOpacity style={styles.signOutBtn} accessibilityRole="link" onPress={() => void openPublicPage(CURFY_SUPPORT_URL)}>
            <Text style={styles.signOutText}>Help & Support</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.signOutBtn} accessibilityRole="link" onPress={() => void openPublicPage(CURFY_PRIVACY_URL)}>
            <Text style={styles.signOutText}>Privacy Policy</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.signOutBtn} onPress={onSignOut} disabled={deleting || saving}>
            <Text style={styles.signOutText}>Restart Setup</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.deleteLink} onPress={onDeleteAccount} disabled={deleting || saving}>
            <Text style={styles.deleteLinkText}>{deleting ? "Deleting Account..." : "Delete Account"}</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  scroll: { flex: 1 },
  body: { paddingHorizontal: 24, paddingTop: 8, paddingBottom: 40, gap: 28 },
  back: { color: Colors.primaryCyan, fontSize: 15, fontFamily: Fonts.medium },
  title: { color: Colors.textPrimary, fontSize: 28, fontFamily: Fonts.bold },
  section: { gap: 2 },
  label: {
    color: Colors.textMuted,
    fontSize: 12,
    fontFamily: Fonts.medium,
    letterSpacing: 1,
    textTransform: "uppercase",
  },
  hint: { color: Colors.textGhost, fontSize: 12, fontFamily: Fonts.regular },
  input: {
    marginTop: 10,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 14,
    padding: 18,
    fontSize: 18,
    fontFamily: Fonts.medium,
    color: Colors.textPrimary,
  },
  motivationInput: {
    fontSize: 15,
    minHeight: 60,
    textAlignVertical: "top",
  },
  presetCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Layout.cardRadius,
    padding: 12,
  },
  presetCardSelected: { borderColor: Colors.primaryCyan },
  tierStatus: {
    color: Colors.primaryCyan, fontFamily: Fonts.semiBold, fontSize: 13,
    letterSpacing: 0.5, marginTop: 8, marginBottom: 7,
  },
  savedSelection: { color: Colors.textPrimary, fontFamily: Fonts.semiBold, fontSize: 14 },
  savedAppList: { gap: 5, marginBottom: 4 },
  savedAppRow: {
    backgroundColor: Colors.surface, borderRadius: 9, borderWidth: 1,
    borderColor: Colors.border, paddingHorizontal: 12, paddingVertical: 6,
  },
  savedAppNativeLabel: { height: 30, width: "100%" },
  draftNotice: {
    marginTop: 12, borderRadius: 12, padding: 12, gap: 6,
    borderWidth: 1, borderColor: Colors.primaryCyan,
    backgroundColor: "rgba(0,215,241,0.06)",
  },
  draftTitle: { color: Colors.primaryCyan, fontFamily: Fonts.semiBold, fontSize: 12, letterSpacing: 1 },
  freeLimitNotice: {
    marginTop: 12, borderRadius: 12, padding: 12, gap: 6,
    borderWidth: 1, borderColor: Colors.warningAmber,
    backgroundColor: "rgba(255,178,74,0.07)",
  },
  freeLimitTitle: {
    fontFamily: Fonts.semiBold, color: Colors.warningAmber, fontSize: 14,
  },
  presetIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: Colors.background,
    alignItems: "center",
    justifyContent: "center",
  },
  presetIconWrapSelected: { backgroundColor: "rgba(0,229,255,0.1)" },
  presetTitle: { color: Colors.textPrimary, fontSize: 14, fontFamily: Fonts.semiBold, marginBottom: 1 },
  presetDesc: { color: Colors.textMuted, fontSize: 12, fontFamily: Fonts.regular },
  notice: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    padding: 16,
  },
  noticeText: { color: Colors.textMuted, fontSize: 13, fontFamily: Fonts.regular, lineHeight: 19 },
  previewSection: { gap: 8 },
  previewBtn: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: "center",
  },
  previewBtnText: { color: Colors.primaryCyan, fontSize: 15, fontFamily: Fonts.semiBold },
  previewHint: {
    color: Colors.textGhost,
    fontSize: 12,
    fontFamily: Fonts.regular,
    lineHeight: 17,
  },
  devSection: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.warningAmber,
    borderRadius: 14,
    padding: 16,
  },
  devRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  saveBtn: {
    backgroundColor: Colors.primaryCyan,
    borderRadius: 14,
    paddingVertical: 18,
    alignItems: "center",
  },
  saveBtnSaved: { backgroundColor: Colors.successGreen },
  saveBtnText: { color: "#000814", fontSize: 16, fontFamily: Fonts.bold },
  accountSection: { gap: 12 },
  signOutBtn: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: "center",
  },
  signOutText: { color: Colors.textPrimary, fontSize: 15, fontFamily: Fonts.semiBold },
  deleteLink: {
    alignItems: "center",
    paddingVertical: 4,
  },
  deleteLinkText: {
    color: Colors.textGhost,
    fontSize: 12,
    fontFamily: Fonts.regular,
  },
});
