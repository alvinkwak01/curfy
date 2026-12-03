const assert = require("node:assert/strict");
const { test } = require("node:test");
const { readFileSync } = require("node:fs");
const ts = require("typescript");
const cutoff = new Date("2026-12-04T06:00:00.000Z");
const night = new Date("2026-12-03T23:00:00.000Z");
const morning = new Date("2026-12-04T07:00:00.000Z");

function fixture({ owned = true, monitor = true, authorized = true } = {}) {
  const disk = new Map();
  const initialTokens = "app-A";
  disk.set("familyActivitySelectionIds", {
    "curfy-block-custom": initialTokens,
    "curfy-draft-custom": "app-B",
  });
  disk.set("curfy-scheduled-selection-id", "curfy-block-custom");
  let currentMonitor = monitor;
  let savedMutation = 0;
  const native = {
    userDefaultsGet: key => disk.get(key),
    userDefaultsSet: (key, value) => { disk.set(key, value); },
    userDefaultsRemove: key => disk.delete(key),
    getActivities: () => currentMonitor ? ["curfy-bedtime"] : [],
    getFamilyActivitySelectionId: id => disk.get("familyActivitySelectionIds")?.[id],
    setFamilyActivitySelectionId: ({ id, familyActivitySelection }) => {
      savedMutation++;
      disk.set("familyActivitySelectionIds", {
        ...disk.get("familyActivitySelectionIds"),
        [id]: familyActivitySelection,
      });
    },
    activitySelectionMetadata: ({ activitySelectionId }) => {
      const raw = disk.get("familyActivitySelectionIds")?.[activitySelectionId] || "";
      return { applicationCount: raw ? raw.split(",").length : 0,
        categoryCount: 0, webDomainCount: 0, includeEntireCategory: false };
    },
  };
  const mocks = {
    "react-native-device-activity": native,
    "./bedtimeWindow": { currentBedtimeWindow: date => date.getTime() < cutoff.getTime()
      ? { start: new Date("2026-12-03T22:00:00Z"), end: cutoff }
      : (date.getTime() >= new Date("2026-12-04T22:00:00Z").getTime()
        ? { start: new Date("2026-12-04T22:00:00Z"), end: new Date("2026-12-05T06:00:00Z") } : null) },
    "./premiumPolicy": {
      normalizeActivitySelectionMetadata: x => x,
      selectionIssueForEntitlement: (x, tier) => !x || x.applicationCount < 1 ||
        x.categoryCount > 0 || x.webDomainCount > 0 ||
        (x.applicationCount > 1 && tier !== "owned") ? "invalid" : null,
    },
    "./premiumStore": { refreshPremiumEntitlement: async () => owned ? "owned" : "free" },
  };
  const js = ts.transpileModule(
    readFileSync("lib/deferredAppSelection.ts", "utf8"),
    { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, esModuleInterop: true } }
  ).outputText;
  const m = { exports: {} };
  new Function("require", "module", "exports", js)(
    name => { if (!(name in mocks)) throw Error("Unexpected import " + name); return mocks[name]; },
    m, m.exports
  );
  return {
    api: m.exports, native, disk,
    setDraft: tokens => native.setFamilyActivitySelectionId({ id: "curfy-draft-custom", familyActivitySelection: tokens }),
    committed: () => native.getFamilyActivitySelectionId("curfy-block-custom"),
    setMonitor: v => currentMonitor = v,
    get writes() { return savedMutation; },
  };
}

async function queue(f, now = night) {
  return f.api.queueDeferredAppSelection({
    committedSelectionId: "curfy-block-custom",
    draftSelectionId: "curfy-draft-custom",
    bedtime: "22:00", wakeTime: "06:00", now,
  });
}

test("during bedtime, selecting another Free app queues it without changing live native tokens", async () => {
  const f = fixture({ owned: false });
  const record = await queue(f);
  assert.equal(record.committedSelectionId, "curfy-block-custom");
  assert.equal(record.effectiveAtMs, cutoff.getTime());
  assert.equal(f.committed(), "app-A");
  assert.equal(f.api.readDeferredAppSelection().pendingSelectionId, record.pendingSelectionId);
  assert.equal(f.native.getFamilyActivitySelectionId(record.pendingSelectionId), "app-B");
  assert.equal(f.api.reconcileDeferredAppSelection("22:00","06:00",night), false);
  assert.equal(f.committed(), "app-A");
});

test("next morning activates private queued choice and clears the record, without rescheduling", async () => {
  const f = fixture({ owned: false });
  const record = await queue(f);
  assert.equal(f.api.reconcileDeferredAppSelection("22:00", "06:00", morning), true);
  assert.equal(f.committed(), "app-B");
  assert.equal(f.api.readDeferredAppSelection(), null);
  assert.equal(f.native.getFamilyActivitySelectionId(record.pendingSelectionId), undefined);
  assert.equal(f.api.reconcileDeferredAppSelection("22:00", "06:00", morning), false);
});

test("Premium multiple apps can queue without touching tonight's active selection", async () => {
  const f = fixture();
  f.setDraft("app-A,app-B,app-C");
  const record = await queue(f);
  assert.equal(f.committed(), "app-A");
  assert.equal(f.native.getFamilyActivitySelectionId(record.pendingSelectionId), "app-A,app-B,app-C");
});

test("Free cannot queue multiple apps with an unverified purchase", async () => {
  const f = fixture({ owned: false });
  f.setDraft("app-A,app-B");
  await assert.rejects(queue(f), /multiple apps require verified Curfy Premium/);
  assert.equal(f.api.readDeferredAppSelection(), null);
  assert.equal(f.committed(), "app-A");
});

test("replacing a queued change never edits the committed selection", async () => {
  const f = fixture();
  const first = await queue(f);
  f.setDraft("app-C,app-D");
  const second = await queue(f);
  assert.notEqual(first.pendingSelectionId, second.pendingSelectionId);
  assert.equal(f.api.readDeferredAppSelection().pendingSelectionId, second.pendingSelectionId);
  assert.equal(f.native.getFamilyActivitySelectionId(first.pendingSelectionId), undefined);
  assert.equal(f.committed(), "app-A");
  assert.equal(f.api.reconcileDeferredAppSelection("22:00", "06:00", morning), true);
  assert.equal(f.committed(), "app-C,app-D");
});

test("cancelled pending selection does not unlock or replace tonight's apps", async () => {
  const f = fixture();
  const pending = await queue(f);
  f.api.cancelDeferredAppSelection();
  assert.equal(f.api.readDeferredAppSelection(), null);
  assert.equal(f.native.getFamilyActivitySelectionId(pending.pendingSelectionId), undefined);
  assert.equal(f.committed(), "app-A");
});

test("missing iOS recurring monitor prevents queue and recovery without touching protection", async () => {
  const f = fixture({ monitor: false });
  await assert.rejects(queue(f), /hasn't confirmed/);
  assert.equal(f.api.readDeferredAppSelection(), null);
  f.setMonitor(true);
  await queue(f);
  f.setMonitor(false);
  await assert.rejects(async () => f.api.reconcileDeferredAppSelection("22:00","06:00",morning), /couldn't confirm/);
  assert.equal(f.committed(), "app-A");
  assert.ok(f.api.readDeferredAppSelection());
});

test("stale activity ID cannot apply a queued selection for another schedule", async () => {
  const f = fixture();
  await queue(f);
  f.disk.set("curfy-scheduled-selection-id", "curfy-block-social");
  await assert.rejects(async () => f.api.reconcileDeferredAppSelection("22:00","06:00",morning), /couldn't confirm/);
  assert.equal(f.committed(), "app-A");
});

test("corrupt queue is not silently applied, cleared or reported as valid", async () => {
  const f = fixture();
  f.disk.set(f.api.DEFERRED_SELECTION_KEY, { version: 1, pendingSelectionId: "unknown", effectiveAtMs: 0 });
  assert.throws(() => f.api.readDeferredAppSelection(), /couldn't verify/);
  assert.equal(f.committed(), "app-A");
});

test("corrupt queue can be explicitly cleared without changing current selection", () => {
  const f = fixture();
  f.disk.set(f.api.DEFERRED_SELECTION_KEY, { version: 1, pendingSelectionId: "garbled", effectiveAtMs: 0 });
  f.api.discardInvalidDeferredAppSelection();
  assert.equal(f.api.readDeferredAppSelection(), null);
  assert.equal(f.committed(), "app-A");
});

test("a valid scheduled choice cannot be accidentally erased by corrupt-data recovery", async () => {
  const f = fixture();
  const pending = await queue(f);
  assert.throws(() => f.api.discardInvalidDeferredAppSelection(), /Use Cancel scheduled change/);
  assert.equal(f.api.readDeferredAppSelection().pendingSelectionId, pending.pendingSelectionId);
  assert.equal(f.committed(), "app-A");
});

test("readback failure cannot confirm that a new selection was safely queued", async () => {
  const f = fixture();
  const originalGet = f.native.userDefaultsGet;
  f.native.userDefaultsGet = key => key === f.api.DEFERRED_SELECTION_KEY ? null : originalGet(key);
  await assert.rejects(queue(f), /couldn't confirm/);
  assert.equal(f.committed(), "app-A");
});

test("native extension has both closed-app activation points without an unlock action", () => {
  const swift = readFileSync("targets/ActivityMonitorExtension/DeviceActivityMonitorExtension.swift", "utf8");
  assert.match(swift, /private func applyDeferredSelectionIfDue\(\)/);
  assert.match(swift, /effectiveAtMs > requestedAtMs/);
  assert.match(swift, /setFamilyActivitySelectionById\(id: committedId, activitySelection: pending\)/);
  assert.match(swift, /saved\.applicationTokens == pending\.applicationTokens/);
  const start = swift.slice(swift.indexOf("override func intervalDidStart"),swift.indexOf("override func intervalDidEnd"));
  const end = swift.slice(swift.indexOf("override func intervalDidEnd"),swift.indexOf("func executeActionsForEvent"));
  assert.match(start, /applyDeferredSelectionIfDue\(\)/);
  assert.ok(start.indexOf("applyDeferredSelectionIfDue()") < start.indexOf("self.executeActionsForEvent("),
    "A delayed next start must load the queued tokens before blocking");
  assert.match(end, /applyDeferredSelectionIfDue\(\)/);
  assert.ok(end.indexOf("applyDeferredSelectionIfDue()") > end.indexOf("self.executeActionsForEvent("),
    "Old app shields must be released before replacing the committed token set");
});
