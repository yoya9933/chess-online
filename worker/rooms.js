import { advanceClock, resetClockForRestart, resumeClockAfterUndo, settleRoomClock } from "./clock.js";
import { adjudicateMove, positionKey } from "./adjudication.js";
import { cloneBoard, hasLegalMove, inCheck, inside, legalMove } from "./rules.js";
import { cleanupOldRooms } from "./lifecycle.js";
import { cleanRoomId, databaseUnavailable, getRoom, json, playerColor, refreshHeartbeat, rememberResult, requestJson, requestToken } from "./shared.js";

const STALE_AFTER_MS = 120_000;

function initialState(variant = "standard") {
  const board = Array.from({ length: 10 }, () => Array(9).fill(null));
  const row = ["R", "H", "E", "A", "K", "A", "E", "H", "R"];
  row.forEach((t, x) => {
    board[0][x] = { t, c: "black" };
    board[9][x] = { t, c: "red" };
  });
  [1, 7].forEach((x) => {
    board[2][x] = { t: "C", c: "black" };
    board[7][x] = { t: "C", c: "red" };
  });
  [0, 2, 4, 6, 8].forEach((x) => {
    board[3][x] = { t: "P", c: "black" };
    board[6][x] = { t: "P", c: "red" };
  });
  if (variant === "jieqi") for (const color of ["red", "black"]) {
    const spots = [], types = [];
    for (let y = 0; y < 10; y++) for (let x = 0; x < 9; x++) {
      const piece = board[y][x];
      if (piece?.c === color && piece.t !== "K") {
        spots.push({ y, x, o: piece.t });
        types.push(piece.t);
      }
    }
    for (let i = types.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [types[i], types[j]] = [types[j], types[i]];
    }
    spots.forEach((spot, index) => {
      board[spot.y][spot.x] = { t: types[index], c: color, h: true, o: spot.o };
    });
  }
  return { board, turn: "red", winner: null, history: [], variant, captures: { red: [], black: [] } };
}

function clone(value) { return JSON.parse(JSON.stringify(value)); }
function positionSnapshot(state) {
  return {
    board: clone(state.board),
    turn: state.turn,
    winner: state.winner || null,
    lastAction: state.lastAction ? clone(state.lastAction) : null,
    variant: state.variant || "standard",
    captures: clone(state.captures || { red: [], black: [] }),
  };
}
function visibleCaptures(captures, viewer) {
  const output = { red: [], black: [] };
  for (const side of ["red", "black"]) output[side] = (captures?.[side] || []).map((item) => {
    const hidden = item.hidden !== false;
    return !hidden || viewer === side ? { ...item, hidden } : { t: "?", c: item.c, hidden: true };
  });
  return output;
}
export function privateState(state, viewer) {
  const output = clone(state);
  const maskBoard = (board) => board?.forEach((row) => row.forEach((piece) => {
    if (piece?.h) piece.t = "?";
  }));
  maskBoard(output.board);
  output.history?.forEach((entry) => maskBoard(entry.position?.board));
  output.captures = visibleCaptures(output.captures, viewer);
  output.history?.forEach((entry) => {
    if (entry.position?.captures) entry.position.captures = visibleCaptures(entry.position.captures, viewer);
  });
  return output;
}

function cleanName(value) {
  return String(value || "棋友").trim().slice(0, 16) || "棋友";
}
export function publicRoom(room, token) {
  const players = [];
  if (room.red_token) players.push({ name: room.red_name, color: "red" });
  if (room.black_token) players.push({ name: room.black_name, color: "black" });
  const color = playerColor(room, token);
  return {
    roomId: room.room_id,
    color,
    state: privateState(JSON.parse(room.state), color),
    revision: room.revision,
    serverNow: Date.now(),
    players,
    undoRequestedBy: room.undo_requested_by || null,
  };
}
export async function handleGet(request, env) {
  try {
    if (!env?.DB) return databaseUnavailable();
    const url = new URL(request.url);
    const roomId = cleanRoomId(url.searchParams.get("room"));
    const token = requestToken(request, url.searchParams.get("token"));
    if (!roomId) return json({ error: "房間代碼無效" }, 400);
    const room = await getRoom(env.DB, roomId);
    if (!room) return json({ error: "找不到房間" }, 404);
    const now = Date.now();
    const { timedOut } = await settleRoomClock(env.DB, room, now, env.__requestContext);
    if (timedOut) return json(publicRoom(await getRoom(env.DB, roomId), token));
    await refreshHeartbeat(env.DB, room, token, now);
    return json(publicRoom(room, token));
  } catch (error) {
    console.error(error);
    return json({ error: "棋局同步暫時失敗" }, 500);
  }
}

async function replaceGame(db, room, state, now) {
  const [, result] = await db.batch([
    db.prepare("DELETE FROM position_log WHERE room_id = ? AND EXISTS (SELECT 1 FROM rooms WHERE room_id = ? AND revision = ?)")
      .bind(room.room_id, room.room_id, room.revision),
    db.prepare("UPDATE rooms SET state = ?, previous_state = NULL, undo_requested_by = NULL, revision = revision + 1, updated_at = ? WHERE room_id = ? AND revision = ?")
      .bind(JSON.stringify(state), now, room.room_id, room.revision),
  ]);
  return Boolean(result.meta?.changes);
}

export async function handlePost(request, env) {
  try {
    if (!env?.DB) return databaseUnavailable();
    const body = await requestJson(request, env.__requestContext);
    const action = String(body.action || "");
    const roomId = cleanRoomId(body.roomId);
    const token = requestToken(request, body.token);
    if (!roomId || !token) return json({ error: "房間資料無效" }, 400);

    const db = env.DB;
    if (action === "join") await cleanupOldRooms(db);
    let room = await getRoom(db, roomId);
    const now = Date.now();
    let responseRoom = null;

    if (action === "join") {
      const preferredColor = body.preferredColor === "black" ? "black" : "red";
      const gameVariant = body.gameVariant === "jieqi" ? "jieqi" : "standard";
      const playerName = cleanName(body.name);
      if (!room) {
        const column = preferredColor === "red" ? "red" : "black";
        await db.prepare(
          `INSERT OR IGNORE INTO rooms
           (room_id, state, revision, ${column}_token, ${column}_name, ${column}_seen, updated_at)
           VALUES (?, ?, 0, ?, ?, ?, ?)`
        ).bind(roomId, JSON.stringify(initialState(gameVariant)), token, playerName, now, now).run();
        room = await getRoom(db, roomId);
        if (playerColor(room, token) !== "spectator") return json(publicRoom(room, token));
      }

      const redStale = room.red_token && now - Number(room.red_seen || 0) > STALE_AFTER_MS;
      const blackStale = room.black_token && now - Number(room.black_seen || 0) > STALE_AFTER_MS;
      if (token === room.red_token) {
        await db.prepare("UPDATE rooms SET red_name = ?, red_seen = ? WHERE room_id = ? AND red_token = ?")
          .bind(playerName, now, roomId, token).run();
      } else if (token === room.black_token) {
        await db.prepare("UPDATE rooms SET black_name = ?, black_seen = ? WHERE room_id = ? AND black_token = ?")
          .bind(playerName, now, roomId, token).run();
      } else if (preferredColor === "red" && (!room.red_token || redStale)) {
        const result = await db.prepare(
          "UPDATE rooms SET red_token = ?, red_name = ?, red_seen = ?, revision = revision + (red_token IS NOT NULL), undo_requested_by = NULL WHERE room_id = ? AND (red_token IS NULL OR red_seen < ?) AND black_token IS NOT ?"
        ).bind(token, playerName, now, roomId, now - STALE_AFTER_MS, token).run();
        if (!result.meta?.changes) return json({ error: "紅方席位剛被加入，請選擇黑方" }, 409);
      } else if (preferredColor === "black" && (!room.black_token || blackStale)) {
        const result = await db.prepare(
          "UPDATE rooms SET black_token = ?, black_name = ?, black_seen = ?, revision = revision + (black_token IS NOT NULL), undo_requested_by = NULL WHERE room_id = ? AND (black_token IS NULL OR black_seen < ?) AND red_token IS NOT ?"
        ).bind(token, playerName, now, roomId, now - STALE_AFTER_MS, token).run();
        if (!result.meta?.changes) return json({ error: "黑方席位剛被加入，請選擇紅方" }, 409);
      } else {
        return json({ error: preferredColor === "red" ? "紅方席位已有人，請選擇黑方" : "黑方席位已有人，請選擇紅方" }, 409);
      }
      room = await getRoom(db, roomId);
      if (playerColor(room, token) === "spectator") return json({ error: "席位已變更" }, 409);
      const settled = await settleRoomClock(db, room, Date.now(), env.__requestContext);
      if (settled.timedOut) room = await getRoom(db, roomId);
      return json(publicRoom(room, token));
    }

    if (!room) return json({ error: "找不到房間" }, 404);
    const color = playerColor(room, token);
    if (color === "spectator") return json({ error: "觀戰者不能操作棋局" }, 403);

    if ((body.revision !== undefined || action === "move") && body.revision !== room.revision) {
      return json({ error: "棋局已更新，正在重新同步" }, 409);
    }
    const { state: currentState, timedOut } = await settleRoomClock(db, room, now, env.__requestContext);
    if (timedOut) return json(publicRoom(await getRoom(db, roomId), token));

    if (action === "move") {
      if (!room.red_token || !room.black_token) return json({ error: "請等待對手加入" }, 409);
      const expectedRevision = room.revision;
      if (currentState.turn !== color || currentState.winner) {
        return json({ error: "尚未輪到你行棋" }, 409);
      }

      const submittedState = body.state;
      const start = submittedState?.lastAction?.from || body.from;
      const end = submittedState?.lastAction?.to || body.to;
      if (!inside(start) || !inside(end)) {
        return json({ error: "棋步位置無效" }, 400);
      }

      const from = { x: start.x, y: start.y }, to = { x: end.x, y: end.y };
      const moving = currentState.board?.[from.y]?.[from.x];
      const captured = currentState.board?.[to.y]?.[to.x];
      const variant = currentState.variant || "standard";
      if (!legalMove(color, from, to, currentState.board, variant)) {
        return json({ error: "不合法的棋步" }, 400);
      }

      const authoritativeBoard = cloneBoard(currentState.board);
      authoritativeBoard[to.y][to.x] = { ...moving, h: false };
      authoritativeBoard[from.y][from.x] = null;
      const nextTurn = color === "red" ? "black" : "red";
      const nextState = {
        ...currentState,
        board: authoritativeBoard,
        turn: nextTurn,
        winner: captured?.t === "K" || !hasLegalMove(nextTurn, authoritativeBoard, variant) ? color : null,
        lastAction: { from, to, capture: Boolean(captured), reveal: Boolean(moving?.h) },
        variant,
        captures: clone(currentState.captures || { red: [], black: [] }),
      };
      if (captured) nextState.captures[color].push({ t: captured.t, c: captured.c, hidden: Boolean(captured.h) });
      const oldHistory = Array.isArray(currentState.history) ? clone(currentState.history) : [];
      if (!oldHistory.length) oldHistory.push({ label: "開局", position: positionSnapshot(currentState) });
      const submittedLabel = Array.isArray(submittedState?.history) ? submittedState.history.at(-1)?.label : null;
      const text = submittedLabel || body.label;
      const label = typeof text === "string" && text ? text.slice(0, 16) : "行棋";
      nextState.history = [...oldHistory, { label, position: positionSnapshot(nextState) }];

      const givesCheck = adjudicateMove(nextState, now);
      advanceClock(nextState, now);
      // Never persist publicRoom(), which contains masked Jieqi pieces.
      const [, result] = await db.batch([
        db.prepare(`INSERT OR REPLACE INTO position_log (room_id, revision, position_key, mover, gives_check, created_at)
          SELECT room_id, revision + 1, ?, ?, ?, ? FROM rooms WHERE room_id = ? AND revision = ?`)
          .bind(positionKey(nextState), color, Number(givesCheck), now, roomId, expectedRevision),
        db.prepare(
          "UPDATE rooms SET previous_state = state, state = ?, undo_requested_by = NULL, revision = revision + 1, updated_at = ? WHERE room_id = ? AND revision = ?"
        ).bind(JSON.stringify(nextState), now, roomId, expectedRevision),
      ]);
      if (!result.meta?.changes) return json({ error: "棋局已更新，正在重新同步" }, 409);
      rememberResult(env.__requestContext, room, nextState);
      responseRoom = {
        ...room,
        previous_state: room.state,
        state: JSON.stringify(nextState),
        undo_requested_by: null,
        revision: expectedRevision + 1,
        updated_at: now,
      };
    } else if (action === "request-undo" || action === "respond-undo") {
      const current = currentState;
      if (body.revision !== room.revision) return json({ error: "棋局已更新，請確認最新棋步" }, 409);
      if (current.winner || current.result?.finished) return json({ error: "對局已結束，無法悔棋" }, 409);
      if (current.drawRequestBy) return json({ error: "請先處理和棋請求" }, 409);
      if (current.variant === "jieqi") return json({ error: "暗子揭曉後無法保密，線上揭棋不開放悔棋" }, 409);
      if (!room.red_token || !room.black_token) return json({ error: "請等待對手加入" }, 409);
      const history = current.history;
      const previous = history?.at(-2)?.position;
      if (!previous?.board || previous.winner || previous.turn === current.turn) {
        return json({ error: "沒有可撤回的棋步" }, 409);
      }

      let result;
      if (action === "request-undo") {
        if (room.undo_requested_by) return json({ error: "已有悔棋請求等待回覆" }, 409);
        result = await db.prepare(
          "UPDATE rooms SET undo_requested_by = ?, revision = revision + 1, updated_at = ? WHERE room_id = ? AND revision = ?"
        ).bind(color, now, roomId, room.revision).run();
      } else {
        if (!room.undo_requested_by) return json({ error: "悔棋請求已失效" }, 409);
        if (room.undo_requested_by === color) return json({ error: "請等待對方回覆" }, 403);
        if (typeof body.accept !== "boolean") return json({ error: "請選擇同意或拒絕" }, 400);
        if (!body.accept) {
          result = await db.prepare(
            "UPDATE rooms SET undo_requested_by = NULL, revision = revision + 1, updated_at = ? WHERE room_id = ? AND revision = ?"
          ).bind(now, roomId, room.revision).run();
        } else {
          // Only restore an authoritative, playable prefix. Request revisions are not moves.
          if (!hasLegalMove(previous.turn, previous.board, previous.variant)) {
            return json({ error: "無法回到已結束的局面" }, 409);
          }
          const restored = { ...previous, history: history.slice(0, -1) };
          if (current.clock?.configured) restored.clock = resumeClockAfterUndo(current.clock, restored.turn, now);
          // Both writes use the same revision guard in one D1 transaction.
          [, result] = await db.batch([
            db.prepare(`
              DELETE FROM position_log WHERE room_id = ?
                AND revision = (SELECT MAX(revision) FROM position_log WHERE room_id = ?)
                AND EXISTS (SELECT 1 FROM rooms WHERE room_id = ? AND revision = ?)
            `).bind(roomId, roomId, roomId, room.revision),
            db.prepare(
              "UPDATE rooms SET state = ?, previous_state = NULL, undo_requested_by = NULL, revision = revision + 1, updated_at = ? WHERE room_id = ? AND revision = ?"
            ).bind(JSON.stringify(restored), now, roomId, room.revision),
          ]);
        }
      }
      if (!result.meta?.changes) return json({ error: "棋局已更新，請確認最新棋步" }, 409);
    } else if (action === "restart") {
      const fresh = initialState(currentState.variant || "standard");
      if (currentState.clock?.configured) fresh.clock = resetClockForRestart(currentState.clock);
      if (!await replaceGame(db, room, fresh, now)) return json({ error: "棋局已更新" }, 409);
    } else if (action === "custom-setup") {
      const customState = body.state;
      const validBoard = Array.isArray(customState?.board) && customState.board.length === 10 && customState.board.every((row) =>
        Array.isArray(row) && row.length === 9 && row.every((piece) => piece === null || (
          !piece?.h && ["red", "black"].includes(piece?.c) && ["K", "A", "E", "H", "R", "C", "P"].includes(piece?.t)
        )),
      );
      const kingCount = validBoard
        ? customState.board.flat().filter((piece) => piece?.t === "K").reduce(
          (counts, piece) => ({ ...counts, [piece.c]: counts[piece.c] + 1 }),
          { red: 0, black: 0 },
        )
        : null;
      if (!validBoard || kingCount.red !== 1 || kingCount.black !== 1 || !["red", "black"].includes(customState.turn)) {
        return json({ error: "自訂棋局資料無效" }, 400);
      }
      const safeState = {
        board: customState.board.map(row => row.map(p => p && ({ c: p.c, t: p.t }))),
        turn: customState.turn,
        winner: null,
        history: [],
        lastAction: null,
        variant: customState.variant === "jieqi" ? "jieqi" : "standard",
        captures: { red: [], black: [] },
      };
      const outsidePalace = safeState.board.some((row, y) => row.some((p, x) =>
        p?.t === "K" && (x < 3 || x > 5 || (p.c === "red" ? y < 7 : y > 2))));
      if (outsidePalace || inCheck(safeState.turn === "red" ? "black" : "red", safeState.board, safeState.variant)) {
        return json({ error: "將帥須在九宮內，且後行方不能正被將軍" }, 400);
      }
      if (!hasLegalMove(safeState.turn, safeState.board, safeState.variant)) return json({ error: "開局必須有合法著法" }, 400);
      if (currentState.clock?.configured) {
        safeState.clock = resetClockForRestart(currentState.clock);
        safeState.clock.active = safeState.turn;
      }
      if (!await replaceGame(db, room, safeState, now)) return json({ error: "棋局已更新" }, 409);
    } else {
      return json({ error: "未知操作" }, 400);
    }

    room = responseRoom || await getRoom(db, roomId);
    return json(publicRoom(room, token));
  } catch (error) {
    console.error(error);
    return json({ error: "棋局同步暫時失敗" }, 500);
  }
}
