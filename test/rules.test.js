import test from "node:test";
import assert from "node:assert/strict";
import { hasLegalMove, inCheck, legalMove } from "../worker/rules.js";

const board = () => Array.from({ length: 10 }, () => Array(9).fill(null));

test("車不能穿過棋子", () => {
  const value = board();
  value[9][4] = { t: "K", c: "red" };
  value[0][4] = { t: "K", c: "black" };
  value[5][0] = { t: "R", c: "red" };
  value[4][0] = { t: "P", c: "red" };
  assert.equal(legalMove("red", { y: 5, x: 0 }, { y: 0, x: 0 }, value), false);
});

test("不能走出讓自己的將帥被攻擊的棋步", () => {
  const value = board();
  value[9][4] = { t: "K", c: "red" };
  value[0][3] = { t: "K", c: "black" };
  value[5][4] = { t: "R", c: "red" };
  value[1][4] = { t: "R", c: "black" };
  assert.equal(legalMove("red", { y: 5, x: 4 }, { y: 5, x: 5 }, value), false);
});

test("將帥照面會被判定為將軍", () => {
  const value = board();
  value[9][4] = { t: "K", c: "red" };
  value[0][4] = { t: "K", c: "black" };
  assert.equal(inCheck("red", value), true);
  assert.equal(inCheck("black", value), true);
});

test("無王的一方沒有合法棋步", () => {
  const value = board();
  value[9][4] = { t: "K", c: "red" };
  assert.equal(hasLegalMove("black", value), false);
});

test('Worker and directed generator agree on both sides, blocked paths and Jieqi restrictions', async () => {
  await import('../public/ai-core.js');
  const b = board();
  b[0][4] = { t: 'K', c: 'black' };
  b[9][5] = { t: 'K', c: 'red' };
  b[5][2] = { t: 'E', c: 'red' };
  b[6][3] = { t: 'P', c: 'red' };
  b[6][4] = { t: 'H', c: 'red' };
  b[2][1] = { t: 'C', c: 'black' };
  b[4][1] = { t: 'R', c: 'black', h: true, o: 'P' };
  b[1][4] = { t: 'A', c: 'black' };
  b[7][1] = { t: 'R', c: 'red' };
  assert.equal(legalMove('red', { x:2,y:5 }, { x:4,y:3 }, b), false);
  assert.equal(legalMove('red', { x:2,y:5 }, { x:4,y:3 }, b, 'jieqi'), true);
  for (const variant of ['standard', 'jieqi']) for (const side of ['red', 'black']) {
    const legal = globalThis.ChuheAI.legalMoves(b, side, variant);
    const keys = new Set(legal.map(({from:f, to:t}) => [f.x,f.y,t.x,t.y].join()));
    assert.equal(keys.size, legal.length);
    for (let y=0; y<10; y++) for (let x=0; x<9; x++) {
      if (b[y][x]?.c !== side) continue;
      for (let v=0; v<10; v++) for (let u=0; u<9; u++) {
        assert.equal(keys.has([x,y,u,v].join()), legalMove(side, { x,y }, { x:u,y:v }, b, variant));
      }
    }
  }
});
