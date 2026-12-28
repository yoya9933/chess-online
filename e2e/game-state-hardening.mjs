import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { roomId, startHarness } from './harness.mjs';

const { server, request, postRoom, getRoom } = await startHarness();
const clock = (token, room, body) => body
  ? request('/api/clock', { method: 'POST', token, body: { roomId: room, ...body } })
  : request(`/api/clock?room=${encodeURIComponent(room)}`, { token });
const adjudicate = (token, room, action, extra = {}) => request('/api/adjudication', {
  method: 'POST', token, body: { roomId: room, action, ...extra },
});
const join = (token, room, name, preferredColor) => postRoom(token, {
  action: 'join', roomId: room, name, preferredColor, gameVariant: 'standard',
});
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function twoPlayerRoom(prefix) {
  const room = roomId(prefix);
  const red = randomUUID();
  const black = randomUUID();
  await join(red, room, `${prefix} Red`, 'red');
  await join(black, room, `${prefix} Black`, 'black');
  return { room, red, black };
}

async function redPawnMove(red, room) {
  const before = await getRoom(red, room);
  return postRoom(red, {
    action: 'move',
    roomId: room,
    revision: before.revision,
    state: { lastAction: { from: { x: 0, y: 6 }, to: { x: 0, y: 5 } } },
  });
}

try {
  console.log('[hardening] undo + clock keeps elapsed time and resumes the restored side');
  {
    const { room, red, black } = await twoPlayerRoom('U');
    await clock(red, room, { action: 'configure', initialMs: 60_000, incrementMs: 0 });
    const moved = await redPawnMove(red, room);
    assert.equal(moved.state.clock.active, 'black');
    await sleep(25);
    const beforeUndo = await clock(black, room);
    const pending = await postRoom(black, { action: 'request-undo', roomId: room, revision: moved.revision });
    await sleep(25);
    const undone = await postRoom(red, { action: 'respond-undo', roomId: room, revision: pending.revision, accept: true });
    assert.equal(undone.state.turn, 'red');
    assert.equal(undone.state.clock.configured, true);
    assert.equal(undone.state.clock.active, 'red');
    assert.ok(undone.state.clock.redMs <= beforeUndo.clock.redMs);
    assert.ok(undone.state.clock.blackMs <= beforeUndo.clock.blackMs, 'undo must not refund waiting time');

    await request('/api/clock', { method: 'POST', token: red, expected: 409,
      body: { roomId: room, action: 'configure', initialMs: 600_000 } });

    console.log('[hardening] repeated undo cannot go before the opening position');
    await postRoom(red, { action: 'request-undo', roomId: room, revision: undone.revision }, 409);

    console.log('[hardening] reconnect by player token can continue an undo flow');
    const again = await redPawnMove(red, room);
    await postRoom(black, { action: 'request-undo', roomId: room, revision: again.revision });
    const reconnected = await getRoom(black, room);
    assert.equal(reconnected.color, 'black');
    const secondUndo = await postRoom(red, { action: 'respond-undo', roomId: room, revision: reconnected.revision, accept: true });
    assert.equal(secondUndo.state.turn, 'red');
    assert.equal(secondUndo.state.clock.active, 'red');
  }

  console.log('[hardening] consent, rejection, stale replies and final results');
  {
    const { room, red, black } = await twoPlayerRoom('B');
    const moved = await redPawnMove(red, room);
    const ask = (revision, expected) => postRoom(red, { action: 'request-undo', roomId: room, revision }, expected);
    const reply = (token, revision, accept, expected) => postRoom(token, {
      action: 'respond-undo', roomId: room, revision, accept,
    }, expected);
    const pending = await ask(moved.revision);
    await ask(pending.revision, 409);
    await reply(red, pending.revision, true, 403);
    await reply(randomUUID(), pending.revision, true, 403);
    await reply(black, pending.revision, 'false', 400);
    const refused = await reply(black, pending.revision, false);
    assert.deepEqual(refused.state, moved.state);
    assert.equal(refused.undoRequestedBy, null);
    const second = await ask(refused.revision);
    await reply(black, pending.revision, true, 409);
    const continued = await postRoom(black, { action: 'move', roomId: room, revision: second.revision,
      from: { x: 0, y: 3 }, to: { x: 0, y: 4 } });
    assert.equal(continued.undoRequestedBy, null);
    await reply(black, second.revision, true, 409);
    await ask(continued.revision);
    await adjudicate(black, room, 'resign');
    const ended = await getRoom(red, room);
    assert.equal(ended.undoRequestedBy, null);
    await ask(ended.revision, 409);
    await reply(black, ended.revision, true, 409);
    assert.equal((await getRoom(red, room)).state.result.type, 'resign');
  }

  console.log('[hardening] undo removes only the withdrawn occurrence from repetition adjudication');
  for (const checking of [false, true]) {
    const { room, red, black } = await twoPlayerRoom('P');
    const cycle = checking
      ? [[3,2,4,2],[4,0,3,0],[4,2,3,2],[3,0,4,0]]
      : [[1,9,2,7],[1,0,2,2],[2,7,1,9],[2,2,1,0]];
    let current = await getRoom(red, room);
    if (checking) {
      const board = Array.from({ length: 10 }, () => Array(9).fill(null));
      board[0][4] = { c: 'black', t: 'K' };
      board[9][5] = { c: 'red', t: 'K' };
      board[2][3] = { c: 'red', t: 'R' };
      current = await postRoom(red, { action: 'custom-setup', roomId: room, state: { board, turn: 'red' } });
    }
    async function step(i) {
      const [x,y,u,v] = cycle[i % 4];
      current = await postRoom(i % 2 ? black : red, { action: 'move', roomId: room, revision: current.revision,
        from: { x,y }, to: { x:u,y:v } });
    }
    for (let i = 0; i < 5; i++) await step(i);
    const pending = await postRoom(red, { action: 'request-undo', roomId: room, revision: current.revision });
    current = await postRoom(black, { action: 'respond-undo', roomId: room, revision: pending.revision, accept: true });
    for (let i = 4; i < 9; i++) {
      assert.equal(current.state.winner, null);
      await step(i);
    }
    assert.equal(current.state.result.type, checking ? 'long-check' : 'repetition');
    assert.equal(current.state.winner, checking ? 'black' : 'draw');
  }

  console.log('[hardening] a different continuation after undo can deliver checkmate');
  {
    const { room, red, black } = await twoPlayerRoom('K');
    const board = Array.from({ length: 10 }, () => Array(9).fill(null));
    board[0][4] = { c: 'black', t: 'K' };
    board[9][5] = { c: 'red', t: 'K' };
    board[1][3] = board[1][8] = { c: 'red', t: 'R' };
    const setup = await postRoom(red, { action: 'custom-setup', roomId: room, state: { board, turn: 'red' } });
    const rook = (revision, fromX, x) => postRoom(red, { action: 'move', roomId: room, revision,
      from: { x: fromX, y: 1 }, to: { x, y: 1 } });
    const first = await rook(setup.revision, 3, 2);
    const pending = await postRoom(red, { action: 'request-undo', roomId: room, revision: first.revision });
    const restored = await postRoom(black, { action: 'respond-undo', roomId: room, revision: pending.revision, accept: true });
    const mate = await rook(restored.revision, 8, 4);
    assert.equal(mate.state.result.type, 'checkmate');
    await postRoom(black, { action: 'request-undo', roomId: room, revision: mate.revision }, 409);
  }

  console.log('[hardening] restart after a clocked game returns a usable fresh game');
  {
    const { room, red } = await twoPlayerRoom('R');
    await clock(red, room, { action: 'configure', initialMs: 60_000, incrementMs: 0 });
    await redPawnMove(red, room);
    const restarted = await postRoom(red, { action: 'restart', roomId: room });
    assert.equal(restarted.state.turn, 'red');
    assert.equal(restarted.state.history.length, 0);
    const reconfigured = await clock(red, room, { action: 'configure', initialMs: 60_000, incrementMs: 1000 });
    assert.equal(reconfigured.clock.configured, true);
    assert.equal(reconfigured.clock.initialMs, 60_000);
  }

  console.log('[hardening] resignation and agreed draw remain compatible with configured clocks');
  {
    const resign = await twoPlayerRoom('Q');
    await clock(resign.red, resign.room, { action: 'configure', initialMs: 60_000, incrementMs: 0 });
    await adjudicate(resign.red, resign.room, 'resign');
    const resigned = await getRoom(resign.black, resign.room);
    assert.equal(resigned.state.result.type, 'resign');
    assert.equal(resigned.state.clock.configured, true);

    const draw = await twoPlayerRoom('D');
    await clock(draw.red, draw.room, { action: 'configure', initialMs: 60_000, incrementMs: 0 });
    await adjudicate(draw.red, draw.room, 'request-draw');
    await adjudicate(draw.black, draw.room, 'respond-draw', { accept: true });
    const drawn = await getRoom(draw.red, draw.room);
    assert.equal(drawn.state.result.type, 'draw-agreed');
    assert.equal(drawn.state.clock.configured, true);
  }

  console.log('[hardening] game-state interaction scenarios passed');
} catch (error) {
  server.debug();
  throw error;
} finally {
  await server.close();
}
