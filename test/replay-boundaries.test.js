import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (name) => readFileSync(new URL(`../public/${name}`, import.meta.url), 'utf8');
const app = read('app.js');
const sandbox = read('sandbox-gomoku-architecture.js');
const analysis = read('analysis-client.js');
const record = read('record-system.js');
const loader = read('enhancements-loader.js');
const sw = read('sw.js');

test('replay entry and navigation are guarded against re-entry and invalid indexes', () => {
  assert.match(app, /recordLoaded/);
  assert.match(app, /function startReplay\(\)\{\s*const history=state\?\.history\|\|\[\];\s*if\(replayActive\|\|sandboxActive\|\|history\.length<2\)return false;/);
  assert.match(app, /jumpToReplay\(index\)\{[\s\S]*?Number\.isFinite\(numeric\)[\s\S]*?Math\.trunc\(numeric\)/);
  assert.match(app, /official\?\.winner\|\|official\?\.result\?\.finished\|\|replayActive\|\|recordLoaded/);
});

test('sandbox entry clears finished results and restores the replay origin on exit', () => {
  assert.match(sandbox, /sandboxReplaySnapshot\s*=\s*\{\s*index:\s*replayIndex,\s*liveState:\s*cloneState\(liveState\s*\|\|\s*state\),\s*revision:/);
  assert.match(sandbox, /initialSnapshot\.winner\s*=\s*null/);
  assert.match(sandbox, /delete initialSnapshot\.result/);
  assert.match(sandbox, /sandboxReplaySnapshot\s*=\s*null;[\s\S]*?replayActive\s*=\s*history\.length\s*>\s*1/);
  assert.match(sandbox, /revisionChanged[\s\S]*?liveStateChanged[\s\S]*?if \(!revisionChanged && !liveStateChanged\) liveState = cloneState\(snapshot\.liveState\)/);
  assert.match(sandbox, /replayIndex\s*=\s*Math\.max\(0,\s*Math\.min\(snapshot\.index/);
});

test('record import resets replay and sandbox state and branch failures do not toast success', () => {
  assert.match(analysis, /analysis\.annotations = cloneState\(payload\.annotations \|\| \{\}\); analysis\.branchFrom = null;/);
  assert.match(analysis, /replayActive = false; sandboxActive = false; replayIndex = 0;/);
  assert.match(analysis, /liveState = null; sandboxReplaySnapshot = null; sandboxHistory = \[\]; sandboxIndex = 0;/);
  assert.match(analysis, /recordLoaded = true/);
  assert.match(analysis, /if \(!enterSandbox\(\)\) \{ analysis\.branchFrom = null; toast\('無法進入沙盤分析'\); return; \}/);
  assert.match(analysis, /\.pgn/);
  assert.match(record, /window\.ChuheRecordParser\?\.parse/);
  assert.match(record, /legacy: true/);
});

test('variation branches only start from replay and restore the chosen ply on exit', () => {
  assert.match(analysis, /if \(!replayActive\) \{ toast\('請先進入棋譜回放並選擇起始手'\); return; \}/);
  assert.match(analysis, /analysis\.branchFrom = replayIndex; const base = replayIndex;/);
  assert.match(sandbox, /sandboxReplaySnapshot = \{[\s\S]*?index: replayIndex,[\s\S]*?liveState: cloneState\(liveState \|\| state\),[\s\S]*?revision:/);
  assert.match(sandbox, /replayIndex = Math\.max\(0, Math\.min\(snapshot\.index, Math\.max\(0, history\.length - 1\)\)\)/);
  assert.match(sandbox, /state = history\[replayIndex\]\?\.position/);
  assert.match(sandbox, /sandboxHistory = \[\];[\s\S]*?sandboxIndex = 0/);
});

function sandboxFixture({ state, liveState, stateRevision, replayActive, replayIndex }) {
  const status = { textContent: '' };
  const connection = { innerHTML: '' };
  const boardClasses = new Set();
  const board = {
    classList: {
      toggle(name, active) { if (active) boardClasses.add(name); else boardClasses.delete(name); },
      remove(name) { boardClasses.delete(name); },
    },
  };
  const control = () => ({ onclick: null });
  const elements = {
    '#board': board,
    '#connection': connection,
    '#status': status,
    '#sandbox-enter': control(),
    '#sandbox-prev': control(),
    '#sandbox-next': control(),
    '#sandbox-exit': control(),
  };
  const calls = { forceSync: 0 };
  const context = {
    window: {
      ChuheAppEvents: { on() {} },
      xiangqiPerformance: { forceSync() { calls.forceSync += 1; return Promise.resolve(); } },
    },
    document: { querySelector(selector) { return elements[selector] || null; } },
    state,
    liveState,
    stateRevision,
    replayActive,
    replayIndex,
    sandboxActive: false,
    sandboxHistory: [],
    sandboxIndex: 0,
    sandboxReplaySnapshot: null,
    localMode: false,
    myColor: 'red',
    movePending: false,
    selected: null,
    lastMove: null,
    stopAi() {},
    scheduleAiMove() {},
    enterSandbox() { return true; },
    stepSandbox() {},
    exitSandbox() { return true; },
    render() {},
    renderSandbox() {},
    renderUndo() {},
    cloneState(value) { return JSON.parse(JSON.stringify(value)); },
  };
  vm.createContext(context);
  vm.runInContext(sandbox, context, { filename: 'sandbox-gomoku-architecture.js' });
  return { context, calls };
}

function sandboxPosition(extra = {}) {
  return { board: [], turn: 'red', winner: null, lastAction: null, variant: 'standard', captures: { red: [], black: [] }, ...extra };
}

function sandboxHistory(count, prefix = '') {
  return Array.from({ length: count }, (_, index) => ({
    label: index === 0 ? `${prefix}開局` : `${prefix}${index}`,
    position: sandboxPosition(),
  }));
}

test('leaving a replay branch keeps newer live state when the online revision advances', () => {
  const history = sandboxHistory(5);
  const liveState = sandboxPosition({ history });
  const fixture = sandboxFixture({
    state: { ...sandboxPosition(), history },
    liveState,
    stateRevision: 20,
    replayActive: true,
    replayIndex: 2,
  });
  assert.equal(fixture.context.window.ChuheSandbox.enter(), true);
  assert.equal(fixture.context.sandboxReplaySnapshot.revision, 20);
  const newerHistory = sandboxHistory(7, '新');
  fixture.context.liveState = sandboxPosition({ turn: 'black', history: newerHistory });
  fixture.context.stateRevision = 21;
  assert.equal(fixture.context.window.ChuheSandbox.exit(), true);
  assert.equal(fixture.context.liveState.turn, 'black');
  assert.equal(fixture.context.liveState.history.length, 7);
  assert.equal(fixture.context.liveState.history[0].label, '新開局');
  assert.equal(fixture.context.replayActive, true);
  assert.equal(fixture.context.replayIndex, 2);
  assert.equal(fixture.context.state.history.length, 7);
  assert.equal(fixture.calls.forceSync, 1);
});

test('leaving a replay branch adopts a newer restarted live state without stale replay history', () => {
  const history = sandboxHistory(4);
  const fixture = sandboxFixture({
    state: { ...sandboxPosition(), history },
    liveState: sandboxPosition({ history }),
    stateRevision: 30,
    replayActive: true,
    replayIndex: 3,
  });
  assert.equal(fixture.context.window.ChuheSandbox.enter(), true);
  fixture.context.liveState = sandboxPosition();
  fixture.context.liveState.history = [];
  fixture.context.stateRevision = 31;
  assert.equal(fixture.context.window.ChuheSandbox.exit(), true);
  assert.equal(fixture.context.liveState.history.length, 0);
  assert.equal(fixture.context.replayActive, false);
  assert.equal(fixture.context.replayIndex, 0);
  assert.equal(fixture.context.state.turn, 'red');
  assert.equal(fixture.context.state.history?.length || 0, 0);
  assert.equal(fixture.calls.forceSync, 1);
});

test('record parser is loaded before the codec and precached by the service worker', () => {
  const parserAt = loader.indexOf("'record-parser.js'");
  const codecAt = loader.indexOf("'record-system.js'");
  assert.ok(parserAt > 0 && codecAt > parserAt);
  assert.match(sw, /'\/record-parser\.js'/);
});
