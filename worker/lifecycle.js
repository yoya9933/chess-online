import { cleanRoomId, getRoom, refreshHeartbeat, requestJson, requestToken } from './shared.js';

const ONLINE_WINDOW_MS = 45_000;
const SEAT_TTL_MS = 120_000;
const ROOM_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function presenceState(seenAt, now = Date.now()) {
  const seen = Number(seenAt || 0);
  if (!seen || now - seen > SEAT_TTL_MS) return 'expired';
  if (now - seen > ONLINE_WINDOW_MS) return 'offline';
  return 'online';
}

async function readRequestIdentity(request, fallbackRoomId = '', requestContext) {
  const url = new URL(request.url);
  if (request.method === 'GET') {
    return {
      roomId: cleanRoomId(url.searchParams.get('room') || fallbackRoomId),
      token: requestToken(request),
    };
  }
  try {
    const body = await requestJson(request, requestContext);
    return {
      roomId: cleanRoomId(body.roomId || fallbackRoomId),
      token: requestToken(request, body.token),
    };
  } catch {
    return { roomId: cleanRoomId(fallbackRoomId), token: requestToken(request) };
  }
}

async function releaseExpiredSeats(db, room, now, preserveToken = '') {
  if (!room) return;
  const cutoff = now - SEAT_TTL_MS;

  if (room.red_token && room.red_token !== preserveToken && Number(room.red_seen || 0) < cutoff) {
    const token = room.red_token;
    const result = await db.prepare(
      'UPDATE rooms SET red_token = NULL, red_name = NULL, red_seen = NULL, revision = revision + 1, undo_requested_by = NULL WHERE room_id = ? AND red_token = ? AND COALESCE(red_seen, 0) < ? AND revision = ?',
    ).bind(room.room_id, token, cutoff, room.revision).run();
    if (result.meta?.changes) {
      room.revision++;
      room.red_token = null;
      room.red_name = null;
      room.red_seen = null;
    }
  }

  if (room.black_token && room.black_token !== preserveToken && Number(room.black_seen || 0) < cutoff) {
    const token = room.black_token;
    const result = await db.prepare(
      'UPDATE rooms SET black_token = NULL, black_name = NULL, black_seen = NULL, revision = revision + 1, undo_requested_by = NULL WHERE room_id = ? AND black_token = ? AND COALESCE(black_seen, 0) < ? AND revision = ?',
    ).bind(room.room_id, token, cutoff, room.revision).run();
    if (result.meta?.changes) {
      room.revision++;
      room.black_token = null;
      room.black_name = null;
      room.black_seen = null;
    }
  }
}

function lifecyclePlayers(room, now) {
  const list = [];
  for (const color of ['red', 'black']) {
    const token = room?.[`${color}_token`];
    if (!token) continue;
    const seen = room[`${color}_seen`];
    const status = presenceState(seen, now);
    if (status === 'expired') continue;
    list.push({
      name: room[`${color}_name`] || '棋友',
      color,
      online: status === 'online',
    });
  }
  return list;
}

export async function decorateRoomResponse(request, env, response) {
  if (!env?.DB || !response?.ok) return response;

  let data;
  try {
    data = await response.clone().json();
  } catch {
    return response;
  }

  const requestCopy = request.clone();
  const identity = await readRequestIdentity(requestCopy, data.roomId || '', env.__requestContext);
  if (!identity.roomId) return response;

  const now = Date.now();
  const room = await getRoom(env.DB, identity.roomId);
  if (!room) return response;

  // GET /api/rooms already refreshes this heartbeat in handleGet.
  if (request.method !== 'GET') await refreshHeartbeat(env.DB, room, identity.token, now);
  const beforeRelease = room.revision;
  await releaseExpiredSeats(env.DB, room, now, identity.token);
  if (room.revision !== beforeRelease && data.revision === beforeRelease) {
    data.revision = room.revision;
    data.undoRequestedBy = null;
  }

  data.players = lifecyclePlayers(room, now);
  data.lifecycle = {
    onlineWindowMs: ONLINE_WINDOW_MS,
    seatTtlMs: SEAT_TTL_MS,
  };

  const headers = new Headers(response.headers);
  headers.set('Cache-Control', 'no-store');
  headers.set('Content-Type', 'application/json; charset=utf-8');
  return new Response(JSON.stringify(data), {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export async function cleanupOldRooms(db, now = Date.now()) {
  if (!db) return null;
  const cutoff = now - ROOM_TTL_MS;
  return db.prepare(
    'DELETE FROM rooms WHERE updated_at < ? AND COALESCE(red_seen, 0) < ? AND COALESCE(black_seen, 0) < ?',
  ).bind(cutoff, cutoff, cutoff).run();
}
