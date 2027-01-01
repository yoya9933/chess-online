import { inCheck, legalMove } from './rules.js';
import { repeatedResult } from '../public/repetition.js';
import { settleRoomClock } from './clock.js';
import { cleanRoomId, databaseUnavailable, getRoom, opposite, playerColor, rememberResult, requestJson, requestToken } from './shared.js';

export { classifyRepetition, positionKey } from '../public/repetition.js';

export function adjudicateMove(state, now) {
  const { board, turn, variant } = state;
  const check = inCheck(turn, board, variant);
  let result;
  if (state.winner) {
    const king = board.flat().some(p => p?.c === turn && p.t === 'K');
    const type = !king ? 'king-capture' : check ? 'checkmate' : 'no-legal-move';
    result = { type, winner: state.winner, loser: turn };
  } else {
    result = repeatedResult(state.history, inCheck, legalMove);
  }
  if (result) {
    state.result = { finished: true, ...result, at: now };
    state.winner = result.winner || 'draw';
    state.drawRequestBy = null;
    state.history.at(-1).position.winner = state.winner;
  }
  return check;
}

export async function handleAdjudication(request, env) {
  if (!env?.DB) return databaseUnavailable();
  let body;
  try { body = await requestJson(request, env.__requestContext); } catch { return Response.json({ error: 'JSON 格式無效' }, { status: 400 }); }
  const roomId = cleanRoomId(body.roomId);
  const token = requestToken(request);
  const action = String(body.action || '');
  const room = await getRoom(env.DB, roomId);
  if (!room) return Response.json({ error: '找不到房間' }, { status: 404 });
  const color = playerColor(room, token);
  if (color === 'spectator') return Response.json({ error: '觀戰者不能裁決棋局' }, { status: 403 });
  if (body.revision !== undefined && body.revision !== room.revision) return Response.json({ error: '棋局已更新' }, { status: 409 });
  const { state, changed, timedOut } = await settleRoomClock(env.DB, room, Date.now(), env.__requestContext);
  if (timedOut && changed) return Response.json({ ok: true, roomId, revision: room.revision + 1, finished: true, timedOut });
  if (state.result?.finished || state.winner) return Response.json({ error: '棋局已結束' }, { status: 409 });

  if (action === 'resign') {
    const winner = opposite(color);
    state.winner = winner;
    state.result = { finished: true, type: 'resign', winner, loser: color, at: Date.now() };
    state.drawRequestBy = null;
  } else if (action === 'request-draw') {
    if (state.drawRequestBy) return Response.json({ error: '已有和棋請求等待回覆' }, { status: 409 });
    state.drawRequestBy = color;
  } else if (action === 'respond-draw') {
    if (!state.drawRequestBy) return Response.json({ error: '和棋請求已失效' }, { status: 409 });
    if (state.drawRequestBy === color) return Response.json({ error: '請等待對方回覆' }, { status: 403 });
    if (typeof body.accept !== 'boolean') return Response.json({ error: '請選擇同意或拒絕' }, { status: 400 });
    if (body.accept) {
      state.winner = 'draw';
      state.result = { finished: true, type: 'draw-agreed', winner: null, loser: null, at: Date.now() };
    }
    state.drawRequestBy = null;
  } else {
    return Response.json({ error: '未知裁決操作' }, { status: 400 });
  }

  const result = await env.DB.prepare(
    'UPDATE rooms SET state = ?, undo_requested_by = NULL, revision = revision + 1, updated_at = ? WHERE room_id = ? AND revision = ?'
  ).bind(JSON.stringify(state), Date.now(), roomId, room.revision).run();
  if (!result.meta?.changes) return Response.json({ error: '棋局已更新，請重新同步' }, { status: 409 });
  rememberResult(env.__requestContext, room, state);
  return Response.json({ ok: true, roomId, revision: room.revision + 1, finished: Boolean(state.result?.finished) }, {
    headers: { 'Cache-Control': 'no-store' },
  });
}
