(() => {
  if (!globalThis.ChuheAI) return;
  const KEY = 'xiangqi-ai-difficulty';
  const BOOK_MEMORY_KEY = 'xiangqi-ai-opening-memory';
  let difficulty = localStorage.getItem(KEY) || 'normal';
  let lastDecision = null;
  let lastSearch = null;
  let pendingSearch = null;

  function cancelSearch() {
    if (!pendingSearch) return;
    clearTimeout(pendingSearch.timer);
    pendingSearch.worker.terminate();
    pendingSearch = null;
  }
  let openingMemory = {};
  try {
    const saved = JSON.parse(localStorage.getItem(BOOK_MEMORY_KEY) || '{}');
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) openingMemory = saved;
  } catch {}

  const OPENING_BOOK = Object.freeze({
    '': [
      { key: '7774', weight: 40, name: '炮二平五' },
      { key: '9776', weight: 26, name: '馬二進三' },
      { key: '6252', weight: 17, name: '兵七進一' },
      { key: '9674', weight: 9, name: '相三進五' },
      { key: '7174', weight: 4, name: '炮八平五' },
      { key: '6656', weight: 3, name: '兵三進一' },
      { key: '7773', weight: 2, name: '炮二平六' }
    ],
    '7774': [
      { key: '0726', weight: 48, name: '馬８進７' },
      { key: '0122', weight: 25, name: '馬２進３' },
      { key: '2724', weight: 14, name: '炮８平５' },
      { key: '2124', weight: 6, name: '炮２平５' },
      { key: '3646', weight: 7, name: '卒７進１' }
    ],
    '9776': [
      { key: '0726', weight: 44, name: '馬８進７' },
      { key: '3646', weight: 22, name: '卒７進１' },
      { key: '2724', weight: 17, name: '炮８平５' },
      { key: '0122', weight: 12, name: '馬２進３' },
      { key: '3242', weight: 5, name: '卒３進１' }
    ],
    '6252': [
      { key: '0726', weight: 40, name: '馬８進７' },
      { key: '3646', weight: 28, name: '卒７進１' },
      { key: '2724', weight: 16, name: '炮８平５' },
      { key: '0122', weight: 11, name: '馬２進３' },
      { key: '3242', weight: 5, name: '卒３進１' }
    ],
    '6656': [
      { key: '0726', weight: 36, name: '馬８進７' },
      { key: '0122', weight: 30, name: '馬２進３' },
      { key: '3646', weight: 18, name: '卒７進１' },
      { key: '3242', weight: 10, name: '卒３進１' },
      { key: '2747', weight: 6, name: '炮８進２' }
    ],
    '7773': [
      { key: '0726', weight: 38, name: '馬８進７' },
      { key: '0122', weight: 28, name: '馬２進３' },
      { key: '3646', weight: 20, name: '卒７進１' },
      { key: '2724', weight: 14, name: '炮８平５' }
    ],
    '9674': [
      { key: '2724', weight: 36, name: '炮８平５' },
      { key: '0726', weight: 30, name: '馬８進７' },
      { key: '3646', weight: 18, name: '卒７進１' },
      { key: '0122', weight: 10, name: '馬２進３' },
      { key: '2725', weight: 6, name: '炮８平６' }
    ],
    '7174': [
      { key: '0122', weight: 42, name: '馬２進３' },
      { key: '0726', weight: 32, name: '馬８進７' },
      { key: '2124', weight: 16, name: '炮２平５' },
      { key: '3242', weight: 10, name: '卒３進１' }
    ],
    '7774,0726': [
      { key: '9776', weight: 56, name: '馬二進三' },
      { key: '6252', weight: 25, name: '兵七進一' },
      { key: '9172', weight: 19, name: '馬八進七' }
    ],
    '7774,0122': [
      { key: '9776', weight: 52, name: '馬二進三' },
      { key: '6252', weight: 25, name: '兵七進一' },
      { key: '9172', weight: 23, name: '馬八進七' }
    ],
    '7774,2724': [
      { key: '9776', weight: 45, name: '馬二進三' },
      { key: '9172', weight: 30, name: '馬八進七' },
      { key: '6252', weight: 25, name: '兵七進一' }
    ],
    '7774,2124': [
      { key: '9776', weight: 42, name: '馬二進三' },
      { key: '9172', weight: 30, name: '馬八進七' },
      { key: '6252', weight: 28, name: '兵七進一' }
    ],
    '7774,3646': [
      { key: '9776', weight: 45, name: '馬二進三' },
      { key: '6252', weight: 30, name: '兵七進一' },
      { key: '9172', weight: 25, name: '馬八進七' }
    ],
    '9776,0726': [
      { key: '7774', weight: 50, name: '炮二平五' },
      { key: '6252', weight: 28, name: '兵七進一' },
      { key: '9674', weight: 22, name: '相三進五' }
    ],
    '9776,3646': [
      { key: '7774', weight: 48, name: '炮二平五' },
      { key: '6252', weight: 28, name: '兵七進一' },
      { key: '9172', weight: 14, name: '馬八進七' },
      { key: '9674', weight: 10, name: '相三進五' }
    ],
    '9776,0122': [
      { key: '7774', weight: 48, name: '炮二平五' },
      { key: '6252', weight: 30, name: '兵七進一' },
      { key: '9172', weight: 12, name: '馬八進七' },
      { key: '9674', weight: 10, name: '相三進五' }
    ],
    '9776,2724': [
      { key: '7774', weight: 45, name: '炮二平五' },
      { key: '6252', weight: 35, name: '兵七進一' },
      { key: '9674', weight: 20, name: '相三進五' }
    ],
    '6252,0726': [
      { key: '9776', weight: 48, name: '馬二進三' },
      { key: '7774', weight: 38, name: '炮二平五' },
      { key: '9674', weight: 14, name: '相三進五' }
    ],
    '6252,3646': [
      { key: '9776', weight: 46, name: '馬二進三' },
      { key: '7774', weight: 38, name: '炮二平五' },
      { key: '9674', weight: 16, name: '相三進五' }
    ],
    '6252,3242': [
      { key: '9776', weight: 45, name: '馬二進三' },
      { key: '7774', weight: 40, name: '炮二平五' },
      { key: '9674', weight: 15, name: '相三進五' }
    ],
    '9674,2724': [
      { key: '9776', weight: 52, name: '馬二進三' },
      { key: '6252', weight: 26, name: '兵七進一' },
      { key: '7774', weight: 22, name: '炮二平五' }
    ],
    '9674,0726': [
      { key: '9776', weight: 48, name: '馬二進三' },
      { key: '6252', weight: 27, name: '兵七進一' },
      { key: '7774', weight: 25, name: '炮二平五' }
    ],
    '9674,3646': [
      { key: '9776', weight: 46, name: '馬二進三' },
      { key: '7774', weight: 32, name: '炮二平五' },
      { key: '6252', weight: 22, name: '兵七進一' }
    ],
    '9674,0122': [
      { key: '9776', weight: 48, name: '馬二進三' },
      { key: '7774', weight: 32, name: '炮二平五' },
      { key: '6252', weight: 20, name: '兵七進一' }
    ],
    '7774,0726,9776': [
      { key: '0807', weight: 48, name: '車９平８' },
      { key: '0122', weight: 34, name: '馬２進３' },
      { key: '3646', weight: 18, name: '卒７進１' }
    ],
    '9776,0726,7774': [
      { key: '0807', weight: 48, name: '車９平８' },
      { key: '0122', weight: 34, name: '馬２進３' },
      { key: '3646', weight: 18, name: '卒７進１' }
    ],
    '6252,0726,9776': [
      { key: '0807', weight: 44, name: '車９平８' },
      { key: '0122', weight: 34, name: '馬２進３' },
      { key: '3646', weight: 22, name: '卒７進１' }
    ],
    '7774,0726,9776,0807': [
      { key: '9897', weight: 62, name: '車一平二' },
      { key: '6252', weight: 22, name: '兵七進一' },
      { key: '9172', weight: 16, name: '馬八進七' }
    ],
    '9776,0726,7774,0807': [
      { key: '9897', weight: 62, name: '車一平二' },
      { key: '6252', weight: 22, name: '兵七進一' },
      { key: '9172', weight: 16, name: '馬八進七' }
    ],
    '7774,0726,9776,0807,9897': [
      { key: '0122', weight: 55, name: '馬２進３' },
      { key: '3646', weight: 25, name: '卒７進１' },
      { key: '2724', weight: 20, name: '炮８平５' }
    ],
    '9776,0726,7774,0807,9897': [
      { key: '0122', weight: 55, name: '馬２進３' },
      { key: '3646', weight: 25, name: '卒７進１' },
      { key: '2724', weight: 20, name: '炮８平５' }
    ],
    '7774,0726,9776,0807,9897,0122': [
      { key: '6252', weight: 34, name: '兵七進一' },
      { key: '9172', weight: 32, name: '馬八進七' },
      { key: '9737', weight: 22, name: '車二進六' },
      { key: '9787', weight: 12, name: '車二進一' }
    ],
    '9776,0726,7774,0807,9897,0122': [
      { key: '6252', weight: 34, name: '兵七進一' },
      { key: '9172', weight: 32, name: '馬八進七' },
      { key: '9737', weight: 22, name: '車二進六' },
      { key: '9787', weight: 12, name: '車二進一' }
    ],
    '7774,0726,9776,0807,9897,3646': [
      { key: '9172', weight: 40, name: '馬八進七' },
      { key: '6252', weight: 35, name: '兵七進一' },
      { key: '9787', weight: 25, name: '車二進一' }
    ],
    '7774,0726,9776,0807,9897,2724': [
      { key: '9172', weight: 38, name: '馬八進七' },
      { key: '6252', weight: 37, name: '兵七進一' },
      { key: '9854', weight: 25, name: '仕四進五' }
    ],
    '7774,0726,9776,0807,9897,0122,6252': [
      { key: '3646', weight: 35, name: '卒７進１' },
      { key: '2122', weight: 30, name: '炮２平３' },
      { key: '0807', weight: 20, name: '車９平８' },
      { key: '2747', weight: 15, name: '炮８進２' }
    ],
    '7774,0726,9776,0807,9897,0122,9172': [
      { key: '0807', weight: 38, name: '車９平８' },
      { key: '3646', weight: 32, name: '卒７進１' },
      { key: '3242', weight: 18, name: '卒３進１' },
      { key: '0224', weight: 12, name: '象３進５' }
    ],
    '7774,2724,9776': [
      { key: '0726', weight: 38, name: '馬８進７' },
      { key: '0807', weight: 28, name: '車９平８' },
      { key: '0122', weight: 18, name: '馬２進３' },
      { key: '3646', weight: 16, name: '卒７進１' }
    ],
    '7774,2724,9776,0726': [
      { key: '9172', weight: 38, name: '馬八進七' },
      { key: '9897', weight: 28, name: '車一平二' },
      { key: '6252', weight: 22, name: '兵七進一' },
      { key: '9888', weight: 12, name: '車一進一' }
    ]
  });

  function installControl() {
    const form = document.querySelector('#join-form');
    if (!form || document.querySelector('#ai-difficulty-wrap')) return;
    const field = document.createElement('label');
    field.id = 'ai-difficulty-wrap';
    field.className = 'ai-difficulty-wrap hidden';
    field.innerHTML = `AI 難度<select id="ai-difficulty"><option value="easy">簡單</option><option value="normal">普通</option><option value="hard">困難</option></select>`;
    const roomEntry = document.querySelector('.room-entry');
    roomEntry?.insertAdjacentElement('afterend', field);
    const select = field.querySelector('select');
    select.value = difficulty;
    select.addEventListener('change', () => {
      difficulty = select.value;
      localStorage.setItem(KEY, difficulty);
    });
    const sync = () => {
      const solo = document.querySelector('input[name="game-mode"]:checked')?.value === 'solo';
      field.classList.toggle('hidden', !solo);
    };
    document.querySelectorAll('input[name="game-mode"]').forEach((input) => input.addEventListener('change', sync));
    sync();
  }

  const opposite = (color) => color === 'red' ? 'black' : 'red';
  const moveKey = (move) => `${move.from.y}${move.from.x}${move.to.y}${move.to.x}`;
  const sameMove = (a, b) => a?.from?.x === b?.from?.x && a?.from?.y === b?.from?.y && a?.to?.x === b?.to?.x && a?.to?.y === b?.to?.y;
  function historyMoveKeys() {
    return (state.history || [])
      .map((entry) => entry?.position?.lastAction)
      .filter((move) => move?.from && move?.to)
      .map(moveKey);
  }
  function historyBookKey() {
    return historyMoveKeys().join(',');
  }
  function matchedOpeningLines() {
    const played = historyMoveKeys();
    if (!played.length) return [''];
    if (played.length > 12) return [];
    const seen = new Set(played);
    const unique = seen.size === played.length;
    const matches = Object.keys(OPENING_BOOK)
      .filter(Boolean)
      .map((line) => ({ line, keys: line.split(',') }))
      .filter(({ keys }) => unique && keys.length === played.length && keys.every((key) => seen.has(key)));
    if (!matches.length) return [];
    const specificity = Math.max(...matches.map(({ keys }) => keys.length));
    return matches.filter(({ keys }) => keys.length === specificity).map(({ line }) => line);
  }
  function rememberOpeningChoice(context, key) {
    openingMemory[context] = key;
    try { localStorage.setItem(BOOK_MEMORY_KEY, JSON.stringify(openingMemory)); } catch {}
  }
  function openingBookMove(color) {
    if ((state.variant || 'standard') !== 'standard') return null;
    const start = state.history?.[0]?.position?.board || state.board;
    if (positionSignature(start, 'red') !== positionSignature(initialState().board, 'red') ||
        state.history?.some(entry => entry.position?.lastAction?.capture) ||
        inCheck(color, state.board)) return null;
    const lines = matchedOpeningLines();
    if (!lines.length) return null;
    const merged = new Map();
    for (const line of lines) {
      for (const entry of OPENING_BOOK[line] || []) {
        const previous = merged.get(entry.key);
        merged.set(entry.key, previous ? { ...entry, weight: previous.weight + entry.weight } : { ...entry });
      }
    }
    const legalByKey = new Map(globalThis.ChuheAI.legalMoves(state.board, color, 'standard').map((move) => [moveKey(move), move]));
    const available = [...merged.values()].filter((entry) => legalByKey.has(entry.key)).sort((a, b) => b.weight - a.weight);
    if (!available.length) return null;
    const limit = difficulty === 'hard' ? 2 : difficulty === 'normal' ? 3 : available.length;
    const candidates = available.slice(0, limit);
    const context = `${color}:${lines.map((line) => line || 'start').sort().join('|')}`;
    const previousKey = openingMemory[context];
    const repeatFactor = difficulty === 'hard' ? 0.25 : 0;
    const weighted = candidates.map((entry) => ({
      ...entry,
      effectiveWeight: entry.weight * (candidates.length > 1 && entry.key === previousKey ? repeatFactor : 1)
    }));
    const total = weighted.reduce((sum, entry) => sum + entry.effectiveWeight, 0);
    let roll = Math.random() * total;
    let picked = weighted[weighted.length - 1];
    for (const entry of weighted) {
      roll -= entry.effectiveWeight;
      if (roll <= 0) {
        picked = entry;
        break;
      }
    }
    rememberOpeningChoice(context, picked.key);
    const exactLine = historyBookKey();
    const transposed = lines.length > 1 || !lines.includes(exactLine);
    lastDecision = {
      source: 'opening-book',
      line: lines.join('|'),
      matchedBy: transposed ? 'transposition' : 'sequence',
      move: picked.key,
      name: picked.name,
      weight: picked.weight,
      repeatAvoided: Boolean(previousKey && previousKey !== picked.key)
    };
    return legalByKey.get(picked.key);
  }
  function positionSignature(board, turn) {
    return `${turn}|${board.map((row) => row.map((piece) => !piece ? '.' : `${piece.c[0]}${piece.h ? `h${piece.o || '?'}` : piece.t || '?'}`).join(',')).join('/')}`;
  }
  function repeatedCheckingPosition(move, color) {
    const variant = state.variant || 'standard';
    const next = globalThis.ChuheAI.applyMove(state.board, move);
    const nextTurn = opposite(color);
    if (!inCheck(nextTurn, next)) return 0;
    const key = positionSignature(next, nextTurn);
    const repeats = (state.history || []).filter((entry) => entry?.position?.board && positionSignature(entry.position.board, entry.position.turn || nextTurn) === key).length;
    if (!repeats || globalThis.ChuheAI.legalMoves(next, nextTurn, variant).length === 0) return 0;
    return repeats;
  }
  function avoidPerpetualCheck(choice, color) {
    if (!choice) return choice;
    const repeats = repeatedCheckingPosition(choice, color);
    if (!repeats) return choice;
    const variant = state.variant || 'standard';
    const originalScore = globalThis.ChuheAI.evaluate(globalThis.ChuheAI.applyMove(state.board, choice), color, variant);
    const alternative = globalThis.ChuheAI.legalMoves(state.board, color, variant)
      .filter((move) => !sameMove(move, choice) && !repeatedCheckingPosition(move, color))
      .map((move) => ({ move, score: globalThis.ChuheAI.evaluate(globalThis.ChuheAI.applyMove(state.board, move), color, variant) }))
      .sort((a, b) => b.score - a.score)[0];
    if (!alternative) return choice;
    return repeats >= 2 || alternative.score >= originalScore - 120 ? alternative.move : choice;
  }

  function finishMove(proposed, aiColor) {
    const choice = avoidPerpetualCheck(proposed, aiColor);
    if (choice && proposed && !sameMove(choice, proposed)) lastDecision = { source: 'perpetual-check-guard', move: moveKey(choice) };
    if (!choice) {
      state.winner = myColor;
      aiThinking = false;
      render();
      return;
    }

    const { from, to } = choice;
    aiThinking = false;
    applyMove(from, to, { record: true, saveSandbox: false });
  }

  function makeMove() {
    cancelSearch();
    if (!localMode || sandboxActive || replayActive || setupActive || state.winner || state.turn === myColor) {
      aiThinking = false;
      render();
      return;
    }
    const position = state, aiColor = state.turn, variant = state.variant || 'standard';
    const bookChoice = openingBookMove(aiColor);
    lastSearch = null;
    if (bookChoice) return finishMove(bookChoice, aiColor);

    const settle = data => {
      cancelSearch();
      if (position !== state || !aiThinking || state.turn !== aiColor || myColor === aiColor ||
          !localMode || sandboxActive || replayActive || setupActive || state.winner) return;
      const legal = globalThis.ChuheAI.legalMoves(state.board, aiColor, variant);
      let proposed = legal.find(move => sameMove(move, data?.move));
      const valid = Boolean(proposed);
      if (!proposed && legal.length) {
        proposed = globalThis.ChuheAI.chooseMove(state.board, aiColor, variant, difficulty,
          { maxDepth: 1, timeMs: 16, quiescenceDepth: 0 }) || legal[0];
      }
      lastSearch = valid ? data.stats : globalThis.ChuheAI.getLastSearchStats();
      lastDecision = { source: valid ? 'search' : 'fallback', move: proposed ? moveKey(proposed) : null };
      finishMove(proposed, aiColor);
    };
    try {
      const worker = new Worker('/ai-worker.js');
      const timeout = (globalThis.ChuheAI.profiles[difficulty]?.timeMs || 320) + 1000;
      const done = data => { if (pendingSearch?.worker === worker) settle(data); };
      pendingSearch = { worker, timer: setTimeout(() => done(null), timeout) };
      worker.onmessage = event => done(event.data);
      worker.onmessageerror = () => done(null);
      worker.onerror = event => { event.preventDefault(); done(null); };
      worker.postMessage({ board: state.board, color: aiColor, variant, difficulty });
    } catch { settle(null); }
  }

  window.ChuheAIClient = { makeMove, cancelSearch };

  window.ChuhePlatform = window.ChuhePlatform || {};
  window.ChuhePlatform.ai = {
    get difficulty() { return difficulty; },
    get profiles() { return globalThis.ChuheAI.profiles; },
    get lastSearch() { return lastSearch ? { ...lastSearch } : null; },
    get lastDecision() { return lastDecision ? { ...lastDecision } : null; },
    get openingBookLines() { return Object.keys(OPENING_BOOK).length; },
    setDifficulty(value) {
      if (['easy', 'normal', 'hard'].includes(value)) {
        difficulty = value;
        localStorage.setItem(KEY, value);
        const select = document.querySelector('#ai-difficulty');
        if (select) select.value = value;
      }
    }
  };

  installControl();
})();
