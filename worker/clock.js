import { cleanRoomId, databaseUnavailable, getRoom, opposite, playerColor, rememberResult, requestJson } from './shared.js';

export function settleClockValue(clock, now = Date.now()) {
  if (!clock?.configured || !clock.started || clock.runningSince == null || !['red', 'black'].includes(clock.active)) {
    return { clock, timedOut: null };
  }
  const elapsed = Math.max(0, now - Number(clock.runningSince));
  const active = clock.active;
  const remaining = Math.max(0, Number(clock[`${active}Ms`] || 0) - elapsed);
  const next = { ...clock, [`${active}Ms`]: remaining, runningSince: Math.max(now, Number(clock.runningSince)) };
  return { clock: next, timedOut: remaining <= 0 ? active : null };
}

export function resumeClockAfterUndo(clock, restoredTurn, now = Date.now()) {
  if (!clock?.configured) return clock || null;
  const next = { ...clock };
  if (next.started && ['red', 'black'].includes(restoredTurn)) {
    // Retract only the increment awarded for the withdrawn move.
    const key = `${restoredTurn}Ms`;
    next[key] = Math.max(0, next[key] - (next.incrementMs || 0));
    next.active = restoredTurn;
    next.runningSince = now;
  }
  return next;
}

export function resetClockForRestart(clock) {
  if (!clock?.configured) return null;
  const initialMs = Math.max(60_000, Number(clock.initialMs || 0));
  const incrementMs = Math.max(0, Number(clock.incrementMs || 0));
  return {
    configured: true,
    initialMs,
    incrementMs,
    redMs: initialMs,
    blackMs: initialMs,
    started: false,
    active: 'red',
    runningSince: null,
  };
}

async function writeState(db, room, state) {
  const sql = 'UPDATE rooms SET state = ?, undo_requested_by = NULL, revision = revision + 1, updated_at = ? WHERE room_id = ? AND revision = ?';
  return db.prepare(sql).bind(JSON.stringify(state), Date.now(), room.room_id, room.revision).run();
}

export function advanceClock(state, now) {
  const clock = state.clock;
  if (!clock?.configured || state.winner) return;
  const key = `${opposite(state.turn)}Ms`;
  clock[key] += clock.incrementMs || 0;
  clock.started = true;
  clock.active = state.turn;
  clock.runningSince = now;
}

// A running clock is a projection of its anchor. Only expiry needs a write
// on reads. A move commits the projected time with the board in one revision.
export async function settleRoomClock(db, room, now, context) {
  const state = JSON.parse(room.state);
  if (state.result?.finished || state.winner || !state.clock) return { state };
  const { clock, timedOut } = settleClockValue(state.clock, now);
  state.clock = clock;
  if (!timedOut) return { state };
  state.winner = opposite(timedOut);
  state.result = { finished: true, type: 'timeout', winner: state.winner, loser: timedOut, at: now };
  state.drawRequestBy = null;
  const result = await writeState(db, room, state);
  if (result.meta?.changes) rememberResult(context, room, state);
  return { state, timedOut, changed: Boolean(result.meta?.changes) };
}

export async function handleClock(request, env) {
  if (!env?.DB) return databaseUnavailable();
  const url = new URL(request.url);
  let body = {};
  if (request.method === 'POST') {
    try { body = await requestJson(request, env.__requestContext); } catch { return Response.json({ error: 'JSON 格式無效' }, { status: 400 }); }
  }
  const roomId = cleanRoomId(request.method === 'GET' ? url.searchParams.get('room') : body.roomId);
  const token = String(request.headers.get('X-Player-Token') || '');
  let room = await getRoom(env.DB, roomId);
  if (!room) return Response.json({ error: '找不到房間' }, { status: 404 });
  const color = playerColor(room, token);
  if (color === 'spectator') return Response.json({ error: '觀戰者不能設定棋鐘' }, { status: 403 });

  if (request.method === 'POST') {
    if (body.action !== 'configure') return Response.json({ error: '未知棋鐘操作' }, { status: 400 });
    const state = JSON.parse(room.state);
    if (body.revision !== undefined && body.revision !== room.revision) return Response.json({ error: '棋局已更新' }, { status: 409 });
    if (![body.initialMs, body.incrementMs ?? 0].every(value =>
      (typeof value === 'number' || (typeof value === 'string' && value.trim())) && Number.isFinite(Number(value))
    )) return Response.json({ error: '棋鐘時間無效' }, { status: 400 });
    if (state.winner || state.result?.finished || state.clock?.started || state.lastAction || (state.history?.length || 0) > 1) return Response.json({ error: '開局後不能修改棋鐘' }, { status: 409 });
    const initialMs = Math.min(180 * 60_000, Math.max(60_000, Number(body.initialMs || 0)));
    const incrementMs = Math.min(60_000, Math.max(0, Number(body.incrementMs || 0)));
    state.clock = {
      configured: true, initialMs, incrementMs,
      redMs: initialMs, blackMs: initialMs,
      started: false, active: state.turn, runningSince: null,
    };
    const result = await writeState(env.DB, room, state);
    if (!result.meta?.changes) return Response.json({ error: '棋局已更新，請重試' }, { status: 409 });
    room = await getRoom(env.DB, roomId);
  } else {
    const settled = await settleRoomClock(env.DB, room, Date.now(), env.__requestContext);
    if (settled.timedOut) room = await getRoom(env.DB, roomId);
    else room.state = JSON.stringify(settled.state);
  }

  const state = JSON.parse(room.state);
  return Response.json({ roomId, clock: state.clock || null, result: state.result || null, revision: Number(room.revision), serverNow: Date.now() }, {
    headers: { 'Cache-Control': 'no-store' },
  });
}
