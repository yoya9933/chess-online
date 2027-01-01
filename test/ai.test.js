import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

await import('../public/ai-core.js');
const AI = globalThis.ChuheAI;

function emptyBoard() {
  const b = Array.from({ length: 10 }, () => Array(9).fill(null));
  b[9][4] = { t: 'K', c: 'red' };
  b[0][4] = { t: 'K', c: 'black' };
  b[5][4] = { t: 'P', c: 'red' }; // keep the generals from facing each other
  return b;
}

function board() {
  const b = emptyBoard();
  b[9][0] = { t: 'R', c: 'red' };
  b[1][0] = { t: 'P', c: 'black' };
  b[2][7] = { t: 'H', c: 'black' };
  return b;
}

function sameMove(a, b) {
  return a?.from?.x === b?.from?.x && a?.from?.y === b?.from?.y &&
    a?.to?.x === b?.to?.x && a?.to?.y === b?.to?.y;
}

function hasMove(list, from, to) {
  return list.some((move) => sameMove(move, { from, to }));
}

test('AI exposes evaluation and returns a legal iterative alpha-beta move', () => {
  const b = board();
  assert.equal(typeof AI.evaluate, 'function');
  assert.equal(typeof AI.chooseMove, 'function');
  assert.equal(typeof AI.getLastSearchStats, 'function');
  assert.equal(typeof AI.evaluate(b, 'red', 'standard'), 'number');
  const move = AI.chooseMove(b, 'red', 'standard', 'normal', {
    maxDepth: 3,
    nodeLimit: 24000,
    timeMs: 1000,
    quiescenceDepth: 2
  });
  assert.ok(move);
  assert.ok(AI.legalMoves(b, 'red', 'standard').some((candidate) => sameMove(candidate, move)));
  const stats = AI.getLastSearchStats();
  assert.ok(stats.completedDepth >= 2);
  assert.ok(stats.nodes > 0);
  assert.ok(stats.qNodes > 0);
  assert.ok(stats.ttSize > 0);
  assert.ok(stats.ttStores > 0);
  assert.equal(stats.moveGenerator, 'piece-directed');
});

test('AI 3.1 profiles raise search ceilings without increasing think-time caps', () => {
  assert.ok(AI.profiles.normal.maxDepth >= 6);
  assert.ok(AI.profiles.hard.maxDepth >= 9);
  assert.equal(AI.profiles.normal.timeMs, 320);
  assert.equal(AI.profiles.hard.timeMs, 850);
  assert.ok(AI.profiles.hard.nodeLimit > AI.profiles.normal.nodeLimit);
  assert.ok(AI.profiles.hard.quiescenceDepth > AI.profiles.normal.quiescenceDepth);
});

test('piece-directed generator preserves rook blockers and cannon screens', () => {
  const rookBoard = emptyBoard();
  rookBoard[7][4] = { t: 'R', c: 'red' };
  rookBoard[7][2] = { t: 'P', c: 'black' };
  rookBoard[7][6] = { t: 'P', c: 'red' };
  const rookMoves = AI.legalMoves(rookBoard, 'red', 'standard');
  assert.ok(hasMove(rookMoves, { y: 7, x: 4 }, { y: 7, x: 2 }));
  assert.ok(hasMove(rookMoves, { y: 7, x: 4 }, { y: 7, x: 3 }));
  assert.equal(hasMove(rookMoves, { y: 7, x: 4 }, { y: 7, x: 1 }), false);
  assert.equal(hasMove(rookMoves, { y: 7, x: 4 }, { y: 7, x: 6 }), false);

  const cannonBoard = emptyBoard();
  cannonBoard[7][4] = { t: 'C', c: 'red' };
  cannonBoard[7][3] = { t: 'P', c: 'red' };
  cannonBoard[7][1] = { t: 'R', c: 'black' };
  const cannonMoves = AI.legalMoves(cannonBoard, 'red', 'standard');
  assert.ok(hasMove(cannonMoves, { y: 7, x: 4 }, { y: 7, x: 1 }));
  assert.equal(hasMove(cannonMoves, { y: 7, x: 4 }, { y: 7, x: 2 }), false);
  assert.ok(hasMove(cannonMoves, { y: 7, x: 4 }, { y: 7, x: 5 }));
});

test('search board copies share untouched pieces but never mutate the input board', () => {
  const b = board();
  const originalKing = b[0][4];
  const originalRook = b[9][0];
  const next = AI.applyMove(b, { from: { y: 9, x: 0 }, to: { y: 8, x: 0 } });
  assert.equal(next[0][4], originalKing);
  assert.notEqual(next[8][0], originalRook);
  assert.equal(b[9][0], originalRook);
  assert.equal(b[8][0], null);
});

test('piece-square tables reward useful horse centralization', () => {
  const edge = emptyBoard();
  const center = emptyBoard();
  edge[7][0] = { t: 'H', c: 'red' };
  center[7][4] = { t: 'H', c: 'red' };
  assert.ok(AI.evaluate(center, 'red', 'standard') > AI.evaluate(edge, 'red', 'standard'));
});

test('quiescence search sees an immediate recapture beyond the nominal leaf', () => {
  const b = emptyBoard();
  b[9][0] = { t: 'R', c: 'red' };
  b[5][0] = { t: 'P', c: 'black' };
  b[4][0] = { t: 'R', c: 'black' };
  const poisoned = { from: { y: 9, x: 0 }, to: { y: 5, x: 0 } };
  assert.ok(AI.legalMoves(b, 'red', 'standard').some((candidate) => sameMove(candidate, poisoned)));
  const move = AI.chooseMove(b, 'red', 'standard', 'normal', {
    maxDepth: 1,
    nodeLimit: 30000,
    timeMs: 1000,
    quiescenceDepth: 4
  });
  assert.ok(move);
  assert.equal(sameMove(move, poisoned), false);
  assert.ok(AI.getLastSearchStats().qNodes > 0);
});

test('difficulty modes and search diagnostics are wired in the UI', () => {
  const client = readFileSync(new URL('../public/ai-client.js', import.meta.url), 'utf8');
  assert.match(client, /簡單/);
  assert.match(client, /普通/);
  assert.match(client, /困難/);
  assert.match(client, /chooseMove/);
  assert.match(client, /lastSearch/);
  assert.match(client, /profiles/);
});

test('standard solo AI opening book supports transpositions and repeated-game variety', () => {
  const client = readFileSync(new URL('../public/ai-client.js', import.meta.url), 'utf8');
  assert.match(client, /const OPENING_BOOK/);
  assert.match(client, /炮二平五/);
  assert.match(client, /馬二進三/);
  assert.match(client, /兵七進一/);
  assert.match(client, /相三進五/);
  assert.match(client, /function historyBookKey/);
  assert.match(client, /function matchedOpeningLines/);
  assert.match(client, /const seen = new Set\(played\)/);
  assert.match(client, /keys\.every\(\(key\) => seen\.has\(key\)\)/);
  assert.match(client, /const BOOK_MEMORY_KEY = 'xiangqi-ai-opening-memory'/);
  assert.match(client, /repeatFactor = difficulty === 'hard' \? 0\.25 : 0/);
  assert.match(client, /matchedBy: transposed \? 'transposition' : 'sequence'/);
  assert.match(client, /function openingBookMove/);
  assert.match(client, /state\.variant \|\| 'standard'\) !== 'standard'/);
  assert.match(client, /difficulty === 'hard' \? 2 : difficulty === 'normal' \? 3/);
  assert.match(client, /if \(bookChoice\) return finishMove/);
  assert.match(client, /new Worker\('\/ai-worker.js'\)/);
  assert.match(client, /source: 'opening-book'/);
  assert.match(client, /openingBookLines/);
});

test('solo AI breaks repeated checking loops without suppressing checkmate', () => {
  const client = readFileSync(new URL('../public/ai-client.js', import.meta.url), 'utf8');
  assert.match(client, /function repeatedCheckingPosition/);
  assert.match(client, /state\.history/);
  assert.match(client, /legalMoves\(next, nextTurn, variant\)\.length === 0/);
  assert.match(client, /repeats >= 2/);
  assert.match(client, /alternative\.score >= originalScore - 120/);
  assert.match(client, /avoidPerpetualCheck\(proposed, aiColor\)/);
});

test('AI 3.1 uses piece-directed generation instead of testing all 90 destinations', () => {
  const core = readFileSync(new URL('../public/ai-core.js', import.meta.url), 'utf8');
  assert.match(core, /function candidateTargets/);
  assert.match(core, /function rayTargets/);
  assert.match(core, /for \(const to of candidateTargets/);
  assert.doesNotMatch(core, /for \(let ty = 0; ty < 10; ty\+\+\)/);
  assert.match(core, /const clone = \(b\) => b\.map\(\(r\) => r\.slice\(\)\)/);
});

test('AI 3.x source keeps iterative deepening, TT, quiescence and move ordering', () => {
  const core = readFileSync(new URL('../public/ai-core.js', import.meta.url), 'utf8');
  assert.match(core, /for \(let depth = 1; depth <= profile\.maxDepth; depth\+\+\)/);
  assert.match(core, /function positionKey/);
  assert.match(core, /new Map\(\)/);
  assert.match(core, /function quiescence/);
  assert.match(core, /function orderMoves/);
  assert.match(core, /const PST/);
});

test('Jieqi simulation and evaluation never use the hidden true type before reveal', () => {
  const rookSecret = board();
  const pawnSecret = board();
  rookSecret[6][0] = { t: 'R', o: 'P', c: 'red', h: true };
  pawnSecret[6][0] = { t: 'P', o: 'P', c: 'red', h: true };

  assert.equal(AI.evaluate(rookSecret, 'red', 'jieqi'), AI.evaluate(pawnSecret, 'red', 'jieqi'));

  const next = AI.applyMove(rookSecret, { from: { y: 6, x: 0 }, to: { y: 5, x: 0 } });
  assert.equal(next[5][0].t, 'P');
  assert.equal(next[5][0].h, false);

  const options = { maxDepth: 2, nodeLimit: 12000, timeMs: 1000, quiescenceDepth: 2 };
  const a = AI.chooseMove(rookSecret, 'red', 'jieqi', 'normal', options);
  const b = AI.chooseMove(pawnSecret, 'red', 'jieqi', 'normal', options);
  assert.ok(a && b);
  assert.ok(sameMove(a, b));
});
function endgame() {
  const b = Array.from({ length: 10 }, () => Array(9).fill(null));
  b[0][4] = { t: 'K', c: 'black' };
  b[9][5] = { t: 'K', c: 'red' };
  return b;
}

test('quiet stalemate wins even on easy and before the first full iteration', () => {
  const b = endgame();
  b[3][2] = b[1][8] = { t: 'R', c: 'red' };
  assert.equal(AI.legalMoves(b, 'black').length, 1);
  const move = AI.chooseMove(b, 'red', 'standard', 'easy', { nodeLimit: 1, timeMs: 500 });
  const next = AI.applyMove(b, move);
  assert.equal(AI.legalMoves(next, 'black').length, 0);
  assert.equal(AI.isInCheck('black', next), false);
  assert.equal(AI.getLastSearchStats().score, 899999);
});

test('direct checkmate takes precedence over material at every difficulty', () => {
  const b = endgame();
  b[1][3] = b[1][8] = { t: 'R', c: 'red' };
  b[7][8] = { t: 'C', c: 'black' };
  for (const difficulty of ['easy', 'normal', 'hard']) {
    const move = AI.chooseMove(b, 'red', 'standard', difficulty);
    const next = AI.applyMove(b, move);
    assert.equal(AI.isInCheck('black', next), true);
    assert.equal(AI.legalMoves(next, 'black').length, 0);
    assert.equal(AI.getLastSearchStats().score, 899999);
  }
});

test('two-move win is forced against every reply and input remains intact', () => {
  const b = endgame();
  b[2][1] = { t: 'H', c: 'red' };
  const before = structuredClone(b);
  const move = AI.chooseMove(b, 'red', 'standard', 'normal', { maxDepth: 3, timeMs: 1000 });
  assert.ok(sameMove(move, { from: { x:1,y:2 }, to: { x:3,y:3 } }));
  assert.equal(AI.getLastSearchStats().score, 899997);
  const next = AI.applyMove(b, move);
  const replies = AI.legalMoves(next, 'black');
  assert.ok(replies.length);
  for (const reply of replies) {
    const after = AI.applyMove(next, reply);
    assert.ok(AI.legalMoves(after, 'red').some(m => !AI.legalMoves(AI.applyMove(after, m), 'black').length));
  }
  assert.deepEqual(b, before);
});

test('only safe defense avoids an immediate loss', () => {
  const b = endgame();
  b[2][0] = { t: 'R', c: 'red' };
  b[3][4] = { t: 'H', c: 'red' };
  const safe = AI.legalMoves(b, 'black').filter(m => {
    const next = AI.applyMove(b, m);
    return !AI.legalMoves(next, 'red').some(reply => !AI.legalMoves(AI.applyMove(next, reply), 'black').length);
  });
  assert.equal(safe.length, 1);
  assert.ok(sameMove(AI.chooseMove(b, 'black', 'standard', 'normal', { maxDepth: 2, timeMs: 1000 }), safe[0]));
});

test('time and node cutoffs return a legal move with bounded work', () => {
  const b = board();
  for (const limits of [{ timeMs: 15 }, { nodeLimit: 5 }]) {
    const choice = AI.chooseMove(b, 'red', 'standard', 'hard', { ...limits, maxDepth: 20 });
    const stats = AI.getLastSearchStats();
    assert.ok(AI.legalMoves(b, 'red').some(m => sameMove(choice, m)));
    assert.equal(stats.aborted, true);
    assert.ok(stats.elapsedMs < 250);
    if (limits.nodeLimit) assert.ok(stats.nodes <= limits.nodeLimit);
  }
});
