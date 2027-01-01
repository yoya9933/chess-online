// Both the browser and the Worker use the actual sequence of played positions.
export function positionKey(state) {
  const board = state.board.map(row => row.map(p => !p ? '.' :
    p.c[0] + (p.h ? 'h' + p.o : p.t)).join(',')).join('/');
  return [state.variant || 'standard', state.turn, board].join('|');
}

const other = side => side === 'red' ? 'black' : 'red';
const same = (a, b) => a && b && a.x === b.x && a.y === b.y;

// Only penalize an unambiguous chase. The same undefended piece must flee
// each time. Exchanges, checks, kings, pawns and covered pieces are excluded.
function continuousChase(cycle, side, legal) {
  let expected, firstTarget;
  for (let i = 0; i < cycle.length; i++) {
    const { position, mover, gives_check } = cycle[i];
    if (mover !== side) continue;
    if (!position || gives_check) return false;
    const reply = cycle[(i + 1) % cycle.length].position;
    const from = position.lastAction?.to;
    const to = reply?.lastAction?.from;
    if (!from || !to || (expected && !same(expected, to))) return false;
    firstTarget ||= to;
    const { board, variant } = position;
    const attacker = board[from.y][from.x], target = board[to.y][to.x];
    if ([attacker, target].some(p => !p || p.h || p.t === 'K' || p.t === 'P')) return false;
    if (!legal(side, from, to, board, variant) || legal(other(side), to, from, board, variant)) return false;
    expected = reply.lastAction.to;
    if (legal(side, from, expected, reply.board, variant)) return false;
    const taken = board.map(row => row.slice());
    taken[to.y][to.x] = attacker;
    taken[from.y][from.x] = null;
    for (let y = 0; y < 10; y++) for (let x = 0; x < 9; x++) {
      if (taken[y][x]?.c === other(side) && legal(other(side), {x,y}, to, taken, variant)) return false;
    }
  }
  return Boolean(same(expected, firstTarget));
}

export function classifyRepetition(entries, legal) {
  if (!Array.isArray(entries) || entries.length < 3) return null;
  let count = 0;
  for (let i = entries.length - 1; i >= 0; i--) {
    if (entries[i].position_key !== entries.at(-1).position_key || ++count < 3) continue;
    const cycle = entries.slice(i + 1);
    const sides = ['red', 'black'];
    const checking = sides.filter(side => {
      const turns = cycle.filter(entry => entry.mover === side);
      return turns.length && turns.every(entry => Number(entry.gives_check) === 1);
    });
    const offenders = checking.length || !legal ? checking : sides.filter(side => continuousChase(cycle, side, legal));
    if (offenders.length === 1) {
      const loser = offenders[0];
      return { type: checking.length ? 'long-check' : 'long-chase', winner: other(loser), loser };
    }
    return { type: 'repetition', winner: null, loser: null };
  }
  return null;
}

export function repeatedResult(history, inCheck, legal) {
  if (history.length < 10) return null;
  const key = positionKey(history.at(-1).position);
  const entries = [];
  let count = 0;
  // Index zero is the setup snapshot. A capture or reveal cannot be reversed.
  for (let i = history.length - 1; i > 0; i--) {
    const { position } = history[i];
    const position_key = positionKey(position);
    entries.push({ position, position_key, mover: other(position.turn) });
    if (position_key === key && ++count === 3) {
      for (const entry of entries) {
        const p = entry.position;
        entry.gives_check = inCheck(p.turn, p.board, p.variant);
      }
      return classifyRepetition(entries.reverse(), legal);
    }
    if (position.lastAction?.capture || position.lastAction?.reveal) break;
  }
  return null;
}

if (typeof window !== 'undefined') window.ChuheRepeatedResult = repeatedResult;
