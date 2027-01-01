import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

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
  assert.match(sandbox, /sandboxReplaySnapshot\s*=\s*\{\s*index:\s*replayIndex,\s*liveState:\s*cloneState\(liveState\s*\|\|\s*state\)\s*\}/);
  assert.match(sandbox, /initialSnapshot\.winner\s*=\s*null/);
  assert.match(sandbox, /delete initialSnapshot\.result/);
  assert.match(sandbox, /sandboxReplaySnapshot\s*=\s*null;[\s\S]*?replayActive\s*=\s*history\.length\s*>\s*1/);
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
  assert.match(sandbox, /sandboxReplaySnapshot = \{ index: replayIndex, liveState: cloneState\(liveState \|\| state\) \}/);
  assert.match(sandbox, /replayIndex = Math\.max\(0, Math\.min\(snapshot\.index, Math\.max\(0, history\.length - 1\)\)\)/);
  assert.match(sandbox, /state = history\[replayIndex\]\?\.position/);
  assert.match(sandbox, /sandboxHistory = \[\];[\s\S]*?sandboxIndex = 0/);
});

test('record parser is loaded before the codec and precached by the service worker', () => {
  const parserAt = loader.indexOf("'record-parser.js'");
  const codecAt = loader.indexOf("'record-system.js'");
  assert.ok(parserAt > 0 && codecAt > parserAt);
  assert.match(sw, /'\/record-parser\.js'/);
});
