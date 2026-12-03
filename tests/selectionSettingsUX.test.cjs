const assert = require("node:assert/strict");
const { test } = require("node:test");
const { readFileSync } = require("node:fs");
const ts = require("typescript");
const React = require("react");
const { act, create } = require("react-test-renderer");

global.IS_REACT_ACT_ENVIRONMENT = true;

// A screen-level simulation: Apple's picker edits a DRAFT. The native
// committed selection must stay visible until Curfy's save operation succeeds.
async function fixture({ entitlement = "free", failSave = false, unavailableNative = false, insideBedtime = false, failQueue = false } = {}) {
  let committedCount = 1;
  let draftCount = 1;
  let committedRevision = 1;
  let draftRevision = 1;
  let saveCalls = 0;
  let queued = null;
  let queueCalls = 0;
  const calls = [];
  let root;

  const metadata = count => ({
    applicationCount: count,
    categoryCount: 0,
    webDomainCount: 0,
  });
  const selectionIssue = (choice, tier) => {
    if (!choice || choice.applicationCount === 0) return "choose-one-app";
    if (choice.categoryCount || choice.webDomainCount) return "categories-and-websites-not-supported";
    if (choice.applicationCount > 1 && tier !== "owned") return tier === "unknown" ? "purchase-status-unavailable" : "premium-required";
    return null;
  };

  const native = {};
  for (const name of ["View", "Text", "TouchableOpacity", "TextInput", "ScrollView", "Switch"]) native[name] = name;
  native.StyleSheet = { create: styles => styles };
  native.Alert = { alert: (title, message, buttons) => calls.push({ title, message, buttons }) };
  native.Linking = { openURL: async () => {} };

  const theme = new Proxy({}, { get: () => "#808080" });
  const mocks = {
    "react-native": native,
    "react-native-safe-area-context": { SafeAreaView: "SafeAreaView" },
    "@expo/vector-icons": { Ionicons: "Ionicons" },
    "@/components/StarBackground": { StarBackground: () => null },
    "@/components/TimePicker": { TimePicker: () => null },
    "@/components/PremiumSettings": { PremiumSettings: () => null },
    "@/components/LeaderboardConsent": { LeaderboardSettings: () => null },
    "@/modules/curfy-protected-apps": {
      CurfyAppLabel: "NativeAppLabel",
      readProtectedAppChoices: () => { if (unavailableNative) throw Error("Native selection unavailable"); return { count: committedCount, revision: "a".repeat(64) }; },
    },
    "@/context/PremiumContext": { usePremium: () => ({ entitlement }) },
    "@/context/SleepContext": { useSleep: () => ({
      saveSettings: async () => { saveCalls++; if (failSave) throw Error("iOS rejected protection update"); committedCount = draftCount; committedRevision = draftRevision; },
      bedtime: "23:00", wakeTime: "06:00", protectionRoutine: "evening",
      blockMode: "custom", userName: "", motivation: "",
      signOut: async () => {}, deleteAccount: async () => {},
      devSkipLock: false, setDevSkipLock: () => {},
    }) },
    "@/constants/theme": { Colors: theme, Fonts: theme, Layout: { cardRadius: 14 } },
    "@/lib/protectionOperation": { protectionOperationPending: () => false },
    "@/lib/publicLinks": { CURFY_PRIVACY_URL: "https://example.com/privacy", CURFY_SUPPORT_URL: "https://example.com/support" },
    "@/lib/premiumProtection": { allPremiumAppsHaveActiveExceptions: () => false },
    "@/lib/bedtimeWindow": { isBedtimeWindowActive: () => insideBedtime },
    "@/lib/deferredAppSelection": {
      readDeferredAppSelection: () => queued,
      reconcileDeferredAppSelection: () => false,
      queueDeferredAppSelection: async ({ committedSelectionId }) => {
        queueCalls++;
        if (failQueue) throw Error("iOS could not confirm the pending selection");
        queued = { version: 1, committedSelectionId,
          pendingSelectionId: "curfy-next-apps-test1234",
          effectiveAtMs: Date.now() + 60_000, requestedAtMs: Date.now() };
        return queued;
      },
      cancelDeferredAppSelection: () => { queued = null; },
    },
    "@/lib/protectionRoutine": {
      cutoffDayLabel: () => "next day", clockLabel: time => time,
      inferRoutineFromStart: () => "evening",
    },
    "@/lib/screenTime": {
      BLOCK_MODE_PRESETS: [{ id: "custom", icon: "shield-outline", title: "Chosen apps" }],
      getSelectionCount: () => { if (unavailableNative) throw Error("Native selection unavailable"); return committedCount; },
      draftSelectionIdForMode: () => "curfy-draft",
      prepareSelectionDraft: () => { draftCount = committedCount; draftRevision = committedRevision; },
      selectionDraftChanged: () => draftCount !== committedCount || draftRevision !== committedRevision,
      selectionIdForMode: () => "curfy-block-custom",
      activeExceptionExpiresAt: () => null,
      getScreenTimeAccessStatus: () => "authorized",
    },
    "@/lib/premiumPolicy": {
      normalizeActivitySelectionMetadata: value => value,
      selectionIssueForEntitlement: selectionIssue,
    },
    "@/lib/pickerSettlement": { waitForPersistedPickerCommit: async () => {} },
    "@/lib/protectionSettingsPolicy": {
      allowProtectionReconfiguration: () => true,
      shouldQueueProtectedAppChange: ({ pickerEdited, insideCurrentBedtime, saved, draft }) =>
        pickerEdited && insideCurrentBedtime && saved.bedtime === draft.bedtime &&
        saved.wakeTime === draft.wakeTime && saved.blockMode === draft.blockMode &&
        saved.routine === draft.routine,
      protectionSettingsChanged: (_before, _after, pickerEdited) => pickerEdited,
    },
    "expo-haptics": {
      notificationAsync: async () => {},
      NotificationFeedbackType: { Success: "success" },
    },
    "expo-router": {
      router: { back: () => calls.push({ title: "navigated back" }), push: () => {} },
    },
    "react-native-device-activity": {
      DeviceActivitySelectionSheetViewPersisted: "NativePicker",
      getFamilyActivitySelectionId: () => "mocked-opaque-private-tokens",
      setFamilyActivitySelectionId: () => {},
      activitySelectionMetadata: ({ activitySelectionId }) =>
        metadata(activitySelectionId === "curfy-draft" ? draftCount : committedCount),
    },
  };

  const source = readFileSync("app/settings.tsx", "utf8");
  const transpiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  const module = { exports: {} };
  new Function("require", "module", "exports", "__DEV__", "setTimeout", transpiled)(
    id => {
      if (id === "react" || id === "react/jsx-runtime") return require(id);
      if (!(id in mocks)) throw Error("Unexpected dependency: " + id);
      return mocks[id];
    },
    module,
    module.exports,
    false,
    () => {}
  );

  await act(async () => { root = create(React.createElement(module.exports.default)); });
  const node = predicate => root.root.find(predicate);
  const button = label => node(n => n.type === "TouchableOpacity" && n.props.accessibilityLabel === label);
  const text = () => JSON.stringify(root.toJSON());

  const openPicker = async () => {
    await act(async () => button("Change protected apps").props.onPress());
  };
  const changeSelection = async (count, replacement = false) => {
    draftCount = count;
    if (replacement) draftRevision++;
    await act(async () => {
      const picker = node(n => n.type === "NativePicker");
      picker.props.onSelectionChange({ nativeEvent: metadata(count) });
    });
    await act(async () => {
      node(n => n.type === "NativePicker").props.onDismissRequest();
      await Promise.resolve();
      await Promise.resolve();
    });
  };
  const save = async () => {
    const saveButton = node(n => n.type === "TouchableOpacity" &&
      n.findAll(x => x.type === "Text" && x.children.includes("Save changes")).length > 0);
    await act(async () => { await saveButton.props.onPress(); });
  };
  const close = async () => { await act(async () => root.unmount()); };

  return { openPicker, changeSelection, save, close, text, button, calls,
    savedAppLabels: () => root.root.findAll(n => n.type === "NativeAppLabel").length,
    get committedCount() { return committedCount; },
    get saveCalls() { return saveCalls; },
    get queueCalls() { return queueCalls; },
    get queued() { return queued; },
  };
}

test("free selection shows the one-app limit; a multiple-app draft never replaces saved count", async () => {
  const f = await fixture({ entitlement: "free" });
  assert.match(f.text(), /FREE · ONE APP/);
  assert.match(f.text(), /Saved selection: 1 app/);
  assert.equal(f.savedAppLabels(), 1, "One committed native app label is visible");
  await f.openPicker();
  await f.changeSelection(3);
  assert.match(f.text(), /Saved selection: 1 app/);
  assert.match(f.text(), /NOT SAVED YET/);
  assert.match(f.text(), /Free allows one app/);
  await f.save();
  assert.equal(f.saveCalls, 0, "Invalid Free draft must not reach native Settings save");
  assert.equal(f.committedCount, 1);
  assert.ok(f.calls.some(x => x.title === "Check your app selection"));
  await f.close();
});

test("Premium saves multiple chosen apps and confirms only after the native commit", async () => {
  const f = await fixture({ entitlement: "owned" });
  assert.match(f.text(), /PREMIUM ACTIVE · MULTIPLE APPS/);
  await f.openPicker();
  await f.changeSelection(3);
  assert.match(f.text(), /Saved selection: 1 app/);
  assert.match(f.text(), /Draft: 3 apps/);
  assert.equal(f.savedAppLabels(), 1, "Draft should not appear in the saved native app list");
  assert.equal(f.committedCount, 1, "Native committed selection remains intact before Save");
  await f.save();
  assert.equal(f.saveCalls, 1);
  assert.equal(f.committedCount, 3);
  assert.match(f.text(), /Saved selection: 3 apps/);
  assert.equal(f.savedAppLabels(), 3, "Committed Premium apps appear with native labels");
  const confirmed = f.calls.find(x => x.title === "Protection updated");
  assert.ok(confirmed, "Show explicit confirmation after a committed protection update");
  assert.match(confirmed.message, /Saved 3 protected apps/);
  assert.equal(f.calls.some(x => x.title === "navigated back"), false);
  confirmed.buttons[0].onPress();
  assert.equal(f.calls.at(-1).title, "navigated back");
  await f.close();
});

test("leaving Settings with unsaved app changes asks whether to discard", async () => {
  const f = await fixture({ entitlement: "owned" });
  await f.openPicker();
  await f.changeSelection(2);
  await act(async () => f.button("Back to Curfy").props.onPress());
  assert.equal(f.calls.some(x => x.title === "navigated back"), false);
  const warning = f.calls.find(x => x.title === "Discard app changes?");
  assert.ok(warning);
  assert.match(warning.message, /has not been saved/);
  await f.close();
});


test("unverified Premium never reduces existing saved apps or accepts multiple-app edits", async () => {
  const f = await fixture({ entitlement: "unknown" });
  assert.match(f.text(), /PREMIUM STATUS UNAVAILABLE/);
  await f.openPicker();
  await f.changeSelection(2);
  assert.match(f.text(), /Saved selection: 1 app/);
  assert.match(f.text(), /Verify your Premium purchase/);
  await f.save();
  assert.equal(f.saveCalls, 0, "Unverified ownership cannot commit a multi-app change");
  assert.equal(f.committedCount, 1, "Previous native selection remains intact");
  await f.close();
});


test("failed native protection save leaves the saved app unchanged and preserves draft", async () => {
  const f = await fixture({ entitlement: "owned", failSave: true });
  await f.openPicker();
  await f.changeSelection(3);
  assert.match(f.text(), /Draft: 3 apps/);
  await f.save();
  assert.equal(f.saveCalls, 1);
  assert.equal(f.committedCount, 1, "Native save failure must not count as an applied selection");
  assert.equal(f.savedAppLabels(), 1, "Show the previously committed protected app");
  assert.match(f.text(), /NOT SAVED YET/, "Let user correct and retry pending choice");
  assert.ok(f.calls.some(x => x.title === "Settings couldn't be fully saved"));
  assert.equal(f.calls.some(x => x.title === "Protection updated"), false);
  await f.close();
});


test("Settings remains accessible when native app metadata cannot be read", async () => {
  const f = await fixture({ unavailableNative: true });
  assert.match(f.text(), /FREE · ONE APP/, "The account tier remains visible");
  assert.match(f.text(), /Saved app count unavailable/, "Never invent a saved app count");
  assert.ok(f.button("Change protected apps"), "Keep the recovery path accessible");
  await f.close();
});

test("Free app replacement during bedtime queues without the 120-second hold", async () => {
  const f = await fixture({ entitlement: "free", insideBedtime: true });
  await f.openPicker();
  await f.changeSelection(1, true); // One app replaced by another opaque token.
  assert.match(f.text(), /NOT SAVED YET/);
  await f.save();
  assert.equal(f.queueCalls, 1);
  assert.equal(f.saveCalls, 0, "Queuing must not replace the existing native shield");
  assert.equal(f.committedCount, 1);
  assert.match(f.text(), /SCHEDULED FOR NEXT BEDTIME/);
  assert.ok(f.calls.some(x => x.title === "App changes scheduled"));
  await f.close();
});

test("Premium addition is queued without cancelling any existing protected app", async () => {
  const f = await fixture({ entitlement: "owned", insideBedtime: true });
  await f.openPicker();
  await f.changeSelection(2);
  await f.save();
  assert.equal(f.queueCalls, 1);
  assert.equal(f.saveCalls, 0);
  assert.equal(f.committedCount, 1);
  assert.match(f.text(), /SCHEDULED FOR NEXT BEDTIME/);
  const confirmation = f.calls.find(x => x.title === "App changes scheduled");
  assert.ok(confirmation);
  assert.match(confirmation.message, /current apps stay protected/);
  await f.close();
});

test("a failed scheduled edit never claims to change the protected apps", async () => {
  const f = await fixture({ entitlement: "owned", insideBedtime: true, failQueue: true });
  await f.openPicker();
  await f.changeSelection(3);
  await f.save();
  assert.equal(f.queueCalls, 1);
  assert.equal(f.saveCalls, 0);
  assert.equal(f.committedCount, 1);
  assert.match(f.text(), /NOT SAVED YET/);
  assert.equal(f.calls.some(x => x.title === "App changes scheduled"), false);
  assert.ok(f.calls.some(x => x.title === "Settings couldn't be fully saved"));
  await f.close();
});

test("scheduled app choice is visible and can be cancelled without a hold", async () => {
  const f = await fixture({ entitlement: "owned", insideBedtime: true });
  await f.openPicker();
  await f.changeSelection(2);
  await f.save();
  await act(async () => f.button("Cancel scheduled app change").props.onPress());
  assert.equal(f.queued, null);
  assert.equal(f.committedCount, 1);
  assert.ok(f.calls.some(x => x.title === "Scheduled change cancelled"));
  await f.close();
});
