/**
 * A protected-app edit made during an active window is not an unlock.
 * Store a PRIVATE immutable copy of the opaque Apple selection; the iOS
 * DeviceActivity extension activates it after the current window ends, or
 * at the next start if an end callback was delayed.
 *
 * The current native selection, shields, schedules, earned exceptions and
 * saved settings remain untouched while the edit is queued.
 */
import * as DeviceActivity from "react-native-device-activity";
import { currentBedtimeWindow } from "./bedtimeWindow";
import { normalizeActivitySelectionMetadata, selectionIssueForEntitlement } from "./premiumPolicy";
import { refreshPremiumEntitlement } from "./premiumStore";

export const DEFERRED_SELECTION_KEY = "curfy-deferred-selection-v1";
const PENDING_SELECTION_PREFIX = "curfy-next-apps-";
const SCHEDULED_SELECTION_ID_KEY = "curfy-scheduled-selection-id";
const BEDTIME_MONITOR = "curfy-bedtime";

export type DeferredAppSelection = {
  version: 1;
  committedSelectionId: string;
  pendingSelectionId: string;
  effectiveAtMs: number;
  requestedAtMs: number;
};

const safeCommittedId = (value: string) =>
  ["curfy-block-custom", "curfy-block-social", "curfy-block-most"].includes(value);

function validateDeferred(value: unknown): DeferredAppSelection | null {
  if (value == null) return null;
  if (typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Curfy couldn't verify the queued app change. Its existing protection is unchanged.");
  }
  const record = value as Partial<DeferredAppSelection>;
  if (record.version !== 1 || typeof record.committedSelectionId !== "string" ||
      !safeCommittedId(record.committedSelectionId) ||
      typeof record.pendingSelectionId !== "string" ||
      !/^curfy-next-apps-[a-z0-9-]{8,70}$/.test(record.pendingSelectionId) ||
      typeof record.requestedAtMs !== "number" || !Number.isSafeInteger(record.requestedAtMs) ||
      typeof record.effectiveAtMs !== "number" || !Number.isSafeInteger(record.effectiveAtMs) ||
      record.effectiveAtMs <= record.requestedAtMs ||
      record.effectiveAtMs - record.requestedAtMs > 24 * 60 * 60 * 1000) {
    throw new Error("Curfy couldn't verify the queued app change. Your current protection is unchanged.");
  }
  return record as DeferredAppSelection;
}

export function readDeferredAppSelection(): DeferredAppSelection | null {
  return validateDeferred(DeviceActivity.userDefaultsGet<unknown>(DEFERRED_SELECTION_KEY));
}

function removeUnusedOpaqueSelection(id: string): void {
  // Never delete the currently committed selection; both the pending and
  // picker draft IDs live only in this app's private App Group preferences.
  if (!id.startsWith(PENDING_SELECTION_PREFIX)) return;
  const selections = DeviceActivity.userDefaultsGet<Record<string, string>>("familyActivitySelectionIds");
  if (!selections || typeof selections !== "object" || Array.isArray(selections)) return;
  const copy = { ...selections };
  delete copy[id];
  DeviceActivity.userDefaultsSet("familyActivitySelectionIds", copy);
}

/** Replaces an earlier queue, but never edits the active protected selection. */
export async function queueDeferredAppSelection({
  committedSelectionId, draftSelectionId, bedtime, wakeTime, now = new Date(),
}: {
  committedSelectionId: string; draftSelectionId: string;
  bedtime: string; wakeTime: string; now?: Date;
}): Promise<DeferredAppSelection> {
  if (!safeCommittedId(committedSelectionId) || !draftSelectionId.startsWith("curfy-draft-")) {
    throw new Error("Curfy couldn't verify the selected-app change.");
  }
  const window = currentBedtimeWindow(now, bedtime, wakeTime);
  if (!window) throw new Error("The bedtime window has ended. Reopen Settings and save your selection normally.");
  if (DeviceActivity.userDefaultsGet<string>(SCHEDULED_SELECTION_ID_KEY) !== committedSelectionId ||
      !DeviceActivity.getActivities().includes(BEDTIME_MONITOR)) {
    throw new Error("iOS hasn't confirmed the existing protection schedule. No app changes were queued.");
  }
  const source = DeviceActivity.getFamilyActivitySelectionId(draftSelectionId);
  if (!source) throw new Error("Apple's app picker did not provide a confirmed selection.");
  const metadata = DeviceActivity.activitySelectionMetadata({ activitySelectionId: draftSelectionId });
  const count = normalizeActivitySelectionMetadata(metadata)?.applicationCount ?? 0;
  const entitlement = count > 1 ? await refreshPremiumEntitlement() : "free";
  if (selectionIssueForEntitlement(metadata, entitlement)) {
    throw new Error("Select individual apps only; multiple apps require verified Curfy Premium.");
  }
  // Capture the choice under a unique immutable native identifier so later
  // editing the picker cannot silently change an already-queued selection.
  const id = PENDING_SELECTION_PREFIX + now.getTime().toString(36) + "-" + Math.random().toString(36).slice(2, 12);
  const previous = readDeferredAppSelection();
  DeviceActivity.setFamilyActivitySelectionId({ id, familyActivitySelection: source });
  if (DeviceActivity.getFamilyActivitySelectionId(id) !== source) {
    throw new Error("iOS could not confirm the queued app tokens. No active protection changed.");
  }
  const record: DeferredAppSelection = {
    version: 1, committedSelectionId, pendingSelectionId: id,
    effectiveAtMs: window.end.getTime(), requestedAtMs: now.getTime(),
  };
  DeviceActivity.userDefaultsSet(DEFERRED_SELECTION_KEY, record);
  const saved = readDeferredAppSelection();
  if (!saved || saved.pendingSelectionId !== id ||
      saved.effectiveAtMs !== record.effectiveAtMs ||
      saved.committedSelectionId !== committedSelectionId) {
    throw new Error("iOS couldn't confirm the scheduled app change. Check Settings before retrying.");
  }
  if (previous) {
    try { removeUnusedOpaqueSelection(previous.pendingSelectionId); }
    catch { /* harmless private orphan; the new record is authoritative */ }
  }
  return record;
}

export function cancelDeferredAppSelection(): void {
  const pending = readDeferredAppSelection();
  if (!pending) return;
  DeviceActivity.userDefaultsRemove(DEFERRED_SELECTION_KEY);
  if (readDeferredAppSelection() !== null) {
    throw new Error("iOS couldn't cancel your queued app selection. Try again.");
  }
  try { removeUnusedOpaqueSelection(pending.pendingSelectionId); }
  catch { /* no effect on live protection */ }
}

/** Recovery for a malformed App Group queue record. Never touches saved
 * app tokens, native shields, daily monitor, or valid pending selections.
 * The user must explicitly choose this recovery action in Settings.
 */
export function discardInvalidDeferredAppSelection(): void {
  const raw = DeviceActivity.userDefaultsGet<unknown>(DEFERRED_SELECTION_KEY);
  if (raw == null) return;
  try {
    if (readDeferredAppSelection()) {
      throw new Error("The scheduled change is valid. Use Cancel scheduled change instead.");
    }
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("The scheduled change is valid")) throw error;
    // A malformed record cannot be trusted to identify private token IDs.
    // Removing only the queue marker leaves the live saved app untouched.
  }
  DeviceActivity.userDefaultsRemove(DEFERRED_SELECTION_KEY);
  if (DeviceActivity.userDefaultsGet<unknown>(DEFERRED_SELECTION_KEY) != null) {
    throw new Error("iOS didn't clear the invalid queued change. Please retry.");
  }
}

/** Foreground recovery if the system's interval-end callback was delayed.
 * Never switch the native selection while the user is inside a bedtime window;
 * that handoff is owned by the native monitor extension at its start/end.
 */
export function reconcileDeferredAppSelection(bedtime: string, wakeTime: string, now = new Date()): boolean {
  const pending = readDeferredAppSelection();
  if (!pending || now.getTime() < pending.effectiveAtMs ||
      currentBedtimeWindow(now, bedtime, wakeTime)) return false;
  if (DeviceActivity.userDefaultsGet<string>(SCHEDULED_SELECTION_ID_KEY) !== pending.committedSelectionId ||
      !DeviceActivity.getActivities().includes(BEDTIME_MONITOR)) {
    throw new Error("Curfy couldn't confirm the daily schedule needed to activate the queued apps.");
  }
  const tokens = DeviceActivity.getFamilyActivitySelectionId(pending.pendingSelectionId);
  if (!tokens) throw new Error("iOS couldn't recover the queued app selection. Your previous choice remains in place.");
  DeviceActivity.setFamilyActivitySelectionId({ id: pending.committedSelectionId, familyActivitySelection: tokens });
  if (DeviceActivity.getFamilyActivitySelectionId(pending.committedSelectionId) !== tokens) {
    throw new Error("iOS couldn't confirm the queued selection was activated.");
  }
  DeviceActivity.userDefaultsRemove(DEFERRED_SELECTION_KEY);
  if (readDeferredAppSelection() !== null) {
    throw new Error("Curfy activated the selected apps but couldn't finish its recovery record. Reopen Settings.");
  }
  try { removeUnusedOpaqueSelection(pending.pendingSelectionId); }
  catch { /* successful selection is already committed */ }
  return true;
}
