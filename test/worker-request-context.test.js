import test from 'node:test';
import assert from 'node:assert/strict';
import { beforeRoomMutationClock, afterRoomMutationClock } from '../worker/clock.js';
import { afterRoomMutation } from '../worker/adjudication.js';
import { decorateRoomResponse } from '../worker/lifecycle.js';
import { handlePost } from '../worker/rooms.js';

test('standard move pipeline shares its POST body and room snapshot across stages', async () => {
  const token = 'a'.repeat(36);
  const state = {
    board: Array.from({ length: 10 }, () => Array(9).fill(null)),
    turn: 'red', winner: null, history: [], variant: 'standard',
    captures: { red: [], black: [] },
  };
  state.board[9][3] = { t: 'K', c: 'red' };
  state.board[0][5] = { t: 'K', c: 'black' };
  state.board[6][0] = { t: 'P', c: 'red' };
  const room = {
    room_id: 'ABC123', state: JSON.stringify(state), revision: 0,
    red_token: token, red_name: 'Red', red_seen: Date.now(),
    black_token: null, black_name: null, black_seen: null,
    undo_requested_by: null,
  };
  let roomReads = 0;
  const DB = {
    prepare(sql) {
      let values = [];
      return {
        bind(...bound) { values = bound; return this; },
        async first() { roomReads += 1; return structuredClone(room); },
        async all() { return { results: [] }; },
        async run() {
          if (sql.includes('UPDATE rooms SET previous_state = state')) {
            room.previous_state = room.state;
            room.state = values[0];
            room.undo_requested_by = null;
            room.revision += 1;
            room.updated_at = values[1];
          }
          return { meta: { changes: 1 } };
        },
      };
    },
  };
  const env = { DB, __requestContext: {} };
  const request = new Request('https://example.test/api/rooms', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Player-Token': token },
    body: JSON.stringify({
      action: 'move', roomId: 'ABC123', revision: 0,
      from: { y: 6, x: 0 }, to: { y: 5, x: 0 },
      state: { lastAction: { from: { y: 6, x: 0 }, to: { y: 5, x: 0 } } },
    }),
  });

  const clockContext = await beforeRoomMutationClock(request, env);
  assert.equal(roomReads, 1);
  const handled = await handlePost(request, env);
  const decorated = await decorateRoomResponse(request, env, handled);
  const data = await decorated.json();
  assert.equal(data.revision, 1);
  assert.equal(data.state.board[5][0].t, 'P');
  assert.equal(await afterRoomMutation(request, env, data), false);
  assert.equal(await afterRoomMutationClock(request, env, data, clockContext), false);
  assert.equal(roomReads, 2, 'only the clock precheck and final lifecycle decoration read the room');
});
