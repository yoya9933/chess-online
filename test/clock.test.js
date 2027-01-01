import test from 'node:test';
import assert from 'node:assert/strict';
import { resetClockForRestart, resumeClockAfterUndo, settleClockValue } from '../worker/clock.js';
import { readFileSync } from 'node:fs';

const client = readFileSync(new URL('../public/clock-client.js', import.meta.url), 'utf8');
const styles = readFileSync(new URL('../public/platform-runtime.css', import.meta.url), 'utf8');

test('clock deducts elapsed time from active player', () => {
  const clock = { configured:true, started:true, active:'red', runningSince:1000, redMs:60000, blackMs:60000, incrementMs:0 };
  const result = settleClockValue(clock, 11000);
  assert.equal(result.clock.redMs, 50000);
  assert.equal(result.timedOut, null);
});

test('clock reports server-authoritative timeout', () => {
  const clock = { configured:true, started:true, active:'black', runningSince:1000, redMs:5000, blackMs:3000, incrementMs:0 };
  const result = settleClockValue(clock, 5000);
  assert.equal(result.clock.blackMs, 0);
  assert.equal(result.timedOut, 'black');
});

test('undo preserves remaining time while switching active side', () => {
  const clock = { configured:true, started:true, active:'black', runningSince:5000, redMs:51000, blackMs:43000, incrementMs:0 };
  const result = resumeClockAfterUndo(clock, 'red', 9000);
  assert.equal(result.redMs, 51000);
  assert.equal(result.blackMs, 43000);
  assert.equal(result.active, 'red');
  assert.equal(result.runningSince, 9000);
});

test('restart preserves time control but resets both players to the initial clock', () => {
  const clock = { configured:true, started:true, active:'black', runningSince:5000, initialMs:600000, redMs:520000, blackMs:411000, incrementMs:5000 };
  const result = resetClockForRestart(clock);
  assert.deepEqual(result, {
    configured: true,
    initialMs: 600000,
    incrementMs: 5000,
    redMs: 600000,
    blackMs: 600000,
    started: false,
    active: 'red',
    runningSince: null,
  });
});

test('clock UI supports presets, custom controls, low-time warning and midpoint server sync', () => {
  assert.match(client, /10 分鐘/);
  assert.match(client, /30 分鐘/);
  assert.match(client, /3 分 \+ 2 秒/);
  assert.match(client, /每步加秒/);
  assert.match(client, /sampleOffset/);
  assert.match(client, /sentAt \+ receivedAt/);
  assert.match(client, /low-time/);
  assert.match(client, /toFixed\(1\)/);
  assert.match(styles, /clock-low-time/);
});

test('zero anchor, exact deadline and backwards server samples are handled consistently', () => {
  const clock = { configured:true, started:true, active:'red', runningSince:0, redMs:1000, blackMs:7000 };
  assert.equal(settleClockValue(clock, 999).clock.redMs, 1);
  assert.equal(settleClockValue(clock, 1000).timedOut, 'red');
  const early = settleClockValue({ ...clock, runningSince: 500 }, 400);
  assert.equal(early.clock.runningSince, 500);
  assert.equal(settleClockValue(early.clock, 550).clock.redMs, 950);
});

test('client clock rounds live tenths up, ignores wall clock jumps and drops stale final results', async () => {
  const { runInNewContext } = await import('node:vm');
  let wall = 5000, monotonic = 50;
  const context = {
    window: { ChuheAppEvents: { on() {} }, addEventListener() {} },
    document: { querySelector: () => null }, setInterval() {},
    Date: { now: () => wall }, performance: { now: () => monotonic },
    myColor: 'red', playerToken: 'test', roomId: 'TEST', stateRevision: 8, localMode: false,
    state: {}, officialState: () => context.state,
    fetch: async () => Response.json({ revision: 7, result: { finished:true, winner:'black' } }),
  };
  runInNewContext(client, context);
  const clock = context.window.ChuhePlatform.clock;
  assert.equal(clock.format(1), '0:00.1');
  assert.equal(clock.format(59999), '1:00');
  assert.equal(clock.format(0), '0:00.0');
  clock.sample({ serverNow: 1000 }, 4900);
  wall += 300000;
  monotonic += 100;
  assert.equal(clock.remaining({ started:true, active:'red', redMs:1000, runningSince:1000 }, 'red'), 850);
  await clock.sync();
  assert.equal(context.state.winner, undefined);
});
