(() => {
  const VALUES = { K: 100000, R: 900, C: 450, H: 400, E: 220, A: 220, P: 120 };
  const MATE = 900000;
  const SEARCH_ABORT = Symbol('search-abort');

  const PST = {
    K: [
      [0, 0, 0, 10, 16, 10, 0, 0, 0],
      [0, 0, 0, 10, 20, 10, 0, 0, 0],
      [0, 0, 0, 6, 8, 6, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0]
    ],
    R: [
      [0, 4, 6, 8, 10, 8, 6, 4, 0],
      [4, 8, 10, 12, 14, 12, 10, 8, 4],
      [4, 8, 12, 14, 16, 14, 12, 8, 4],
      [6, 10, 14, 16, 18, 16, 14, 10, 6],
      [6, 10, 14, 18, 20, 18, 14, 10, 6],
      [6, 10, 14, 18, 20, 18, 14, 10, 6],
      [6, 10, 14, 16, 18, 16, 14, 10, 6],
      [4, 8, 12, 14, 16, 14, 12, 8, 4],
      [4, 8, 10, 12, 14, 12, 10, 8, 4],
      [0, 4, 6, 8, 10, 8, 6, 4, 0]
    ],
    C: [
      [0, 2, 4, 6, 8, 6, 4, 2, 0],
      [2, 6, 8, 10, 12, 10, 8, 6, 2],
      [4, 8, 10, 12, 14, 12, 10, 8, 4],
      [4, 8, 12, 14, 16, 14, 12, 8, 4],
      [4, 8, 12, 16, 18, 16, 12, 8, 4],
      [4, 8, 12, 16, 18, 16, 12, 8, 4],
      [4, 8, 12, 14, 16, 14, 12, 8, 4],
      [4, 8, 10, 12, 14, 12, 10, 8, 4],
      [2, 6, 8, 10, 12, 10, 8, 6, 2],
      [0, 2, 4, 6, 8, 6, 4, 2, 0]
    ],
    H: [
      [-12, -8, -4, -2, 0, -2, -4, -8, -12],
      [-8, -2, 4, 8, 10, 8, 4, -2, -8],
      [-4, 4, 10, 14, 16, 14, 10, 4, -4],
      [-2, 8, 14, 18, 20, 18, 14, 8, -2],
      [0, 10, 16, 20, 24, 20, 16, 10, 0],
      [0, 10, 16, 20, 24, 20, 16, 10, 0],
      [-2, 8, 14, 18, 20, 18, 14, 8, -2],
      [-4, 4, 10, 14, 16, 14, 10, 4, -4],
      [-8, -2, 4, 8, 10, 8, 4, -2, -8],
      [-12, -8, -4, -2, 0, -2, -4, -8, -12]
    ],
    E: [
      [0, 0, 8, 0, 0, 0, 8, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0],
      [8, 0, 0, 0, 12, 0, 0, 0, 8],
      [0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 10, 0, 0, 0, 10, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0]
    ],
    A: [
      [0, 0, 0, 6, 0, 6, 0, 0, 0],
      [0, 0, 0, 0, 10, 0, 0, 0, 0],
      [0, 0, 0, 6, 0, 6, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0]
    ],
    P: [
      [0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 2, 0, 4, 0, 2, 0, 0],
      [2, 4, 6, 8, 10, 8, 6, 4, 2],
      [6, 8, 10, 12, 14, 12, 10, 8, 6],
      [12, 14, 18, 22, 26, 22, 18, 14, 12],
      [18, 22, 26, 30, 34, 30, 26, 22, 18],
      [22, 26, 30, 34, 38, 34, 30, 26, 22],
      [24, 28, 32, 36, 40, 36, 32, 28, 24],
      [24, 28, 32, 36, 40, 36, 32, 28, 24]
    ]
  };

  const PROFILES = Object.freeze({
    easy: Object.freeze({ maxDepth: 2, nodeLimit: 4000, timeMs: 90, quiescenceDepth: 2, ttLimit: 7000, randomTop: 4, randomJitter: 120 }),
    normal: Object.freeze({ maxDepth: 6, nodeLimit: 60000, timeMs: 320, quiescenceDepth: 4, ttLimit: 65000, randomTop: 1, randomJitter: 0 }),
    hard: Object.freeze({ maxDepth: 9, nodeLimit: 220000, timeMs: 850, quiescenceDepth: 6, ttLimit: 180000, randomTop: 1, randomJitter: 0 })
  });

  const ORTHOGONAL = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const HORSE = [[2, 1], [2, -1], [-2, 1], [-2, -1], [1, 2], [1, -2], [-1, 2], [-1, -2]];
  const DIAGONAL_1 = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  const DIAGONAL_2 = [[2, 2], [2, -2], [-2, 2], [-2, -2]];

  let lastSearchStats = null;
  const opposite = (c) => c === 'red' ? 'black' : 'red';
  // Search never mutates untouched pieces, so copying the ten row arrays is enough.
  const clone = (b) => b.map((r) => r.slice());
  const inside = (p) => Number.isInteger(p?.x) && Number.isInteger(p?.y) && p.x >= 0 && p.x < 9 && p.y >= 0 && p.y < 10;
  const now = () => globalThis.performance?.now?.() ?? Date.now();
  const moveKey = (m) => `${m.from.y}${m.from.x}${m.to.y}${m.to.x}`;
  const sameMoveKey = (m, key) => Boolean(m && key && moveKey(m) === key);

  function pathCount(f, t, b) {
    let n = 0;
    if (f.y === t.y) {
      for (let x = Math.min(f.x, t.x) + 1; x < Math.max(f.x, t.x); x++) if (b[f.y][x]) n++;
    } else {
      for (let y = Math.min(f.y, t.y) + 1; y < Math.max(f.y, t.y); y++) if (b[y][f.x]) n++;
    }
    return n;
  }

  function pseudo(f, t, b, variant = 'standard') {
    if (!inside(f) || !inside(t)) return false;
    const p = b[f.y]?.[f.x];
    const d = b[t.y]?.[t.x];
    if (!p || (d && d.c === p.c)) return false;
    const dx = t.x - f.x;
    const dy = t.y - f.y;
    const ax = Math.abs(dx);
    const ay = Math.abs(dy);
    const red = p.c === 'red';
    const type = p.h ? p.o : p.t;
    const free = variant === 'jieqi' && !p.h;
    if (type === 'R') return (dx === 0 || dy === 0) && pathCount(f, t, b) === 0;
    if (type === 'C') return (dx === 0 || dy === 0) && pathCount(f, t, b) === (d ? 1 : 0);
    if (type === 'H') return (ax === 2 && ay === 1 && !b[f.y][f.x + dx / 2]) || (ax === 1 && ay === 2 && !b[f.y + dy / 2][f.x]);
    if (type === 'E') return ax === 2 && ay === 2 && !b[f.y + dy / 2][f.x + dx / 2] && (free || (red ? t.y >= 5 : t.y <= 4));
    if (type === 'A') return ax === 1 && ay === 1 && (free || (t.x >= 3 && t.x <= 5 && (red ? t.y >= 7 : t.y <= 2)));
    if (type === 'K') {
      if (d?.t === 'K' && dx === 0 && pathCount(f, t, b) === 0) return true;
      return ax + ay === 1 && t.x >= 3 && t.x <= 5 && (red ? t.y >= 7 : t.y <= 2);
    }
    if (type === 'P') return (dy === (red ? -1 : 1) && dx === 0) || ((red ? f.y <= 4 : f.y >= 5) && dy === 0 && ax === 1);
    return false;
  }

  function inCheck(color, b, variant = 'standard') {
    let k;
    for (let y = 0; y < 10; y++) for (let x = 0; x < 9; x++) if (b[y]?.[x]?.t === 'K' && b[y][x].c === color) k = { y, x };
    if (!k) return true;
    for (let y = 0; y < 10; y++) for (let x = 0; x < 9; x++) if (b[y]?.[x] && b[y][x].c !== color && pseudo({ y, x }, k, b, variant)) return true;
    return false;
  }

  function apply(b, move) {
    const n = clone(b);
    const piece = n[move.from.y][move.from.x];
    const wasHidden = Boolean(piece?.h);
    n[move.to.y][move.to.x] = { ...piece, h: false, t: wasHidden ? (piece.o || 'P') : piece.t, simulatedReveal: wasHidden };
    n[move.from.y][move.from.x] = null;
    return n;
  }

  function legal(color, f, t, b, variant = 'standard') {
    if (b[f?.y]?.[f?.x]?.c !== color || !pseudo(f, t, b, variant)) return false;
    return !inCheck(color, apply(b, { from: f, to: t }), variant);
  }

  function pieceValue(p) {
    if (!p) return 0;
    if (p.h) return 300;
    return VALUES[p.t] || 300;
  }

  function addTarget(out, b, color, x, y) {
    if (x < 0 || x >= 9 || y < 0 || y >= 10) return;
    if (!b[y][x] || b[y][x].c !== color) out.push({ x, y });
  }

  function rayTargets(out, b, color, x, y, cannon = false) {
    for (const [dx, dy] of ORTHOGONAL) {
      let screened = false;
      for (let tx = x + dx, ty = y + dy; tx >= 0 && tx < 9 && ty >= 0 && ty < 10; tx += dx, ty += dy) {
        const target = b[ty][tx];
        if (!cannon) {
          if (!target) out.push({ x: tx, y: ty });
          else {
            if (target.c !== color) out.push({ x: tx, y: ty });
            break;
          }
          continue;
        }
        if (!screened) {
          if (!target) out.push({ x: tx, y: ty });
          else screened = true;
        } else if (target) {
          if (target.c !== color) out.push({ x: tx, y: ty });
          break;
        }
      }
    }
  }

  function candidateTargets(b, x, y, variant = 'standard') {
    const p = b[y]?.[x];
    if (!p) return [];
    const out = [];
    const type = p.h ? p.o : p.t;
    const red = p.c === 'red';
    const free = variant === 'jieqi' && !p.h;

    if (type === 'R' || type === 'C') {
      rayTargets(out, b, p.c, x, y, type === 'C');
      return out;
    }
    if (type === 'H') {
      for (const [dx, dy] of HORSE) addTarget(out, b, p.c, x + dx, y + dy);
      return out;
    }
    if (type === 'E') {
      for (const [dx, dy] of DIAGONAL_2) {
        const tx = x + dx, ty = y + dy;
        if (free || (red ? ty >= 5 : ty <= 4)) addTarget(out, b, p.c, tx, ty);
      }
      return out;
    }
    if (type === 'A') {
      for (const [dx, dy] of DIAGONAL_1) {
        const tx = x + dx, ty = y + dy;
        if (free || (tx >= 3 && tx <= 5 && (red ? ty >= 7 : ty <= 2))) addTarget(out, b, p.c, tx, ty);
      }
      return out;
    }
    if (type === 'K') {
      for (const [dx, dy] of ORTHOGONAL) {
        const tx = x + dx, ty = y + dy;
        if (tx >= 3 && tx <= 5 && (red ? ty >= 7 : ty <= 2)) addTarget(out, b, p.c, tx, ty);
      }
      for (const dy of [-1, 1]) {
        for (let ty = y + dy; ty >= 0 && ty < 10; ty += dy) {
          const target = b[ty][x];
          if (!target) continue;
          if (Math.abs(ty - y) > 1 && target.c !== p.c && target.t === 'K') out.push({ x, y: ty });
          break;
        }
      }
      return out;
    }
    if (type === 'P') {
      addTarget(out, b, p.c, x, y + (red ? -1 : 1));
      if (red ? y <= 4 : y >= 5) {
        addTarget(out, b, p.c, x - 1, y);
        addTarget(out, b, p.c, x + 1, y);
      }
    }
    return out;
  }

  function moves(b, color, variant = 'standard', firstOnly = false) {
    const out = [];
    for (let y = 0; y < 10; y++) {
      for (let x = 0; x < 9; x++) {
        if (b[y]?.[x]?.c !== color) continue;
        const from = { y, x };
        for (const to of candidateTargets(b, x, y, variant)) {
          if (!legal(color, from, to, b, variant)) continue;
          const capture = b[to.y][to.x];
          if (firstOnly) return true;
          out.push({ from, to, capture: capture ? pieceValue(capture) : 0 });
        }
      }
    }
    return firstOnly ? false : out;
  }

  function pstValue(p, x, y) {
    if (!p || p.h || !PST[p.t]) return 0;
    const row = p.c === 'red' ? 9 - y : y;
    return PST[p.t][row]?.[x] || 0;
  }

  function emptyMaterial() {
    return { K: 0, R: 0, C: 0, H: 0, E: 0, A: 0, P: 0 };
  }

  // Practical Xiangqi endgame knowledge: basic forced wins and mating material.
  function endgameBonus(mine, theirs) {
    let bonus = 0;
    const enemyHeavy = theirs.R + theirs.C + theirs.H;
    const enemyGuards = theirs.A + theirs.E;
    if (mine.R >= 1 && enemyHeavy === 0) bonus += 55 + (mine.R >= 2 ? 95 : 0);
    if (mine.R >= 2 && enemyHeavy <= 1) bonus += 45;
    if (mine.H >= 1 && mine.C >= 1 && enemyHeavy === 0) bonus += 45;
    if (mine.H >= 1 && mine.P >= 1 && enemyHeavy === 0) bonus += 35;
    if (mine.H >= 2 && enemyGuards === 0 && enemyHeavy === 0) bonus += 40;
    if (mine.C >= 1 && mine.A >= 1 && mine.R === 0 && mine.H === 0 && enemyHeavy === 0) bonus += 25;
    if (mine.P >= 1 && enemyHeavy === 0) bonus += 8 * Math.min(3, mine.P);
    if (enemyHeavy === 0 && enemyGuards === 0 && mine.R + mine.C + mine.H + mine.P >= 2) bonus += 25;
    // Bare defensive pieces with no attacking potential are usually lost.
    if (mine.R + mine.C + mine.H + mine.P === 0 && enemyHeavy > 0) bonus -= 30;
    return bonus;
  }

  function positionalAdjustment(p, b, x, y) {
    if (p.h) return 0;
    const red = p.c === 'red';
    let v = 0;
    if (p.t === 'P') {
      const crossed = red ? y <= 4 : y >= 5;
      if (crossed) v += 35;
      if (red ? y <= 2 : y >= 7) v += 12;
    } else if (p.t === 'R') {
      const enemyHalf = red ? y <= 4 : y >= 5;
      if (enemyHalf) v += 18;
      if (x >= 2 && x <= 6) v += 6;
    } else if (p.t === 'H') {
      const deep = red ? y <= 4 : y >= 5;
      if (deep) v += 12;
      if (x >= 2 && x <= 6) v += 8;
    } else if (p.t === 'C') {
      const enemyHalf = red ? y <= 4 : y >= 5;
      if (enemyHalf) v += 8;
      if (x === 4) v += 6;
    } else if (p.t === 'A' || p.t === 'E') {
      // Keep defenders close to the palace during the middlegame.
      if ((p.t === 'A' && x >= 3 && x <= 5 && (red ? y >= 7 : y <= 2)) ||
          (p.t === 'E' && (red ? y >= 5 : y <= 4))) v += 5;
    }
    return v;
  }

  function evaluate(b, perspective, variant = 'standard') {
    const enemy = opposite(perspective);
    const counts = { red: emptyMaterial(), black: emptyMaterial() };
    let score = 0;
    for (let y = 0; y < 10; y++) {
      for (let x = 0; x < 9; x++) {
        const p = b[y]?.[x];
        if (!p) continue;
        if (!p.h && counts[p.c] && counts[p.c][p.t] !== undefined) counts[p.c][p.t]++;
        let v = pieceValue(p) + pstValue(p, x, y) + positionalAdjustment(p, b, x, y);
        score += (p.c === perspective ? 1 : -1) * v;
      }
    }
    // Hidden pieces in jieqi are scored symmetrically so evaluation never leaks identities.
    if (!counts[perspective].R && !counts[perspective].C && !counts[perspective].H && !counts[perspective].P &&
        !counts[enemy].R && !counts[enemy].C && !counts[enemy].H && !counts[enemy].P) {
      return score;
    }
    score += endgameBonus(counts[perspective], counts[enemy]) - endgameBonus(counts[enemy], counts[perspective]);
    if (inCheck(enemy, b, variant)) score += 28;
    if (inCheck(perspective, b, variant)) score -= 28;
    return score;
  }

  function positionKey(b, turn, variant) {
    let key = `${variant === 'jieqi' ? 'j' : 's'}${turn === 'red' ? 'r' : 'b'}|`;
    for (let y = 0; y < 10; y++) {
      for (let x = 0; x < 9; x++) {
        const p = b[y][x];
        if (!p) key += '.';
        else if (p.h) key += `${p.c === 'red' ? 'r' : 'b'}h${p.o || '?'};`;
        else key += `${p.c === 'red' ? 'r' : 'b'}${p.t || '?'};`;
      }
      key += '/';
    }
    return key;
  }

  function mateScore(turn, perspective, ply) {
    return turn === perspective ? -MATE + ply : MATE - ply;
  }

  function profileFor(difficulty, overrides = {}) {
    const base = PROFILES[difficulty] || PROFILES.normal;
    const p = { ...base };
    for (const key of ['maxDepth', 'nodeLimit', 'timeMs', 'quiescenceDepth', 'ttLimit', 'randomTop', 'randomJitter']) {
      if (Number.isFinite(overrides[key])) p[key] = Math.max(key === 'timeMs' ? 1 : 0, overrides[key]);
    }
    return p;
  }

  function visit(ctx, quiescence = false) {
    ctx.nodes++;
    if (quiescence) ctx.qNodes++;
    if (ctx.nodes >= ctx.profile.nodeLimit) throw SEARCH_ABORT;
    if (now() >= ctx.deadline) throw SEARCH_ABORT;
  }

  function storeTT(ctx, key, entry) {
    if (ctx.tt.has(key) || ctx.tt.size < ctx.profile.ttLimit) {
      ctx.tt.set(key, entry);
      ctx.ttStores++;
    }
  }

  function recordCutoff(ctx, turn, move, depth, ply) {
    ctx.cutoffs++;
    if (move.capture) return;
    const key = moveKey(move);
    const killers = ctx.killers[ply] || [];
    if (!killers.includes(key)) ctx.killers[ply] = [key, ...killers].slice(0, 2);
    const historyKey = `${turn}:${key}`;
    ctx.history.set(historyKey, (ctx.history.get(historyKey) || 0) + Math.max(1, depth * depth));
  }

  function orderMoves(b, list, turn, variant, ctx, ply, ttBestKey = '') {
    const killer = ctx.killers[ply] || [];
    return list.map((move) => {
      const next = apply(b, move);
      const key = moveKey(move);
      const mover = b[move.from.y]?.[move.from.x];
      let order = 0;
      if (sameMoveKey(move, ttBestKey)) order += 1000000000;
      if (move.capture) order += 100000 + move.capture * 16 - Math.min(1200, pieceValue(mover));
      if (inCheck(opposite(turn), next, variant)) order += 18000;
      if (killer[0] === key) order += 9000;
      else if (killer[1] === key) order += 6000;
      order += ctx.history.get(`${turn}:${key}`) || 0;
      order += Math.max(0, 4 - Math.abs(move.to.x - 4)) * 5;
      return { move, next, order };
    }).sort((a, b) => b.order - a.order);
  }

  function quiescence(b, turn, perspective, variant, alpha, beta, ctx, depth, ply) {
    visit(ctx, true);
    const maximizing = turn === perspective;
    const checked = inCheck(turn, b, variant);
    // Stalemate is a loss in Xiangqi, even at a quiet leaf or a cutoff.
    if (!moves(b, turn, variant, true)) return mateScore(turn, perspective, ply);
    const standPat = evaluate(b, perspective, variant);

    if (!checked) {
      if (maximizing) {
        if (standPat >= beta) return standPat;
        alpha = Math.max(alpha, standPat);
      } else {
        if (standPat <= alpha) return standPat;
        beta = Math.min(beta, standPat);
      }
      if (depth <= 0) return standPat;
    } else if (depth < -2) {
      return standPat;
    }

    let list = moves(b, turn, variant);
    if (!list.length) return mateScore(turn, perspective, ply);
    if (!checked) list = list.filter((move) => move.capture > 0);
    if (!list.length) return standPat;

    const ordered = orderMoves(b, list, turn, variant, ctx, ply);
    let best = checked ? (maximizing ? -Infinity : Infinity) : standPat;
    for (const item of ordered) {
      const score = quiescence(item.next, opposite(turn), perspective, variant, alpha, beta, ctx, depth - 1, ply + 1);
      if (maximizing) {
        best = Math.max(best, score);
        alpha = Math.max(alpha, best);
      } else {
        best = Math.min(best, score);
        beta = Math.min(beta, best);
      }
      if (beta <= alpha) {
        recordCutoff(ctx, turn, item.move, 1, ply);
        break;
      }
    }
    return best;
  }

  // Store mate distances relative to the node, not the path used to reach it.
  function adjustMate(score, ply) {
    return Math.abs(score) >= MATE - 100 ? score + Math.sign(score) * ply : score;
  }

  function search(b, turn, perspective, variant, depth, alpha, beta, ctx, ply) {
    visit(ctx);
    // Check extension near the horizon keeps forced checking sequences tactically sound.
    if (depth > 0 && depth <= 1 && ply < ctx.extensionLimit && inCheck(turn, b, variant)) {
      ctx.checkExtensions++;
      depth += 1;
    }
    if (depth <= 0) return quiescence(b, turn, perspective, variant, alpha, beta, ctx, ctx.profile.quiescenceDepth, ply);

    const key = positionKey(b, turn, variant);
    const alphaOriginal = alpha;
    const betaOriginal = beta;
    const cached = ctx.tt.get(key);
    let ttBestKey = '';
    if (cached) {
      ctx.ttMoveUses++;
      ttBestKey = cached.bestMove || '';
      if (cached.depth >= depth) {
        ctx.ttHits++;
        const score = adjustMate(cached.score, -ply);
        if (cached.flag === 'EXACT') return score;
        if (cached.flag === 'LOWER') alpha = Math.max(alpha, score);
        else if (cached.flag === 'UPPER') beta = Math.min(beta, score);
        if (alpha >= beta) return score;
      }
    }

    const list = moves(b, turn, variant);
    if (!list.length) return mateScore(turn, perspective, ply);
    const ordered = orderMoves(b, list, turn, variant, ctx, ply, ttBestKey);
    const maximizing = turn === perspective;
    let best = maximizing ? -Infinity : Infinity;
    let bestMove = ordered[0].move;

    for (const item of ordered) {
      const score = search(item.next, opposite(turn), perspective, variant, depth - 1, alpha, beta, ctx, ply + 1);
      if ((maximizing && score > best) || (!maximizing && score < best)) {
        best = score;
        bestMove = item.move;
      }
      if (maximizing) alpha = Math.max(alpha, best);
      else beta = Math.min(beta, best);
      if (beta <= alpha) {
        recordCutoff(ctx, turn, item.move, depth, ply);
        break;
      }
    }

    const flag = best <= alphaOriginal ? 'UPPER' : best >= betaOriginal ? 'LOWER' : 'EXACT';
    storeTT(ctx, key, { depth, score: adjustMate(best, ply), flag, bestMove: moveKey(bestMove) });
    return best;
  }

  function rootSearch(board, color, variant, depth, ctx) {
    const key = positionKey(board, color, variant);
    const cached = ctx.tt.get(key);
    const list = moves(board, color, variant);
    if (!list.length) return { move: null, score: -MATE, scored: [] };
    const ordered = orderMoves(board, list, color, variant, ctx, 0, cached?.bestMove || '');
    let alpha = -Infinity;
    const beta = Infinity;
    let bestScore = -Infinity;
    let bestMove = ordered[0].move;
    const scored = [];

    for (const item of ordered) {
      const score = search(item.next, opposite(color), color, variant, depth - 1, ctx.profile.randomTop > 1 ? -Infinity : alpha, beta, ctx, 1);
      scored.push({ move: item.move, score });
      if (score > bestScore) {
        bestScore = score;
        bestMove = item.move;
      }
      if (bestScore === MATE - 1) break;
      alpha = Math.max(alpha, bestScore);
    }

    scored.sort((a, b) => b.score - a.score);
    storeTT(ctx, key, { depth, score: bestScore, flag: 'EXACT', bestMove: moveKey(bestMove) });
    return { move: bestMove, score: bestScore, scored };
  }

  function chooseMove(board, color, variant = 'standard', difficulty = 'normal', overrides = {}) {
    const profile = profileFor(difficulty, overrides);
    const start = now();
    const ctx = {
      profile,
      deadline: start + profile.timeMs,
      nodes: 0,
      qNodes: 0,
      tt: new Map(),
      ttHits: 0,
      ttMoveUses: 0,
      ttStores: 0,
      cutoffs: 0,
      checkExtensions: 0,
      extensionLimit: profile.maxDepth + 6,
      killers: [],
      history: new Map()
    };

    const legal = moves(board, color, variant);
    if (!legal.length) {
      lastSearchStats = {
        difficulty,
        maxDepth: profile.maxDepth,
        completedDepth: 0,
        nodes: 0,
        qNodes: 0,
        ttHits: 0,
        ttMoveUses: 0,
        ttStores: 0,
        ttSize: 0,
        cutoffs: 0,
        checkExtensions: 0,
        elapsedMs: Math.round((now() - start) * 10) / 10,
        score: -MATE,
        aborted: false,
        moveGenerator: 'piece-directed'
      };
      return null;
    }

    // Always test direct wins before expensive capture sequences exhaust the budget.
    let bestMove = legal[0];
    for (const move of legal) {
      if (now() >= ctx.deadline) break;
      if (!moves(apply(board, move), opposite(color), variant, true)) {
        lastSearchStats = { difficulty, maxDepth: profile.maxDepth, completedDepth: 1, nodes: 1,
          qNodes: 0, ttHits: 0, ttMoveUses: 0, ttStores: 0, ttSize: 0, cutoffs: 0, checkExtensions: 0,
          elapsedMs: now() - start, score: MATE - 1, aborted: false, moveGenerator: 'piece-directed' };
        return move;
      }
    }
    let bestScore = -Infinity;
    let completedDepth = 0;
    let lastScored = legal.map((move) => ({ move, score: -Infinity }));
    let aborted = false;

    for (let depth = 1; depth <= profile.maxDepth; depth++) {
      if (depth > 1 && now() >= ctx.deadline) {
        aborted = true;
        break;
      }
      try {
        const result = rootSearch(board, color, variant, depth, ctx);
        if (result.move) {
          bestMove = result.move;
          bestScore = result.score;
          lastScored = result.scored;
          completedDepth = depth;
        }
        if (Math.abs(bestScore) >= MATE - 100) break;
      } catch (error) {
        if (error !== SEARCH_ABORT) throw error;
        aborted = true;
        break;
      }
    }

    if (difficulty === 'easy' && completedDepth && Math.abs(bestScore) < MATE - 100 && lastScored.length > 1) {
      const candidates = lastScored.slice(0, Math.min(profile.randomTop, lastScored.length)).map((entry) => ({
        ...entry,
        noisyScore: entry.score + (Math.random() - 0.5) * profile.randomJitter
      })).sort((a, b) => b.noisyScore - a.noisyScore);
      bestMove = candidates[0]?.move || bestMove;
    }

    lastSearchStats = {
      difficulty,
      maxDepth: profile.maxDepth,
      completedDepth,
      nodes: ctx.nodes,
      qNodes: ctx.qNodes,
      ttHits: ctx.ttHits,
      ttMoveUses: ctx.ttMoveUses,
      ttStores: ctx.ttStores,
      ttSize: ctx.tt.size,
      cutoffs: ctx.cutoffs,
      checkExtensions: ctx.checkExtensions,
      elapsedMs: Math.round((now() - start) * 10) / 10,
      score: bestScore,
      aborted,
      moveGenerator: 'piece-directed'
    };
    return bestMove;
  }

  globalThis.ChuheAI = {
    chooseMove,
    evaluate,
    legalMoves: moves,
    legalMove: legal,
    isInCheck: inCheck,
    applyMove: apply,
    getLastSearchStats: () => lastSearchStats ? { ...lastSearchStats } : null,
    profiles: PROFILES
  };
})();
