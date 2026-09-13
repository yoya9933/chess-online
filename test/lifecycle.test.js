import test from 'node:test';
import assert from 'node:assert/strict';
import { decorateRoomResponse, presenceState } from '../worker/lifecycle.js';
import { refreshHeartbeat } from '../worker/shared.js';

test('presenceState distinguishes online, temporary offline, and expired seats', () => {
  const now = 1_000_000;
  assert.equal(presenceState(now - 10_000, now), 'online');
  assert.equal(presenceState(now - 60_000, now), 'offline');
  assert.equal(presenceState(now - 130_000, now), 'expired');
  assert.equal(presenceState(null, now), 'expired');
});

test('shared heartbeat writes once per interval and only for its seat token', async () => {
  const now = 1_000_000;
  const updates = [];
  const db = { prepare: (sql) => ({ bind: (...values) => ({ run: async () => { updates.push({ sql, values }); return { meta: { changes: 1 } }; } }) }) };
  const room = { room_id: 'ABC123', red_token: 'red-token', red_seen: now - 31_000, black_token: 'black-token' };
  assert.equal(await refreshHeartbeat(db, room, 'red-token', now), true);
  assert.equal(room.red_seen, now);
  assert.equal(await refreshHeartbeat(db, room, 'red-token', now + 1_000), false);
  assert.equal(await refreshHeartbeat(db, room, 'other-token', now + 40_000), false);
  assert.equal(updates.length, 1);
});

test('GET response decoration does not write a second room heartbeat', async () => {
  const writes = [];
  const room = { room_id: 'ABC123', red_token: 'red-token', red_name: 'Red', red_seen: Date.now(), black_token: null };
  const DB = {
    prepare(sql) {
      return {
        bind() {
          return {
            first: async () => room,
            run: async () => { writes.push(sql); return { meta: { changes: 1 } }; },
          };
        },
      };
    },
  };
  const request = new Request('https://example.test/api/rooms?room=ABC123', {
    headers: { 'X-Player-Token': 'red-token' },
  });
  const response = await decorateRoomResponse(request, { DB }, Response.json({ roomId: 'ABC123' }));

  assert.equal(response.status, 200);
  assert.deepEqual(writes, []);
  assert.equal((await response.json()).players[0].color, 'red');
});
