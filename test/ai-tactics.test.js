import test from 'node:test';
import assert from 'node:assert/strict';

await import('../public/ai-core.js');
const AI = globalThis.ChuheAI;
const VALUES = { R: 900, C: 450, H: 400, E: 200, A: 200, P: 100 };

function build(entries) {
  const b = Array.from({ length: 10 }, () => Array(9).fill(null));
  for (const [t, c, y, x] of entries) {
    assert.ok(y >= 0 && y < 10 && x >= 0 && x < 9, `bad square ${y},${x}`);
    assert.equal(b[y][x], null, `duplicate piece at ${y},${x}`);
    b[y][x] = { t, c };
  }
  return b;
}

function sameMove(a, b) {
  return a?.from?.x === b?.from?.x && a?.from?.y === b?.from?.y &&
    a?.to?.x === b?.to?.x && a?.to?.y === b?.to?.y;
}

function material(b, color) {
  let total = 0;
  for (const row of b) {
    for (const p of row) if (p && p.c === color && VALUES[p.t]) total += VALUES[p.t];
  }
  return total;
}

function solve(entries, turn, options = {}) {
  const b = build(entries);
  const move = AI.chooseMove(b, turn, 'standard', 'normal', {
    maxDepth: 3,
    nodeLimit: 120000,
    timeMs: 800,
    quiescenceDepth: 2,
    ...options
  });
  assert.ok(move, 'AI must return a move');
  assert.ok(AI.legalMoves(b, turn, 'standard').some((m) => sameMove(m, move)), 'AI move must be legal');
  return { b, move, next: AI.applyMove(b, move) };
}

function isMate(b, turn) {
  return AI.isInCheck(turn, b, 'standard') && AI.legalMoves(b, turn, 'standard').length === 0;
}

function enemyOf(turn) {
  return turn === 'red' ? 'black' : 'red';
}

// Xiangqi stalemate is a loss for the side without legal moves, so a forced win
// in one includes both checkmate and 困斃.
function hasWinInOne(b, turn) {
  const enemy = enemyOf(turn);
  return AI.legalMoves(b, turn, 'standard').some((move) => AI.legalMoves(AI.applyMove(b, move), enemy, 'standard').length === 0);
}

function moveWinsInTwo(b, turn, move) {
  const enemy = enemyOf(turn);
  const next = AI.applyMove(b, move);
  const replies = AI.legalMoves(next, enemy, 'standard');
  return replies.length === 0 || replies.every((reply) => hasWinInOne(AI.applyMove(next, reply), turn));
}

function isForcedWinInTwo(b, turn) {
  const enemy = enemyOf(turn);
  return AI.legalMoves(b, turn, 'standard').some((move) => {
    const next = AI.applyMove(b, move);
    const replies = AI.legalMoves(next, enemy, 'standard');
    return replies.length > 0 && replies.every((reply) => hasWinInOne(AI.applyMove(next, reply), turn));
  });
}

const MATE_IN_ONE = [
  { name: '雙車錯', entries: [['K', 'black', 0, 4], ['K', 'red', 9, 5], ['R', 'red', 1, 3], ['R', 'red', 1, 8], ['C', 'black', 7, 8]] },
  { name: '馬後車', entries: [['K', 'black', 0, 4], ['K', 'red', 9, 4], ['P', 'red', 5, 4], ['R', 'red', 1, 3], ['H', 'red', 2, 2]] },
  { name: '橫炮沉底', entries: [['K', 'black', 0, 4], ['K', 'red', 9, 5], ['C', 'red', 2, 8], ['P', 'red', 0, 7], ['R', 'red', 1, 0]] },
  { name: '車馬冷著', entries: [['K', 'black', 0, 4], ['K', 'red', 9, 4], ['P', 'red', 5, 4], ['R', 'red', 2, 0], ['H', 'red', 3, 3]] },
  { name: '臥槽馬', entries: [['K', 'black', 0, 4], ['A', 'black', 0, 3], ['A', 'black', 0, 5], ['K', 'red', 9, 4], ['P', 'red', 5, 4], ['R', 'red', 1, 0], ['H', 'red', 4, 4]] },
  { name: '對側臥槽馬', entries: [['K', 'black', 0, 4], ['A', 'black', 0, 3], ['A', 'black', 0, 5], ['K', 'red', 9, 4], ['P', 'red', 5, 4], ['R', 'red', 1, 8], ['H', 'red', 4, 6]] },
  { name: '大膽穿心', entries: [['K', 'black', 0, 4], ['R', 'black', 0, 3], ['R', 'black', 0, 5], ['K', 'red', 9, 4], ['P', 'red', 5, 4], ['R', 'red', 1, 0], ['R', 'red', 1, 8]] },
  { name: '橫炮海底', entries: [['K', 'black', 0, 4], ['K', 'red', 9, 5], ['C', 'red', 2, 0], ['P', 'red', 0, 1], ['R', 'red', 1, 8]] },
  { name: '悶宮炮', entries: [['K', 'black', 0, 4], ['A', 'black', 0, 3], ['A', 'black', 0, 5], ['R', 'black', 1, 4], ['K', 'red', 9, 5], ['C', 'red', 1, 0]] },
  { name: '馬後砲', entries: [['K', 'black', 0, 4], ['K', 'red', 9, 4], ['H', 'red', 4, 3], ['C', 'red', 3, 4]] },
  { name: '沉底車', entries: [['K', 'black', 0, 4], ['P', 'black', 1, 4], ['K', 'red', 9, 4], ['R', 'red', 2, 0]] },
  { name: '掛角馬', entries: [['K', 'black', 0, 4], ['A', 'black', 0, 3], ['A', 'black', 0, 5], ['K', 'red', 9, 5], ['R', 'red', 1, 0], ['H', 'red', 4, 2]] },
  { name: '兵臨城下', entries: [['K', 'black', 0, 4], ['P', 'black', 0, 3], ['P', 'black', 0, 5], ['K', 'red', 9, 5], ['H', 'red', 3, 3], ['P', 'red', 2, 4]] },
  { name: '貼身車', entries: [['K', 'black', 0, 4], ['P', 'black', 0, 3], ['P', 'black', 0, 5], ['K', 'red', 9, 5], ['R', 'red', 1, 0], ['P', 'red', 2, 4]] },
  { name: '馬炮兵', entries: [['K', 'black', 0, 4], ['K', 'red', 9, 5], ['P', 'red', 4, 4], ['H', 'red', 3, 3], ['R', 'red', 2, 8]] },
  { name: '雙砲鎮宮', entries: [['K', 'black', 0, 4], ['A', 'black', 0, 3], ['A', 'black', 0, 5], ['K', 'red', 9, 5], ['C', 'red', 2, 4], ['C', 'red', 4, 0]] }
];

for (const puzzle of MATE_IN_ONE) {
  test(`tactics win-in-1: ${puzzle.name}`, () => {
    const b = build(puzzle.entries);
    assert.equal(hasWinInOne(b, 'red'), true, 'puzzle must contain a win in one');
    const { next } = solve(puzzle.entries, 'red', { maxDepth: 2, timeMs: 600 });
    assert.equal(AI.legalMoves(next, 'black', 'standard').length, 0);
  });
}

test('tactics win-in-2: 馬擒單王', () => {
  const entries = [['K', 'black', 0, 4], ['K', 'red', 9, 5], ['H', 'red', 2, 1]];
  assert.equal(isForcedWinInTwo(build(entries), 'red'), true);
  const { move, next } = solve(entries, 'red', { maxDepth: 3, timeMs: 900 });
  assert.ok(sameMove(move, { from: { y: 2, x: 1 }, to: { y: 3, x: 3 } }));
  const replies = AI.legalMoves(next, 'black', 'standard');
  assert.ok(replies.length > 0 && replies.every((reply) => hasWinInOne(AI.applyMove(next, reply), 'red')));
  assert.equal(AI.getLastSearchStats().score, 899997);
});

test('tactics win-in-2: 雙車錯右翼', () => {
  const entries = [['K', 'black', 0, 4], ['K', 'red', 9, 4], ['P', 'red', 3, 4], ['R', 'red', 2, 8], ['R', 'red', 2, 1]];
  assert.equal(isForcedWinInTwo(build(entries), 'red'), true);
  const { move } = solve(entries, 'red', { maxDepth: 3, timeMs: 900 });
  assert.equal(moveWinsInTwo(build(entries), 'red', move), true);
});

test('tactics win-in-2: 雙車錯左翼', () => {
  const entries = [['K', 'black', 0, 4], ['K', 'red', 9, 4], ['P', 'red', 3, 4], ['R', 'red', 2, 0], ['R', 'red', 2, 7]];
  assert.equal(isForcedWinInTwo(build(entries), 'red'), true);
  const { move } = solve(entries, 'red', { maxDepth: 3, timeMs: 900 });
  assert.equal(moveWinsInTwo(build(entries), 'red', move), true);
});

test('tactics win-in-2: 車馬二路', () => {
  const entries = [['K', 'black', 0, 4], ['K', 'red', 9, 4], ['P', 'red', 5, 4], ['R', 'red', 2, 2], ['H', 'red', 3, 6]];
  assert.equal(isForcedWinInTwo(build(entries), 'red'), true);
  const { move, next } = solve(entries, 'red', { maxDepth: 3, timeMs: 900 });
  assert.equal(moveWinsInTwo(build(entries), 'red', move), true);
  assert.equal(AI.getLastSearchStats().score, 899997);
  const replies = AI.legalMoves(next, 'black', 'standard');
  assert.ok(replies.length > 0 && replies.every((reply) => hasWinInOne(AI.applyMove(next, reply), 'red')));
});

const WINNING_MATERIAL = [
  {
    name: '白吃車',
    entries: [['K', 'black', 0, 4], ['K', 'red', 9, 5], ['R', 'red', 5, 0], ['R', 'black', 5, 7]],
    from: { y: 5, x: 0 }, to: { y: 5, x: 7 }, kind: 'capture', target: { y: 5, x: 7 }
  },
  {
    name: '馬踏雙車（將車叉）',
    entries: [['K', 'black', 0, 4], ['R', 'black', 2, 8], ['K', 'red', 9, 5], ['H', 'red', 3, 7]],
    from: { y: 3, x: 7 }, to: { y: 1, x: 6 }, kind: 'fork', target: { y: 2, x: 8 }
  },
  {
    name: '釘死車',
    entries: [['K', 'black', 0, 4], ['R', 'black', 0, 8], ['R', 'black', 1, 4], ['K', 'red', 9, 3], ['R', 'red', 5, 4], ['H', 'red', 3, 3]],
    kind: 'forcing', target: { y: 1, x: 4 }
  },
  {
    name: '炮打隔山車',
    entries: [['K', 'black', 0, 4], ['R', 'black', 7, 6], ['P', 'black', 7, 3], ['K', 'red', 9, 5], ['C', 'red', 7, 0]],
    from: { y: 7, x: 0 }, to: { y: 7, x: 6 }, kind: 'capture', target: { y: 7, x: 6 }
  },
  {
    name: '鐵門栓抽車',
    entries: [['K', 'black', 0, 4], ['R', 'black', 0, 6], ['K', 'red', 9, 4], ['P', 'red', 5, 4], ['R', 'red', 2, 0]],
    from: { y: 2, x: 0 }, to: { y: 0, x: 0 }, kind: 'skewer', target: { y: 0, x: 6 }
  },
  {
    name: '馬踏雙子（將炮叉）',
    entries: [['K', 'black', 0, 4], ['C', 'black', 2, 8], ['K', 'red', 9, 5], ['H', 'red', 3, 7]],
    from: { y: 3, x: 7 }, to: { y: 1, x: 6 }, kind: 'fork', target: { y: 2, x: 8 }
  },
  {
    name: '馬踏雙炮',
    entries: [['K', 'black', 0, 4], ['C', 'black', 2, 4], ['C', 'black', 2, 8], ['K', 'red', 9, 5], ['H', 'red', 3, 7]],
    from: { y: 3, x: 7 }, to: { y: 1, x: 6 }, kind: 'fork', target: { y: 2, x: 8 }
  },
  {
    name: '閃將抽車',
    entries: [['K', 'black', 0, 4], ['R', 'black', 4, 2], ['K', 'red', 9, 5], ['R', 'red', 0, 0], ['H', 'red', 0, 2]],
    from: { y: 0, x: 2 }, to: { y: 2, x: 3 }, kind: 'skewer', target: { y: 4, x: 2 }
  },
  {
    name: '馬將抽車',
    entries: [['K', 'black', 0, 4], ['R', 'black', 0, 2], ['K', 'red', 9, 5], ['H', 'red', 4, 4]],
    from: { y: 4, x: 4 }, to: { y: 2, x: 3 }, kind: 'fork', target: { y: 0, x: 2 }
  },
  {
    name: '牽制得車',
    entries: [['K', 'black', 0, 4], ['R', 'black', 0, 2], ['K', 'red', 9, 5], ['R', 'red', 0, 0], ['H', 'red', 2, 1]],
    from: { y: 2, x: 1 }, to: { y: 0, x: 2 }, kind: 'capture', target: { y: 0, x: 2 }
  }
];

for (const puzzle of WINNING_MATERIAL) {
  test(`tactics winning material: ${puzzle.name}`, () => {
    const { b, move, next } = solve(puzzle.entries, 'red', { maxDepth: 4, timeMs: 900 });
    if (puzzle.from) {
      assert.ok(sameMove(move, { from: puzzle.from, to: puzzle.to }), `expected ${JSON.stringify(puzzle.from)} -> ${JSON.stringify(puzzle.to)}`);
    }
    const targetPiece = b[puzzle.target.y]?.[puzzle.target.x];
    assert.ok(targetPiece && targetPiece.c === 'black' && VALUES[targetPiece.t], 'the tactic must win a black piece');
    if (puzzle.kind === 'capture') {
      const after = AI.applyMove(b, move);
      assert.ok(material(after, 'black') <= material(b, 'black') - VALUES[targetPiece.t]);
      return;
    }
    const immediate = AI.applyMove(b, move);
    if (immediate[puzzle.target.y]?.[puzzle.target.x]?.c !== 'black') {
      assert.ok(material(immediate, 'black') <= material(b, 'black') - VALUES[targetPiece.t]);
      return;
    }
    assert.ok(AI.isInCheck('black', next, 'standard'), 'the forcing move must check');
    const replies = AI.legalMoves(next, 'black', 'standard');
    assert.ok(replies.length > 0);
    for (const reply of replies) {
      const after = AI.applyMove(next, reply);
      assert.equal(after[puzzle.target.y]?.[puzzle.target.x]?.t, targetPiece.t, 'the target must remain trapped');
      const capture = AI.legalMoves(after, 'red', 'standard')
        .find((candidate) => candidate.to.y === puzzle.target.y && candidate.to.x === puzzle.target.x);
      assert.ok(capture, 'red must be able to collect the target after every reply');
      const won = AI.applyMove(after, capture);
      assert.ok(material(won, 'black') <= material(after, 'black') - VALUES[targetPiece.t]);
    }
  });
}

test('tactics defense: 只有一個安全防守', () => {
  const entries = [['K', 'black', 0, 4], ['K', 'red', 9, 5], ['R', 'red', 2, 0], ['H', 'red', 3, 4]];
  const b = build(entries);
  const safe = AI.legalMoves(b, 'black', 'standard').filter((move) => {
    const next = AI.applyMove(b, move);
    return !AI.legalMoves(next, 'red', 'standard').some((reply) => isMate(AI.applyMove(next, reply), 'black'));
  });
  assert.equal(safe.length, 1);
  const move = AI.chooseMove(b, 'black', 'standard', 'normal', { maxDepth: 2, nodeLimit: 120000, timeMs: 1000 });
  assert.ok(sameMove(move, safe[0]));
});

test('tactics material: 兵將軍捉車', () => {
  const entries = [['K', 'black', 0, 4], ['R', 'black', 1, 5], ['K', 'red', 9, 4], ['H', 'red', 3, 3], ['P', 'red', 2, 4]];
  const { b, move, next } = solve(entries, 'red', { maxDepth: 4, timeMs: 900 });
  assert.ok(sameMove(move, { from: { y: 2, x: 4 }, to: { y: 1, x: 4 } }));
  const replies = AI.legalMoves(next, 'black', 'standard');
  assert.ok(replies.length > 0);
  for (const reply of replies) {
    const after = AI.applyMove(next, reply);
    let rook = null;
    for (let y = 0; y < 10; y++) {
      for (let x = 0; x < 9; x++) if (after[y][x]?.t === 'R' && after[y][x].c === 'black') rook = { y, x };
    }
    assert.ok(rook, 'black rook must still be on the board after the reply');
    const capture = AI.legalMoves(after, 'red', 'standard').find((candidate) => candidate.to.y === rook.y && candidate.to.x === rook.x);
    assert.ok(capture, `red must capture the rook after ${JSON.stringify(reply)}`);
    const won = AI.applyMove(after, capture);
    assert.ok(material(won, 'black') <= material(after, 'black') - VALUES.R);
  }
  assert.ok(material(next, 'black') === material(b, 'black'));
});

test('tactics defense: 不貪吃受保護的兵', () => {
  const entries = [['K', 'black', 0, 4], ['K', 'red', 9, 4], ['P', 'red', 5, 4], ['R', 'red', 9, 0], ['P', 'black', 5, 0], ['R', 'black', 4, 0]];
  const { move } = solve(entries, 'red', { maxDepth: 1, timeMs: 900, quiescenceDepth: 4 });
  assert.equal(sameMove(move, { from: { y: 9, x: 0 }, to: { y: 5, x: 0 } }), false);
});

for (const puzzle of [
  { name: '解悶宮（右）', entries: [['K', 'black', 0, 4], ['A', 'black', 0, 3], ['A', 'black', 0, 5], ['A', 'black', 1, 4], ['P', 'black', 2, 3], ['K', 'red', 9, 5], ['C', 'red', 1, 0]] },
  { name: '解悶宮（左）', entries: [['K', 'black', 0, 4], ['A', 'black', 0, 3], ['A', 'black', 0, 5], ['A', 'black', 1, 4], ['P', 'black', 2, 5], ['K', 'red', 9, 5], ['C', 'red', 1, 8]] }
]) {
  test(`tactics defense: ${puzzle.name}`, () => {
    const b = build(puzzle.entries);
    const safe = AI.legalMoves(b, 'black', 'standard').filter((move) => {
      const next = AI.applyMove(b, move);
      return !AI.legalMoves(next, 'red', 'standard').some((reply) => isMate(AI.applyMove(next, reply), 'black'));
    });
    assert.equal(safe.length, 1, 'the position must have exactly one safe defense');
    const { move } = solve(puzzle.entries, 'black', { maxDepth: 2, timeMs: 900 });
    assert.ok(sameMove(move, safe[0]));
  });
}

test('tactics defense: 不貪吃受保護的炮', () => {
  const entries = [['K', 'black', 0, 4], ['K', 'red', 9, 5], ['C', 'black', 5, 0], ['H', 'black', 3, 1], ['R', 'red', 9, 0]];
  const { move } = solve(entries, 'red', { maxDepth: 1, timeMs: 900, quiescenceDepth: 4 });
  assert.equal(sameMove(move, { from: { y: 9, x: 0 }, to: { y: 5, x: 0 } }), false);
});

test('tactics endgame: 困斃取勝', () => {
  const entries = [['K', 'black', 0, 4], ['K', 'red', 9, 5], ['R', 'red', 3, 2], ['R', 'red', 1, 8]];
  const b = build(entries);
  assert.equal(AI.legalMoves(b, 'black', 'standard').length, 1);
  const move = AI.chooseMove(b, 'red', 'standard', 'easy', { nodeLimit: 1, timeMs: 500 });
  const next = AI.applyMove(b, move);
  assert.equal(AI.legalMoves(next, 'black', 'standard').length, 0);
  assert.equal(AI.isInCheck('black', next, 'standard'), false);
});
