import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyRepetition, positionKey } from '../worker/adjudication.js';

test('position key changes with side to move', () => {
  const board = Array.from({ length: 10 }, () => Array(9).fill(null));
  board[9][4] = { t: 'K', c: 'red' };
  board[0][4] = { t: 'K', c: 'black' };
  assert.notEqual(positionKey({ board, turn: 'red' }), positionKey({ board, turn: 'black' }));
});

test('third repeated position becomes a draw', () => {
  const rows = [
    { position_key: 'same', mover: 'red', gives_check: 0 },
    { position_key: 'same', mover: 'red', gives_check: 0 },
    { position_key: 'same', mover: 'red', gives_check: 0 },
  ];
  assert.deepEqual(classifyRepetition(rows), { type: 'repetition', winner: null, loser: null });
});

test('repeated checking cycle penalizes the long-checking side', () => {
  const rows = [
    { position_key: 'same', mover: 'red', gives_check: 1 },
    { position_key: 'same', mover: 'red', gives_check: 1 },
    { position_key: 'same', mover: 'red', gives_check: 1 },
  ];
  assert.deepEqual(classifyRepetition(rows), { type: 'long-check', winner: 'black', loser: 'red' });
});

test('a check at the repeated endpoint alone does not prove continuous check', () => {
  const rows = Array.from({ length: 9 }, (_, i) => ({
    position_key: String(i % 4), mover: i % 2 ? 'black' : 'red', gives_check: Number(i % 4 === 0),
  }));
  assert.equal(classifyRepetition(rows).type, 'repetition');
  for (const row of rows) row.gives_check = Number(row.mover === 'black');
  assert.deepEqual(classifyRepetition(rows), { type: 'long-check', winner: 'red', loser: 'black' });
  for (const row of rows) row.gives_check = 1;
  assert.equal(classifyRepetition(rows).type, 'repetition');
});

test('covered identities and revealed starting squares do not affect repetition keys', () => {
  const board = [[{ t: 'R', c: 'red', h: true, o: 'P' }]];
  const key = () => positionKey({ board, turn: 'black', variant: 'jieqi' });
  const hidden = key();
  board[0][0].t = '?';
  assert.equal(key(), hidden);
  board[0][0] = { t: 'R', c: 'red', h: false, o: 'P' };
  const revealed = key();
  assert.notEqual(revealed, hidden);
  delete board[0][0].o;
  assert.equal(key(), revealed);
});
