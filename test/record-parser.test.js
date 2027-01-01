import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

vm.runInThisContext(readFileSync(new URL('../public/ai-core.js', import.meta.url), 'utf8'), { filename: 'ai-core.js' });
vm.runInThisContext(readFileSync(new URL('../public/record-parser.js', import.meta.url), 'utf8'), { filename: 'record-parser.js' });

const { parse, normalizeNotation, parseFen } = globalThis.ChuheRecordParser;

test('PGN headers and ICCS moves restore positions, history and annotations', () => {
  const text = `[Format "ICCS"]
[Red "Alice"]
[Black "Bob"]
[Result "1-0"]

1. h2e2 {central cannon} h7e7 2. b0c2 b9c7 1-0`;
  const parsed = parse(text);
  assert.equal(parsed.legacy, false);
  assert.equal(parsed.payload.metadata.red, 'Alice');
  assert.equal(parsed.payload.metadata.black, 'Bob');
  assert.equal(parsed.payload.metadata.result, '1-0');
  assert.equal(parsed.payload.history.length, 5);
  assert.equal(parsed.payload.history[1].label, '炮二平五');
  assert.equal(parsed.payload.history[3].label, '傌八進七');
  assert.equal(parsed.payload.history[4].label, '馬２進３');
  assert.equal(parsed.payload.annotations[1], 'central cannon');
  assert.equal(parsed.payload.finalState.turn, 'red');
  assert.equal(parsed.payload.finalState.board[7][4].t, 'C');
  assert.equal(parsed.payload.finalState.board[7][4].c, 'red');
  assert.ok(parsed.payload.history.every((item) => item.position?.board?.length === 10));
});

test('Chinese vertical notation accepts simplified, traditional and fullwidth digits', () => {
  const simplified = parse('炮二平五 马8进7 马二进三 马2进3');
  const traditional = parse('炮二平五 馬８進７ 馬二進三 馬２進３');
  assert.equal(simplified.payload.history.length, 5);
  assert.deepEqual(simplified.payload.history.map((item) => item.label), traditional.payload.history.map((item) => item.label));
  assert.deepEqual(simplified.payload.finalState.board, traditional.payload.finalState.board);
  assert.equal(traditional.payload.history[1].label, '炮二平五');
});

test('Chinese notation disambiguates front and rear pieces from a FEN position', () => {
  const fen = '4k4/9/9/9/9/4p4/R8/R8/9/4K4 w';
  assert.equal(parseFen(fen).board[6][0].t, 'R');
  const parsed = parse(`[FEN "${fen}"]\n\n前车进一`);
  assert.equal(parsed.payload.history[1].label, '前俥進一');
  assert.equal(parsed.payload.finalState.board[5][0].t, 'R');
  assert.equal(parsed.payload.finalState.board[6][0], null);
});

test('PGN comments and nested variations are ignored safely', () => {
  const parsed = parse('1. h2e2 {good} (1. b0c2 b9c7 (1... h7e7)) h7e7 *');
  assert.equal(parsed.payload.history.length, 3);
  assert.equal(parsed.payload.annotations[1], 'good');
  assert.equal(parsed.payload.metadata.result, '*');
});

test('XQPGN/2 data blocks and legacy XQPGN/1 records are recognized', () => {
  const base = parse('[Red "R"]\n\n炮二平五 馬8進7');
  const wrapped = `[Format "XQPGN/2"]\n\n1. 炮二平五\n\n%%XQDATA\n${JSON.stringify(base.payload)}`;
  const parsed = parse(wrapped);
  assert.equal(parsed.legacy, false);
  assert.equal(parsed.payload.history.length, 3);
  const legacy = parse('[Format "XQPGN/1"]\n\n炮二平五 馬8進7');
  assert.equal(legacy.legacy, true);
  assert.equal(legacy.payload, null);
});

test('invalid inputs fail with descriptive errors', () => {
  assert.throws(() => parse('炮二平九'), /第 1 手無法解析/);
  assert.throws(() => parse('[Format "XQPGN/2"]\n\n%%XQDATA\n{"format":"bad"}'), /不支援的棋譜格式/);
  assert.throws(() => parse('[FEN "4k4/9"]\n\nh0e0'), /FEN/);
  assert.throws(() => parse(''), /沒有可解析的著法/);
  assert.equal(normalizeNotation('馬８進７'), 'H8+7');
});

test('fullwidth move numbers, fullwidth periods and ellipses are stripped', () => {
  const parsed = parse('１．炮二平五 １…馬8進7 ２． 馬二進三 ２… 馬2進3');
  assert.equal(parsed.payload.history.length, 5);
  assert.deepEqual(parsed.payload.history.map((item) => item.label), ['開局', '炮二平五', '馬８進７', '傌二進三', '馬２進３']);
  assert.equal(parsed.payload.finalState.turn, 'red');
});

test('ICCS coordinates accept optional hyphens and surrounding whitespace', () => {
  const plain = parse('1. h2e2 h7e7 2. b0c2 b9c7');
  const hyphenated = parse('1. h2-e2 h7-e7 2. b0-c2 b9-c7');
  assert.deepEqual(hyphenated.payload.history.map((item) => item.label), plain.payload.history.map((item) => item.label));
  assert.deepEqual(hyphenated.payload.finalState.board, plain.payload.finalState.board);
  assert.deepEqual(hyphenated.payload.finalState.board, plain.payload.history.at(-1).position.board);
});

test('parser accepts a UTF-8 BOM before headers', () => {
  const parsed = parse('\uFEFF[Red "Alice"]\n[Black "Bob"]\n\n炮二平五 馬8進7');
  assert.equal(parsed.payload.metadata.red, 'Alice');
  assert.equal(parsed.payload.metadata.black, 'Bob');
  assert.equal(parsed.payload.history.length, 3);
});

test('long 120-ply games keep every position snapshot intact', () => {
  const cycle = ['b0c2', 'b9c7', 'c2b0', 'c7b9'];
  const moves = [];
  for (let round = 0; round < 30; round++) {
    moves.push(`${round + 1}. ${cycle[0]} ${cycle[1]} ${cycle[2]} ${cycle[3]}`);
  }
  const parsed = parse(moves.join('\n'));
  assert.equal(parsed.payload.history.length, 121);
  assert.equal(parsed.payload.finalState.turn, 'red');
  const signature = (board) => board.map((row) => row.map((piece) => piece ? `${piece.c}:${piece.t}` : ''));
  assert.deepEqual(signature(parsed.payload.finalState.board), signature(parse('b0c2').payload.history[0].position.board));
  assert.ok(parsed.payload.history.every((item) => item.position?.board?.length === 10 && item.position.board.every((row) => row.length === 9)));
  assert.equal(parsed.payload.history[1].label, '傌八進七');
  assert.equal(parsed.payload.history[4].label, '馬３退２');
  assert.equal(parsed.payload.history[5].label, '傌八進七');
});

test('FEN validation requires exactly one king per side and a valid side to move', () => {
  assert.throws(() => parseFen('4k4/9/9/9/9/9/9/9/9/9 w'), /將帥/);
  assert.throws(() => parseFen('4k4/4K4/9/9/9/9/9/9/9/4K4 w'), /將帥/);
  assert.throws(() => parseFen('4k4/9/9/9/9/9/9/9/9/4K4 x'), /輪走方/);
  assert.throws(() => parseFen('4k4/9/9/9/9/9/9/9/9/40K w'), /空格數/);
  assert.equal(parseFen('4k4/9/9/9/9/9/9/9/9/4K4 b').turn, 'black');
});

test('unterminated comments and variations fail instead of swallowing moves', () => {
  assert.throws(() => parse('炮二平五 {unfinished'), /註解未閉合/);
  assert.throws(() => parse('炮二平五 (炮二平五'), /變著未閉合/);
  assert.throws(() => parse('炮二平五 ({unfinished) 馬8進7'), /未閉合/);
});

test('PGN declared results update final and replay state for resignation and agreed draw', () => {
  const resigned = parse('[Result "0-1"]\n[Termination "resign"]\n\n1. h2e2 h7e7 0-1');
  assert.equal(resigned.payload.metadata.result, '0-1');
  assert.equal(resigned.payload.finalState.winner, 'black');
  assert.deepEqual(resigned.payload.finalState.result, {
    finished: true,
    type: 'resign',
    winner: 'black',
    loser: 'red',
    resultText: '黑方勝',
  });
  assert.equal(resigned.payload.history.at(-1).position.winner, 'black');
  assert.equal(resigned.payload.history.at(-1).position.result?.finished, true);
  const agreed = parse('[Result "1/2-1/2"]\n[Termination "agreed"]\n\n1. h2e2 h7e7 1/2-1/2');
  assert.equal(agreed.payload.metadata.result, '1/2-1/2');
  assert.equal(agreed.payload.finalState.winner, 'draw');
  assert.equal(agreed.payload.finalState.result?.finished, true);
  assert.equal(agreed.payload.finalState.result?.winner, null);
  assert.equal(agreed.payload.finalState.result?.loser, null);
  assert.equal(agreed.payload.finalState.result?.type, 'draw-agreed');
  assert.equal(agreed.payload.finalState.result?.resultText, '和棋');
  assert.equal(agreed.payload.history.at(-1).position.winner, 'draw');
  const movetextOnly = parse('1. h2e2 h7e7 0-1');
  assert.equal(movetextOnly.payload.metadata.result, '0-1');
  assert.equal(movetextOnly.payload.finalState.winner, 'black');
  assert.equal(movetextOnly.payload.finalState.result?.type, 'resign');
});

test('semicolon comments inside variations ignore unmatched delimiters', () => {
  const parsed = parse('1. h2e2 (1. b0c2 ; ) } ( ( {\n1... h7e7) h7e7 *');
  assert.equal(parsed.payload.history.length, 3);
  assert.deepEqual(parsed.payload.history.map((item) => item.label), ['開局', '炮二平五', '砲８平５']);
  assert.equal(parsed.payload.metadata.result, '*');
});
