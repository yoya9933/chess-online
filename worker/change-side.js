import { cleanRoomId, databaseUnavailable, getRoom, json, playerColor, requestJson, requestToken } from './shared.js';

import { publicRoom } from './rooms.js';

const STALE_AFTER_MS = 120_000;

export async function handleChangeSide(request, env) {
  try {
    const body = await requestJson(request, env.__requestContext);
    const roomId = cleanRoomId(body.roomId);
    const token = requestToken(request, body.token);
    const target = body.color === "black" ? "black" : "red";
    if (!roomId || !token) return json({ error: "房間資料無效" }, 400);
    if (!env?.DB) return databaseUnavailable();

    let room = await getRoom(env.DB, roomId);
    if (!room) return json({ error: "找不到房間" }, 404);

    const color = playerColor(room, token);
    if (color === "spectator") return json({ error: "觀戰者不能切換陣營" }, 403);
    if (body.revision !== undefined && body.revision !== room.revision) return json({ error: "棋局已更新" }, 409);
    if (target === color) return json({ ...publicRoom(room, token), swapped: false });

    const state = JSON.parse(room.state);
    if (state.winner || state.clock?.started || state.lastAction || (Array.isArray(state.history) && state.history.length > 1)) return json({ error: "第一手落下後不可換邊；請先重新開局" }, 409);

    const now = Date.now();
    const expectedRevision = Number(room.revision || 0);
    const targetOccupied = target === "red" ? Boolean(room.red_token) : Boolean(room.black_token);
    const targetSeen = Number(target === "red" ? room.red_seen : room.black_seen) || 0;
    const targetActive = targetOccupied && now - targetSeen <= STALE_AFTER_MS;
    let result;

    if (color === "red" && target === "black") {
      if (targetActive) {
        result = await env.DB.prepare(
          "UPDATE rooms SET red_token = black_token, red_name = black_name, red_seen = black_seen, black_token = ?, black_name = ?, black_seen = ?, revision = revision + 1, updated_at = ? WHERE room_id = ? AND revision = ? AND red_token IS ? AND black_token IS ?"
        ).bind(token, room.red_name, now, now, roomId, expectedRevision, room.red_token, room.black_token).run();
      } else {
        result = await env.DB.prepare(
          "UPDATE rooms SET red_token = NULL, red_name = NULL, red_seen = NULL, black_token = ?, black_name = ?, black_seen = ?, revision = revision + 1, updated_at = ? WHERE room_id = ? AND revision = ? AND red_token IS ? AND black_token IS ?"
        ).bind(token, room.red_name, now, now, roomId, expectedRevision, room.red_token, room.black_token).run();
      }
    } else if (color === "black" && target === "red") {
      if (targetActive) {
        result = await env.DB.prepare(
          "UPDATE rooms SET black_token = red_token, black_name = red_name, black_seen = red_seen, red_token = ?, red_name = ?, red_seen = ?, revision = revision + 1, updated_at = ? WHERE room_id = ? AND revision = ? AND red_token IS ? AND black_token IS ?"
        ).bind(token, room.black_name, now, now, roomId, expectedRevision, room.red_token, room.black_token).run();
      } else {
        result = await env.DB.prepare(
          "UPDATE rooms SET black_token = NULL, black_name = NULL, black_seen = NULL, red_token = ?, red_name = ?, red_seen = ?, revision = revision + 1, updated_at = ? WHERE room_id = ? AND revision = ? AND red_token IS ? AND black_token IS ?"
        ).bind(token, room.black_name, now, now, roomId, expectedRevision, room.red_token, room.black_token).run();
      }
    }

    if (!result?.meta?.changes) return json({ error: "房間已更新，請再試一次" }, 409);

    room = await getRoom(env.DB, roomId);
    return json({
      ...publicRoom(room, token),
      swapped: targetActive,
    });
  } catch (error) {
    console.error(error);
    return json({ error: "換邊暫時失敗" }, 500);
  }
}
