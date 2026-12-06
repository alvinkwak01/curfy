const assert = require("node:assert/strict");
const { test } = require("node:test");
const { readFileSync } = require("node:fs");
const ts = require("typescript");
const React = require("react");
const { create, act } = require("react-test-renderer");

global.IS_REACT_ACT_ENVIRONMENT = true;

const revision = "a".repeat(64);
function fixture({ pending = [{ index: 2, revision }], enabled = true, ready = true,
                   active = true, initialAppState, initialPath = "/", consumeThrows = false } = {}) {
  const queue = [...pending];
  let appState = initialAppState ?? (active ? "active" : "background");
  let onboarded = enabled;
  let navigationReady = ready;
  let pathname = initialPath;
  let consumptionCount = 0;
  let listener = null;
  const calls = [];
  const replacements = [];
  const mocks = {
    "@/modules/curfy-protected-apps": {
      consumeCurfyShieldHandoff: () => {
        consumptionCount++;
        if (consumeThrows) throw Error("Native rejected stale shield request");
        return queue.shift() ?? null;
      },
    },
    "@/context/SleepContext": {
      useSleep: () => ({
        isLoading: false, isOnboardingComplete: onboarded, storageError: null,
      }),
    },
    "expo-router": {
      router: { push: choice => calls.push(choice), replace: choice => replacements.push(choice) },
      usePathname: () => pathname,
      useRootNavigationState: () => navigationReady ? { key: "mounted-root" } : undefined,
    },
    "react-native": {
      AppState: {
        get currentState() { return appState; },
        addEventListener: (_event, fn) => {
          listener = fn;
          return { remove: () => { listener = null; } };
        },
      },
    },
  };
  const transpiled = ts.transpileModule(
    readFileSync("components/ShieldHandoffNavigator.tsx", "utf8"),
    { compilerOptions: { target: ts.ScriptTarget.ES2020,
        module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }
  ).outputText;
  const mod = { exports: {} };
  new Function("require", "module", "exports", transpiled)(
    name => {
      if (name === "react") return React;
      if (name in mocks) return mocks[name];
      throw Error("Unexpected module: " + name);
    }, mod, mod.exports
  );
  let renderer;
  const mount = async () => {
    await act(async () => { renderer = create(React.createElement(mod.exports.ShieldHandoffNavigator)); });
  };
  const update = async () => {
    await act(async () => renderer.update(React.createElement(mod.exports.ShieldHandoffNavigator)));
  };
  const changeAppState = async next => {
    appState = next;
    await act(async () => { listener?.(next); });
  };
  const unmount = async () => { await act(async () => renderer.unmount()); };
  return {
    calls, replacements, mount, update, unmount, changeAppState,
    setPath: next => { pathname = next; },
    setOnboarded: state => { onboarded = state; },
    setNavigationReady: state => { navigationReady = state; },
    get consumptionCount() { return consumptionCount; },
  };
}

test("fresh native handoff opens the exact Premium app hold without Home picker", async () => {
  const f = fixture();
  await f.mount();
  assert.deepEqual(f.calls, [{
    pathname: "/escape",
    params: { appIndex: "2", revision },
  }]);
  assert.equal(f.consumptionCount, 1);
  await f.unmount();
});

test("Free single-app handoff goes directly to its own hold without an app picker", async () => {
  const f = fixture({ pending: [{ index: 0, revision }] });
  await f.mount();
  assert.deepEqual(f.calls[0], {
    pathname: "/escape",
    params: { appIndex: "0", revision },
  });
  await f.unmount();
});

test("background-to-active return opens another exact app and consumes only once", async () => {
  const f = fixture({ pending: [{ index: 1, revision }, { index: 4, revision }] });
  await f.mount();
  await f.changeAppState("background");
  await f.changeAppState("active");
  assert.deepEqual(f.calls.map(v => v.params.appIndex), ["1", "4"]);
  assert.equal(f.consumptionCount, 2);
  await f.update();
  assert.equal(f.calls.length, 2, "No second navigation without a fresh shield request");
  await f.unmount();
});

test("a second shield tap replaces an interrupted previous hold instead of stacking escape modals", async () => {
  const f = fixture({ initialPath: "/escape", pending: [{ index: 4, revision }] });
  await f.mount();
  assert.equal(f.calls.length, 0);
  assert.deepEqual(f.replacements, [{
    pathname: "/escape",
    params: { appIndex: "4", revision },
  }]);
  assert.equal(f.consumptionCount, 1);
  await f.unmount();
});

test("missing native marker leaves existing Home selection flow unchanged", async () => {
  const f = fixture({ pending: [] });
  await f.mount();
  assert.deepEqual(f.calls, []);
  await f.unmount();
});

test("never consume a shield request before onboarding is complete", async () => {
  const f = fixture({ enabled: false });
  await f.mount();
  assert.equal(f.consumptionCount, 0);
  f.setOnboarded(true);
  await f.update();
  assert.equal(f.calls.length, 1);
  await f.unmount();
});

test("never consume the marker before the root navigator is mounted", async () => {
  const f = fixture({ ready: false });
  await f.mount();
  assert.equal(f.consumptionCount, 0);
  f.setNavigationReady(true);
  await f.update();
  assert.equal(f.calls.length, 1);
  await f.unmount();
});

test("a failed or stale native handoff never opens an arbitrary app", async () => {
  const f = fixture({ consumeThrows: true });
  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    await f.mount();
    assert.deepEqual(f.calls, []);
    await f.unmount();
  } finally {
    console.warn = originalWarn;
  }
});

test("iOS cold launch with unknown initial AppState still reaches the exact hold", async () => {
  const f = fixture({ initialAppState: "unknown", pending: [{ index: 3, revision }] });
  await f.mount();
  assert.deepEqual(f.calls[0], {
    pathname: "/escape", params: { appIndex: "3", revision },
  });
  assert.equal(f.consumptionCount, 1);
  await f.unmount();
});

test("inactive iOS state never consumes the handoff until the app is active", async () => {
  const f = fixture({ initialAppState: "inactive" });
  await f.mount();
  assert.equal(f.consumptionCount, 0);
  await f.changeAppState("active");
  assert.equal(f.calls.length, 1);
  await f.unmount();
});

test("no automatic navigation while Curfy is still backgrounded", async () => {
  const f = fixture({ active: false });
  await f.mount();
  assert.equal(f.consumptionCount, 0);
  await f.changeAppState("active");
  assert.equal(f.calls.length, 1);
  await f.unmount();
});

test("native ShieldAction writes a private matching application handoff BEFORE asking iOS to open Curfy", () => {
  const swift = readFileSync("targets/ShieldAction/ShieldActionExtension.swift", "utf8");
  assert.match(swift, /private func prepareCurfyShieldHandoff\(_ token: ApplicationToken\?\) -> Bool/);
  assert.match(swift, /selection\.applicationTokens\.contains\(token\)/);
  assert.match(swift, /selection\.categoryTokens\.isEmpty/);
  assert.match(swift, /encoder\.outputFormatting = \[\.sortedKeys\]/);
  assert.match(swift, /SHA256\.hash\(data: Data\(saved\.utf8\)\)/);
  const action = swift.slice(swift.indexOf("if #available(iOS 26.5, *), action == .primaryButtonPressed {"));
  assert.ok(action.indexOf("prepareCurfyShieldHandoff(applicationToken)") <
    action.indexOf("completionHandler(.openParentalControlsApp)"));
  assert.doesNotMatch(action.slice(0, action.indexOf("completionHandler(.openParentalControlsApp)")),
    /unblockSelection|resetBlocks|grantBedtimeException/);
});

test("older iOS stores the precise app on Go Home, but never fakes an automatic app launch", () => {
  const action = readFileSync("targets/ShieldAction/ShieldActionExtension.swift", "utf8");
  const config = readFileSync("targets/ShieldConfiguration/ShieldConfigurationExtension.swift", "utf8");
  const flow = action.slice(action.indexOf("if action == .secondaryButtonPressed {"),
    action.indexOf("if let shieldActionConfig ="));
  assert.match(flow, /userDefaults\?\.removeObject\(forKey: curfyShieldHandoffKey\)/);
  assert.match(flow, /completionHandler\(\.close\)/);
  assert.match(flow, /_ = prepareCurfyShieldHandoff\(applicationToken\)/);
  assert.doesNotMatch(flow, /\.openParentalControlsApp/);
  assert.match(config, /primaryButtonLabel = "Open Curfy"/);
  assert.match(config, /secondaryButtonLabel = "Not now"/);
  assert.match(config, /primaryButtonLabel = "Go to Home Screen"/);
  assert.match(config, /Tap Open Curfy to start this app's 120-second hold/);
  assert.match(config, /To unlock: go Home, open Curfy, and hold for 120 seconds/);
});

test("the app actually mounts the handoff listener beside the root navigator", () => {
  const root = readFileSync("app/_layout.tsx", "utf8");
  assert.match(root, /import \{ ShieldHandoffNavigator \} from "@\/components\/ShieldHandoffNavigator"/);
  assert.match(root, /<RootLayoutNav \/>/);
  assert.match(root, /<ShieldHandoffNavigator \/>/);
});

test("iOS native read consumes once and verifies committed selection, expiry and nightly monitor", () => {
  const swift = readFileSync("modules/curfy-protected-apps/ios/CurfyProtectedAppsModule.swift", "utf8");
  assert.match(swift, /private func takeCurfyShieldHandoff\(\) throws -> \[String: Any\]\?/);
  assert.match(swift, /defaults\.removeObject\(forKey: curfyShieldHandoffKey\)/);
  assert.match(swift, /nowMs - createdAt <= curfyHandoffMaxAgeMs/);
  assert.match(swift, /curfyCurrentWindowIsActive\(defaults\)/);
  assert.match(swift, /DeviceActivityCenter\(\)\.activities\.contains\(DeviceActivityName\("curfy-bedtime"\)\)/);
  assert.match(swift, /snapshot\.revision == revision/);
  assert.match(swift, /index < snapshot\.applications\.count/);
  assert.match(swift, /Function\("consumeShieldHandoff"\)/);
  assert.doesNotMatch(swift.slice(swift.indexOf("private func takeCurfyShieldHandoff"),swift.indexOf("// Only discard unused tickets")),
    /unblockSelection|blockSelection|resetBlocks/);
});

test("native and shield extension use the same opaque sort and revision, and JS gets no application tokens", () => {
  const app = readFileSync("modules/curfy-protected-apps/ios/CurfyProtectedAppsModule.swift", "utf8");
  const shield = readFileSync("targets/ShieldAction/ShieldActionExtension.swift", "utf8");
  const api = readFileSync("modules/curfy-protected-apps/index.tsx", "utf8");
  assert.match(app, /canonicalEncoder\.outputFormatting = \[\.sortedKeys\]/);
  assert.match(shield, /encoder\.outputFormatting = \[\.sortedKeys\]/);
  assert.match(app, /SHA256\.hash\(data: Data\(saved\.utf8\)\)/);
  assert.match(shield, /SHA256\.hash\(data: Data\(saved\.utf8\)\)/);
  assert.match(api, /return \{ index: handoff\.index, revision: handoff\.revision \}/);
  assert.doesNotMatch(api, /handoff\.applicationToken|handoff\.bundleIdentifier/);
});

test("the existing hold and per-app ticket validation remain mandatory", () => {
  const escape = readFileSync("app/escape.tsx", "utf8");
  const lock = readFileSync("components/LockScreen.tsx", "utf8");
  const hold = readFileSync("components/HoldButton.tsx", "utf8");
  assert.match(escape, /<LockScreen choice=\{choice\} mode="escape"/);
  assert.match(lock, /prepareProtectedAppChoice/);
  assert.match(lock, /snapshot\.count > 1/);
  assert.match(lock, /unlockScreen\(ticketId\)/);
  assert.match(hold, /HOLD_DURATION_MS = 120000/);
});
