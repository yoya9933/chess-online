import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
await import(pathToFileURL(path.join(ROOT, 'public/ai-core.js')).href);
const AI = globalThis.ChuheAI;

function pathToFileURL(file) {
  return new URL(`file:///${file.replace(/\\/g, '/')}`);
}

const BACK_ROW = ['R', 'H', 'E', 'A', 'K', 'A', 'E', 'H', 'R'];
const PIECE_VALUE = { K: 100000, R: 900, C: 450, H: 400, E: 220, A: 220, P: 120 };
const PAIRINGS = [
  ['easy', 'normal'],
  ['normal', 'hard'],
  ['easy', 'hard']
];

const OPENINGS = [
  [],
  [{ from: { y: 7, x: 7 }, to: { y: 7, x: 4 } }, { from: { y: 0, x: 7 }, to: { y: 2, x: 6 } }],
  [{ from: { y: 6, x: 2 }, to: { y: 5, x: 2 } }, { from: { y: 3, x: 6 }, to: { y: 4, x: 6 } }],
  [{ from: { y: 9, x: 7 }, to: { y: 7, x: 6 } }, { from: { y: 0, x: 1 }, to: { y: 2, x: 2 } }],
  [{ from: { y: 7, x: 1 }, to: { y: 7, x: 4 } }, { from: { y: 0, x: 7 }, to: { y: 2, x: 6 } }]
];

function parseArgs(argv) {
  const args = {
    games: 2,
    maxPlies: 80,
    seed: 20270101,
    timeMs: null,
    maxDepth: null,
    nodeLimit: null,
    quiet: false,
    json: false,
    assert: true
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = argv[i + 1];
    const take = () => { i++; return next; };
    if (arg === '--games') args.games = Math.max(2, Number(take()) || args.games);
    else if (arg === '--max-plies') args.maxPlies = Math.max(10, Number(take()) || args.maxPlies);
    else if (arg === '--seed') args.seed = Number(take()) || args.seed;
    else if (arg === '--time-ms') args.timeMs = Math.max(10, Number(take()) || args.timeMs);
    else if (arg === '--max-depth') args.maxDepth = Math.max(1, Number(take()) || 3);
    else if (arg === '--node-limit') args.nodeLimit = Math.max(100, Number(take()) || 10000);
    else if (arg === '--quiet') args.quiet = true;
    else if (arg === '--json') args.json = true;
    else if (arg === '--no-assert') args.assert = false;
    else if (arg === '--help' || arg === '-h') {
      console.log('Usage: node scripts/ai-benchmark.mjs [--games N] [--max-plies N] [--seed N] [--time-ms N] [--max-depth N] [--node-limit N] [--json] [--quiet] [--no-assert]');
      process.exit(0);
    }
  }
  if (args.games % 2) args.games += 1;
  return args;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a += 0x6D2B79F5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function initialState() {
  const board = Array.from({ length: 10 }, () => Array(9).fill(null));
  BACK_ROW.forEach((type, x) => {
    board[0][x] = { t: type, c: 'black' };
    board[9][x] = { t: type, c: 'red' };
  });
  [1, 7].forEach((x) => { board[2][x] = { t: 'C', c: 'black' }; board[7][x] = { t: 'C', c: 'red' }; });
  [0, 2, 4, 6, 8].forEach((x) => { board[3][x] = { t: 'P', c: 'black' }; board[6][x] = { t: 'P', c: 'red' }; });
  return board;
}

function sameMove(a, b) {
  return a?.from?.y === b?.from?.y && a?.from?.x === b?.from?.x && a?.to?.y === b?.to?.y && a?.to?.x === b?.to?.x;
}

function effectiveOverrides(args, profile) {
  const base = AI.profiles[profile];
  const overrides = {};
  if (args.timeMs) overrides.timeMs = Math.min(base.timeMs, args.timeMs);
  if (args.maxDepth) overrides.maxDepth = Math.min(base.maxDepth, args.maxDepth);
  if (args.nodeLimit) overrides.nodeLimit = Math.min(base.nodeLimit, args.nodeLimit);
  return overrides;
}

function effectiveTimeMs(args, profile) {
  return args.timeMs ? Math.min(AI.profiles[profile].timeMs, args.timeMs) : AI.profiles[profile].timeMs;
}

function material(board, color) {
  let total = 0;
  for (const row of board) for (const piece of row) {
    if (piece?.c === color && PIECE_VALUE[piece.t]) total += PIECE_VALUE[piece.t];
  }
  return total;
}

function createStats(profiles) {
  const stats = {};
  for (const profile of profiles) {
    stats[profile] = {
      games: 0,
      moves: 0,
      totalMs: 0,
      maxMoveMs: 0,
      nodes: 0,
      qNodes: 0,
      completedDepth: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      illegalMoves: 0,
      slowMoves: 0
    };
  }
  return stats;
}

function playGame(args, redProfile, blackProfile, openingIndex, overrideMap) {
  const board = initialState();
  const opening = OPENINGS[openingIndex % OPENINGS.length];
  const stats = createStats([redProfile, blackProfile]);
  for (let i = 0; i < opening.length; i++) {
    const expected = i % 2 === 0 ? 'red' : 'black';
    const legal = AI.legalMoves(board, expected, 'standard');
    if (!legal.some((move) => sameMove(move, opening[i]))) throw new Error(`Invalid benchmark opening at ply ${i}`);
    const next = AI.applyMove(board, opening[i]);
    for (let y = 0; y < 10; y++) for (let x = 0; x < 9; x++) board[y][x] = next[y][x];
  }

  let turn = opening.length % 2 === 0 ? 'red' : 'black';
  let plies = opening.length;
  let winner = null;
  let reason = null;
  let lastMove = null;
  const moveLog = [];

  while (plies < args.maxPlies) {
    const profile = turn === 'red' ? redProfile : blackProfile;
    const legal = AI.legalMoves(board, turn, 'standard');
    if (!legal.length) {
      winner = turn === 'red' ? 'black' : 'red';
      reason = AI.isInCheck(turn, board, 'standard') ? 'checkmate' : 'stalemate';
      break;
    }
    const started = performance.now();
    const move = AI.chooseMove(board, turn, 'standard', profile, overrideMap[profile]);
    const wallMs = performance.now() - started;
    const search = AI.getLastSearchStats() || {};
    const effectiveTime = effectiveTimeMs(args, profile);
    const stat = stats[profile];
    stat.moves += 1;
    stat.totalMs += search.elapsedMs ?? wallMs;
    stat.maxMoveMs = Math.max(stat.maxMoveMs, wallMs);
    stat.nodes += search.nodes || 0;
    stat.qNodes += search.qNodes || 0;
    stat.completedDepth += search.completedDepth || 0;
    if (!move || !legal.some((candidate) => sameMove(candidate, move))) {
      stat.illegalMoves += 1;
      throw new Error(`${profile} produced an illegal move at ply ${plies}`);
    }
    if (wallMs > effectiveTime + 400) stat.slowMoves += 1;

    const next = AI.applyMove(board, move);
    for (let y = 0; y < 10; y++) for (let x = 0; x < 9; x++) board[y][x] = next[y][x];
    lastMove = move;
    moveLog.push(`${turn[0]}:${move.from.y}${move.from.x}-${move.to.y}${move.to.x}`);
    plies += 1;
    turn = turn === 'red' ? 'black' : 'red';

    const replies = AI.legalMoves(board, turn, 'standard');
    if (!replies.length) {
      winner = turn === 'red' ? 'black' : 'red';
      reason = AI.isInCheck(turn, board, 'standard') ? 'checkmate' : 'stalemate';
      break;
    }
  }

  let scoreRed = AI.evaluate(board, 'red', 'standard');
  if (!winner) {
    const redMaterial = material(board, 'red');
    const blackMaterial = material(board, 'black');
    const diff = Math.max(Math.abs(redMaterial - blackMaterial), Math.abs(scoreRed));
    if (Math.abs(scoreRed) <= 40 && Math.abs(redMaterial - blackMaterial) <= 120) {
      winner = 'draw';
      reason = 'adjudicated-draw';
    } else {
      winner = scoreRed > 0 ? 'red' : (scoreRed < 0 ? 'black' : (redMaterial >= blackMaterial ? 'red' : 'black'));
      reason = 'adjudicated-material';
    }
  } else if (winner === 'red') {
    scoreRed = 900000;
  } else {
    scoreRed = -900000;
  }

  const redStat = stats[redProfile];
  const blackStat = stats[blackProfile];
  if (redProfile === blackProfile) {
    redStat.draws += 1;
  } else if (winner === 'draw') {
    redStat.draws += 1;
    blackStat.draws += 1;
  } else {
    const winnerProfile = winner === 'red' ? redProfile : blackProfile;
    const loserProfile = winner === 'red' ? blackProfile : redProfile;
    stats[winnerProfile].wins += 1;
    stats[loserProfile].losses += 1;
  }
  redStat.games += 1;
  blackStat.games += 1;
  return { redProfile, blackProfile, winner, reason, plies, lastMove, moveLog, scoreRed, stats };
}

function aggregate(games, profiles) {
  const combined = {};
  for (const profile of profiles) {
    let moves = 0, totalMs = 0, maxMoveMs = 0, nodes = 0, qNodes = 0, depth = 0, wins = 0, losses = 0, draws = 0, illegalMoves = 0, slowMoves = 0;
    for (const game of games) {
      const stat = game.stats[profile];
      moves += stat.moves;
      totalMs += stat.totalMs;
      maxMoveMs = Math.max(maxMoveMs, stat.maxMoveMs);
      nodes += stat.nodes;
      qNodes += stat.qNodes;
      depth += stat.completedDepth;
      wins += stat.wins;
      losses += stat.losses;
      draws += stat.draws;
      illegalMoves += stat.illegalMoves;
      slowMoves += stat.slowMoves;
    }
    combined[profile] = {
      games: games.length,
      wins,
      losses,
      draws,
      scoreRate: wins + losses + draws ? (wins + 0.5 * draws) / (wins + losses + draws) : 0,
      moves,
      avgMs: moves ? totalMs / moves : 0,
      maxMoveMs,
      avgNodes: moves ? nodes / moves : 0,
      avgQNodes: moves ? qNodes / moves : 0,
      avgCompletedDepth: moves ? depth / moves : 0,
      illegalMoves,
      slowMoves
    };
  }
  return combined;
}

const args = parseArgs(process.argv.slice(2));
const originalRandom = Math.random;
Math.random = mulberry32(args.seed);
const overrideMap = {
  easy: effectiveOverrides(args, 'easy'),
  normal: effectiveOverrides(args, 'normal'),
  hard: effectiveOverrides(args, 'hard')
};
const report = {
  config: { gamesPerPairing: args.games, maxPlies: args.maxPlies, seed: args.seed, timeMs: args.timeMs ?? 'profile defaults', maxDepth: args.maxDepth ?? 'profile defaults', nodeLimit: args.nodeLimit ?? 'profile defaults', openings: OPENINGS.length },
  pairings: [],
  profiles: {},
  games: []
};

try {
  const startedAt = performance.now();
  for (const [lower, higher] of PAIRINGS) {
    const pairingGames = [];
    for (let gameIndex = 0; gameIndex < args.games; gameIndex++) {
      const higherIsRed = gameIndex % 2 === 0;
      const red = higherIsRed ? higher : lower;
      const black = higherIsRed ? lower : higher;
      const result = playGame(args, red, black, gameIndex + report.games.length, overrideMap);
      report.games.push(result);
      pairingGames.push(result);
      if (!args.quiet && !args.json) {
        console.log(`${lower} vs ${higher} [${gameIndex + 1}/${args.games}] red=${red} black=${black} -> ${result.winner} (${result.reason}) in ${result.plies} plies`);
      }
    }
    const combined = aggregate(pairingGames, [lower, higher]);
    const lowerScore = combined[lower].scoreRate;
    const higherScore = combined[higher].scoreRate;
    report.pairings.push({ lower, higher, lowerScore, higherScore, higherWinsMore: higherScore > lowerScore, games: pairingGames.length, profiles: { [lower]: combined[lower], [higher]: combined[higher] } });
  }
  for (const profile of ['easy', 'normal', 'hard']) {
    const profileGames = report.games.filter((game) => game.redProfile === profile || game.blackProfile === profile);
    report.profiles[profile] = aggregate(profileGames, [profile])[profile];
  }
  report.elapsedMs = Math.round(performance.now() - startedAt);
} finally {
  Math.random = originalRandom;
}

const failed = [];
for (const pairing of report.pairings) {
  if (!pairing.higherWinsMore) failed.push(`${pairing.higher} (${(pairing.higherScore * 100).toFixed(1)}%) did not outscore ${pairing.lower} (${(pairing.lowerScore * 100).toFixed(1)}%)`);
  for (const [profile, data] of Object.entries(pairing.profiles)) {
    if (data.illegalMoves > 0) failed.push(`${profile} made ${data.illegalMoves} illegal moves`);
    if (data.slowMoves > 0) failed.push(`${profile} exceeded the time cap ${data.slowMoves} times`);
  }
}

if (args.json) {
  console.log(JSON.stringify({ ...report, failed }, null, 2));
} else {
  console.log('\nAI benchmark summary');
  console.log(`config: games/pairing=${args.games}, maxPlies=${args.maxPlies}, seed=${args.seed}, timeMs=${args.timeMs ? `<=${args.timeMs}` : 'profile defaults'}, maxDepth=${args.maxDepth ? `<=${args.maxDepth}` : 'profile defaults'}, nodeLimit=${args.nodeLimit ? `<=${args.nodeLimit}` : 'profile defaults'}, elapsed=${report.elapsedMs}ms`);
  for (const pairing of report.pairings) {
    console.log(`\n${pairing.lower} vs ${pairing.higher} (${pairing.games} games):`);
    for (const level of [pairing.lower, pairing.higher]) {
      const data = pairing.profiles[level];
      console.log(`  ${level.padEnd(6)} score=${(data.scoreRate * 100).toFixed(1)}% W-L-D=${data.wins}-${data.losses}-${data.draws} avgMs=${data.avgMs.toFixed(1)} maxMs=${data.maxMoveMs.toFixed(1)} avgNodes=${Math.round(data.avgNodes)} avgQNodes=${Math.round(data.avgQNodes)} depth=${data.avgCompletedDepth.toFixed(2)} illegal=${data.illegalMoves} slow=${data.slowMoves}`);
    }
  }
  console.log('\nOverall per profile:');
  for (const level of ['easy', 'normal', 'hard']) {
    const data = report.profiles[level];
    console.log(`  ${level.padEnd(6)} games=${report.games.filter((game) => game.redProfile === level || game.blackProfile === level).length} score=${(data.scoreRate * 100).toFixed(1)}% W-L-D=${data.wins}-${data.losses}-${data.draws} avgMs=${data.avgMs.toFixed(1)} maxMs=${data.maxMoveMs.toFixed(1)} avgNodes=${Math.round(data.avgNodes)} avgQNodes=${Math.round(data.avgQNodes)} depth=${data.avgCompletedDepth.toFixed(2)} illegal=${data.illegalMoves} slow=${data.slowMoves}`);
  }
  if (failed.length) {
    console.log('\nAssertion failures:');
    for (const item of failed) console.log(`  - ${item}`);
  } else if (args.assert) {
    console.log('\nAssertions OK: all higher profiles outscored lower profiles with no illegal or slow moves.');
  }
}

if (args.assert && failed.length) process.exit(1);
