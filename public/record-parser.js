(() => {
  const PIECE_CHARS = {
    K: '帥帅將将', A: '仕士', E: '相象', H: '傌馬马', R: '俥車车', C: '炮砲包', P: '兵卒'
  };
  const NAMES = {
    red: { K: '帥', A: '仕', E: '相', H: '傌', R: '俥', C: '炮', P: '兵' },
    black: { K: '將', A: '士', E: '象', H: '馬', R: '車', C: '砲', P: '卒' }
  };
  const RED_NUMBERS = ['', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
  const BLACK_NUMBERS = ['', '１', '２', '３', '４', '５', '６', '７', '８', '９'];
  const BACK_ROW = ['R', 'H', 'E', 'A', 'K', 'A', 'E', 'H', 'R'];
  const FEN_PIECES = { r: 'R', h: 'H', n: 'H', e: 'E', b: 'E', a: 'A', k: 'K', c: 'C', p: 'P' };

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function aiFor(options) {
    const ai = options?.AI || globalThis.ChuheAI;
    if (!ai || typeof ai.legalMoves !== 'function' || typeof ai.applyMove !== 'function') {
      throw new Error('棋譜解析需要棋子規則引擎');
    }
    return ai;
  }

  function initialState() {
    const board = Array.from({ length: 10 }, () => Array(9).fill(null));
    BACK_ROW.forEach((type, x) => {
      board[0][x] = { t: type, c: 'black' };
      board[9][x] = { t: type, c: 'red' };
    });
    [1, 7].forEach((x) => { board[2][x] = { t: 'C', c: 'black' }; board[7][x] = { t: 'C', c: 'red' }; });
    [0, 2, 4, 6, 8].forEach((x) => { board[3][x] = { t: 'P', c: 'black' }; board[6][x] = { t: 'P', c: 'red' }; });
    return { board, turn: 'red', winner: null, history: [], variant: 'standard', captures: { red: [], black: [] } };
  }

  function snapshot(state) {
    const snapshot = {
      board: clone(state.board),
      turn: state.turn,
      winner: state.winner || null,
      lastAction: state.lastAction ? clone(state.lastAction) : null,
      variant: state.variant || 'standard',
      captures: clone(state.captures || { red: [], black: [] })
    };
    if (state.result) snapshot.result = clone(state.result);
    return snapshot;
  }

  function resultOutcome(result) {
    if (result === '1-0') return { winner: 'red', loser: 'black' };
    if (result === '0-1') return { winner: 'black', loser: 'red' };
    if (result === '1/2-1/2') return { winner: 'draw', loser: null };
    return null;
  }

  function declaredResultType(termination, outcome, boardWinner) {
    const raw = String(termination || '').trim().toLowerCase();
    if (raw === 'agreed' || raw === 'agreement') return 'draw-agreed';
    if (raw === 'resignation') return 'resign';
    if (raw) return raw;
    if (outcome.winner === 'draw') return 'draw-agreed';
    if (boardWinner === outcome.winner) return 'checkmate';
    return 'resign';
  }

  function notationNumber(color, value) {
    return (color === 'red' ? RED_NUMBERS : BLACK_NUMBERS)[value];
  }

  function notationFile(color, x) {
    return notationNumber(color, color === 'red' ? 9 - x : x + 1);
  }

  function piecePrefix(from, moving, board) {
    const same = [];
    for (let y = 0; y < 10; y++) {
      const piece = board[y][from.x];
      const type = piece?.h ? piece.o : piece?.t;
      if (piece?.c === moving.c && type === moving.t) same.push(y);
    }
    if (same.length < 2) return `${NAMES[moving.c][moving.t]}${notationFile(moving.c, from.x)}`;
    same.sort((a, b) => moving.c === 'red' ? a - b : b - a);
    const rank = same.indexOf(from.y);
    const label = rank === 0 ? '前' : rank === same.length - 1 ? '後' : same.length === 3 ? '中' : RED_NUMBERS[rank + 1];
    return `${label}${NAMES[moving.c][moving.t]}`;
  }

  function chineseNotation(from, to, moving, board) {
    const prefix = piecePrefix(from, moving, board);
    if (from.y === to.y) return `${prefix}平${notationFile(moving.c, to.x)}`;
    const forward = moving.c === 'red' ? to.y < from.y : to.y > from.y;
    const verb = forward ? '進' : '退';
    const value = ['H', 'E', 'A'].includes(moving.t)
      ? notationFile(moving.c, to.x)
      : notationNumber(moving.c, Math.abs(to.y - from.y));
    return `${prefix}${verb}${value}`;
  }

  function normalizeNotation(value) {
    let result = '';
    for (const raw of String(value || '').trim()) {
      if (/\s/.test(raw)) continue;
      const code = raw.charCodeAt(0);
      let ch = raw;
      if (code >= 0xff10 && code <= 0xff19) ch = String.fromCharCode(code - 0xff10 + 48);
      if (ch >= '０' && ch <= '９') ch = String.fromCharCode(ch.charCodeAt(0) - 0xff10 + 48);
      if ('一二三四五六七八九'.includes(ch)) ch = String('一二三四五六七八九'.indexOf(ch) + 1);
      if ('123456789'.includes(ch)) { result += ch; continue; }
      if (ch === '進' || ch === '进') { result += '+'; continue; }
      if (ch === '退') { result += '-'; continue; }
      if (ch === '平') { result += '='; continue; }
      if ('前後后中'.includes(ch)) { result += ch === '后' ? '後' : ch; continue; }
      if ('+#!?！？'.includes(ch)) continue;
      let mapped = '';
      for (const [letter, chars] of Object.entries(PIECE_CHARS)) {
        if (chars.includes(ch)) { mapped = letter; break; }
      }
      result += mapped || ch.toUpperCase();
    }
    return result;
  }

  function parseHeaders(text) {
    const headers = {};
    const source = String(text || '').replace(/^\uFEFF/, '');
    for (const match of source.matchAll(/^\[([^\s]+)\s+"((?:\\.|[^"])*)"\]\s*$/gm)) {
      headers[match[1]] = match[2].replace(/\\"/g, '"').replace(/\\\\/g, '\\');
    }
    return headers;
  }

  function parseFen(fen) {
    const parts = String(fen || '').trim().split(/\s+/);
    if (parts.length < 2) throw new Error('FEN 格式不完整');
    const rows = parts[0].split('/');
    if (rows.length !== 10) throw new Error('FEN 棋盤必須有 10 行');
    const board = rows.map((row) => {
      const line = [];
      for (const ch of row) {
        if (/\d/.test(ch)) {
          if (ch === '0') throw new Error('FEN 空格數不可為 0');
          for (let i = 0; i < Number(ch); i++) line.push(null);
        } else {
          const upper = FEN_PIECES[ch.toLowerCase()];
          if (!upper || !/[a-zA-Z]/.test(ch)) throw new Error(`FEN 含未知棋子：${ch}`);
          line.push({ t: upper, c: ch === ch.toUpperCase() ? 'red' : 'black' });
        }
      }
      if (line.length !== 9) throw new Error('FEN 每行必須有 9 格');
      return line;
    });
    const kings = { red: 0, black: 0 };
    for (const row of board) for (const piece of row) if (piece?.t === 'K') kings[piece.c] += 1;
    if (kings.red !== 1 || kings.black !== 1) throw new Error('FEN 必須各有 1 個將帥');
    const side = parts[1].toLowerCase();
    if (!['w', 'r', 'red', 'b', 'black'].includes(side)) throw new Error(`FEN 輪走方無效：${parts[1]}`);
    const turn = side === 'b' || side === 'black' ? 'black' : 'red';
    return { board, turn, winner: null, history: [], variant: 'standard', captures: { red: [], black: [] } };
  }

  function extractMovetext(source) {
    const kept = [];
    for (const line of String(source || '').replace(/^\uFEFF/, '').split(/\r?\n/)) {
      if (/^\s*\[[^\]]+\]\s*$/.test(line)) continue;
      if (/^\s*%/.test(line)) continue;
      kept.push(line);
    }
    return kept.join('\n');
  }

  function tokenizeMovetext(movetext) {
    const events = [];
    let buffer = '';
    let i = 0;
    const flush = () => {
      if (buffer.trim()) events.push({ type: 'token', value: buffer.trim() });
      buffer = '';
    };
    while (i < movetext.length) {
      const ch = movetext[i];
      if (ch === '{') {
        flush();
        let comment = '';
        i++;
        while (i < movetext.length && movetext[i] !== '}') comment += movetext[i++];
        if (i >= movetext.length) throw new Error('棋譜註解未閉合');
        i++;
        events.push({ type: 'comment', value: comment.trim() });
      } else if (ch === ';') {
        flush();
        while (i < movetext.length && movetext[i] !== '\n') i++;
      } else if (ch === '(') {
        flush();
        let depth = 1;
        let brace = 0;
        i++;
        while (i < movetext.length && depth > 0) {
          const c = movetext[i];
          if (brace === 0 && c === ';') {
            while (i < movetext.length && movetext[i] !== '\n') i++;
            continue;
          }
          if (c === '{') brace++;
          else if (c === '}' && brace > 0) brace--;
          else if (brace === 0 && c === '(') depth++;
          else if (brace === 0 && c === ')') depth--;
          i++;
        }
        if (depth > 0) throw new Error('棋譜變著未閉合');
      } else if (/\s/.test(ch)) {
        flush();
        i++;
      } else if ('()'.includes(ch)) {
        flush();
        i++;
      } else {
        buffer += ch;
        i++;
      }
    }
    flush();
    return events;
  }

  function cleanMoveToken(token) {
    let value = String(token || '').trim();
    if (!value) return '';
    value = value
      .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
      .replace(/[．。]/g, '.')
      .replace(/…/g, '...')
      .replace(/\s+/g, ' ').trim();
    if (!value) return '';
    value = value.replace(/^\d+\.+/, '').replace(/^\.+/, '').trim();
    if (!value) return '';
    if (/^(?:1-0|0-1|1\/2-1\/2|\*)$/.test(value)) return '';
    if (/^\$\d+$/.test(value)) return '';
    value = value.replace(/[+#!?！？]+$/g, '');
    return value;
  }

  function resolveMove(token, state, ai) {
    const raw = cleanMoveToken(token);
    if (!raw) return null;
    const legal = ai.legalMoves(state.board, state.turn, state.variant || 'standard');
    const iccs = raw.match(/^([a-i])([0-9])[-–—]?([a-i])([0-9])$/i);
    if (iccs) {
      const from = { x: iccs[1].toLowerCase().charCodeAt(0) - 97, y: 9 - Number(iccs[2]) };
      const to = { x: iccs[3].toLowerCase().charCodeAt(0) - 97, y: 9 - Number(iccs[4]) };
      return legal.find((move) => move.from.x === from.x && move.from.y === from.y && move.to.x === to.x && move.to.y === to.y) || null;
    }
    const target = normalizeNotation(raw);
    for (const move of legal) {
      const board = state.board;
      const moving = board[move.from.y]?.[move.from.x];
      if (!moving) continue;
      const notation = chineseNotation(move.from, move.to, moving, board);
      if (normalizeNotation(notation) === target) return move;
    }
    return null;
  }

  function applyParsedMove(state, move, ai) {
    const mover = state.turn;
    const captured = state.board[move.to.y]?.[move.to.x] || null;
    const moving = state.board[move.from.y]?.[move.from.x];
    const label = chineseNotation(move.from, move.to, moving, state.board);
    const board = ai.applyMove(clone(state.board), move);
    const next = {
      ...state,
      board: clone(board),
      turn: mover === 'red' ? 'black' : 'red',
      winner: null,
      lastAction: { from: { ...move.from }, to: { ...move.to }, capture: Boolean(captured) },
      captures: clone(state.captures || { red: [], black: [] }),
      history: state.history
    };
    if (captured) next.captures[mover].push({ t: captured.t, c: captured.c, hidden: false });
    if (captured?.t === 'K' || ai.legalMoves(next.board, next.turn, next.variant || 'standard').length === 0) next.winner = mover;
    delete next.result;
    return { state: next, label };
  }

  function parse(text, options = {}) {
    const source = String(text || '');
    const headers = parseHeaders(source);
    const markerMatch = source.match(/\r?\n%%XQDATA\r?\n/);
    if (markerMatch) {
      const index = source.indexOf(markerMatch[0]);
      let payload;
      try { payload = JSON.parse(source.slice(index + markerMatch[0].length)); }
      catch { throw new Error('棋譜資料區格式損壞'); }
      if (payload?.format !== 'XQPGN/2' || !Array.isArray(payload.history) || !payload.finalState) {
        throw new Error('不支援的棋譜格式');
      }
      return { format: payload.format, headers, legacy: false, payload };
    }
    if (String(headers.Format || '').toUpperCase() === 'XQPGN/1') {
      return { format: headers.Format, headers, legacy: true, payload: null };
    }
    if (String(headers.Variant || 'standard').toLowerCase() !== 'standard') {
      throw new Error('僅支援標準象棋棋譜');
    }
    const ai = aiFor(options);
    const state = headers.FEN ? parseFen(headers.FEN) : initialState();
    state.history = [{ label: '開局', position: snapshot(state) }];
    const annotations = {};
    const events = tokenizeMovetext(extractMovetext(source));
    let moveCount = 0;
    let movetextResult = '';
    for (const event of events) {
      if (event.type === 'comment') {
        if (event.value) annotations[moveCount] = event.value;
        continue;
      }
      const raw = event.value;
      const terminalResult = String(raw || '').trim();
      if (/^(?:1-0|0-1|1\/2-1\/2|\*)$/.test(terminalResult)) {
        movetextResult = terminalResult;
        continue;
      }
      const cleaned = cleanMoveToken(raw);
      if (!cleaned) continue;
      if (/^\d+\.+$/.test(raw)) continue;
      const move = resolveMove(raw, state, ai);
      if (!move) throw new Error(`第 ${moveCount + 1} 手無法解析：${raw}`);
      const applied = applyParsedMove(state, move, ai);
      Object.assign(state, applied.state);
      state.history.push({ label: applied.label, position: snapshot(state) });
      moveCount++;
    }
    if (!moveCount) throw new Error('棋譜中沒有可解析的著法');
    const headerResult = String(headers.Result || '').trim();
    const declaredResult = resultOutcome(headerResult) ? headerResult : resultOutcome(movetextResult) ? movetextResult : '';
    const boardWinner = state.winner;
    const outcome = resultOutcome(declaredResult);
    if (outcome) state.winner = outcome.winner;
    const result = declaredResult || (state.winner === 'red' ? '1-0' : state.winner === 'black' ? '0-1' : state.winner === 'draw' ? '1/2-1/2' : '*');
    const resultText = headers.ResultText || (state.winner === 'red' ? '紅方勝' : state.winner === 'black' ? '黑方勝' : result === '1/2-1/2' ? '和棋' : '未完局');
    if (outcome) {
      state.result = {
        finished: true,
        type: declaredResultType(headers.Termination, outcome, boardWinner),
        winner: outcome.winner === 'draw' ? null : outcome.winner,
        loser: outcome.loser,
        resultText
      };
      if (state.history.length) state.history[state.history.length - 1].position = snapshot(state);
    }
    const payload = {
      format: 'XQPGN/2',
      exportedAt: new Date().toISOString(),
      metadata: {
        room: headers.Room || '棋譜',
        variant: 'standard',
        red: headers.Red || '紅方',
        black: headers.Black || '黑方',
        result,
        termination: headers.Termination || '',
        resultText
      },
      history: clone(state.history),
      finalState: snapshot(state),
      annotations
    };
    return { format: 'XQPGN/2', headers, legacy: false, payload };
  }

  globalThis.ChuheRecordParser = { parse, parseHeaders, parseFen, chineseNotation, normalizeNotation };
})();
