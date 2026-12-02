const { test } = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const React = require('react');
const { act, create } = require('react-test-renderer');

global.IS_REACT_ACT_ENVIRONMENT = true;

const A = '00000000-0000-4000-8000-000000000001';

async function fixture() {
  let raw = null;
  let failRead = false;
  let failWrite = false;
  let state;
  let root;

  const storage = {
    getItem: async () => {
      if (failRead) throw Error('disk read');
      return raw;
    },
    setItem: async (_, value) => {
      if (failWrite) throw Error('disk write');
      raw = value;
    },
  };

  function load(path) {
    const m = { exports: {} };
    const js = ts.transpileModule(fs.readFileSync(path, 'utf8'), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020,
        esModuleInterop: true,
      },
    }).outputText;

    new Function('require', 'module', 'exports', js)(
      name =>
        name === 'react'
          ? React
          : name.includes('async-storage')
            ? storage
            : load('lib/leaderboardSafety.ts'),
      m,
      m.exports
    );
    return m.exports;
  }

  const use = load('lib/useBlockedProfiles.ts').useBlockedProfiles;

  function Probe() {
    state = use();
    return null;
  }

  async function mount() {
    await act(async () => {
      root = create(React.createElement(Probe));
    });
  }

  await mount();

  return {
    get state() { return state; },
    failRead: () => { failRead = true; },
    failWrite: () => { failWrite = true; },
    recover: () => { failRead = false; failWrite = false; },
    block: async () => {
      await act(async () => { await state.block(A); });
    },
    retry: async () => {
      await act(async () => { state.retry(); });
    },
    restart: async () => {
      await act(async () => { root.unmount(); });
      await mount();
    },
    close: async () => {
      await act(async () => { root.unmount(); });
    },
  };
}

test('actual hook restores blocked profiles after unmount/restart', async () => {
  const f = await fixture();
  try {
    await f.block();
    await f.restart();
    assert.deepEqual(f.state.ids, [A]);
    assert.equal(f.state.ready, true);
  } finally {
    await f.close();
  }
});

test('actual hook fails closed on read error and retry restores the block list', async () => {
  const f = await fixture();
  try {
    await f.block();
    f.failRead();
    await f.restart();
    assert.equal(f.state.ready, false);
    assert.equal(f.state.failed, true);
    f.recover();
    await f.retry();
    assert.equal(f.state.ready, true);
    assert.deepEqual(f.state.ids, [A]);
  } finally {
    await f.close();
  }
});

test('failed save does not publish a false successful block; retry works', async () => {
  const f = await fixture();
  try {
    f.failWrite();
    await act(async () => {
      await assert.rejects(f.state.block(A), /disk write/);
    });
    assert.deepEqual(f.state.ids, []);

    f.recover();
    await f.block();
    assert.deepEqual(f.state.ids, [A]);
    await f.restart();
    assert.deepEqual(f.state.ids, [A]);
  } finally {
    await f.close();
  }
});
