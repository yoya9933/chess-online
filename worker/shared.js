export function cleanRoomId(value) {
  return String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

export function requestToken(request, fallback = '') {
  return String(request.headers.get('X-Player-Token') || fallback || '').slice(0, 80);
}

export function playerColor(room, token) {
  if (token && token === room.red_token) return 'red';
  if (token && token === room.black_token) return 'black';
  return 'spectator';
}

export function opposite(color) {
  return color === 'red' ? 'black' : 'red';
}

export async function refreshHeartbeat(db, room, token, now = Date.now(), intervalMs = 30_000) {
  const color = token === room?.red_token ? 'red' : token === room?.black_token ? 'black' : null;
  if (!color) return false;
  const seenKey = `${color}_seen`;
  if (now - Number(room[seenKey] || 0) < intervalMs) return false;
  const result = await db.prepare(
    `UPDATE rooms SET ${seenKey} = ? WHERE room_id = ? AND ${color}_token = ? AND (${seenKey} IS NULL OR ${seenKey} < ?)`,
  ).bind(now, room.room_id, token, now - intervalMs).run();
  if (result.meta?.changes) room[seenKey] = now;
  return Boolean(result.meta?.changes);
}

export async function getRoom(db, roomId) {
  if (!roomId) return null;
  return db.prepare('SELECT * FROM rooms WHERE room_id = ?').bind(roomId).first();
}

// Keep the committed position and seats for archival even if the room restarts
// before the response middleware runs. Only the successful writer calls this.
export function rememberResult(context, room, state) {
  if (!context || !state.result?.finished) return;
  context.finishedRoom = { ...room, revision: room.revision + 1, state: JSON.stringify(state) };
}

export function requestJson(request, context) {
  if (!context) return request.clone().json();
  context.bodyPromise ||= request.clone().json();
  return context.bodyPromise;
}

export function json(data, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

export function databaseUnavailable() {
  return json({ error: 'DB binding is unavailable' }, 500);
}

export function methodNotAllowed() {
  return json({ error: '不支援的請求方式' }, 405);
}
