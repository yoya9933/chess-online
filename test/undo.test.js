import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { repeatedResult } from '../public/repetition.js';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const engine = readFileSync(new URL('../public/ai-core.js', import.meta.url), 'utf8');

function game(color = 'red', variant = 'standard') {
  const nodes = new Map();
  function querySelector(id) {
    if (!nodes.has(id)) nodes.set(id, { classList: { toggle() {} },
      showModal() { this.open = true; }, close() { this.open = false; } });
    return nodes.get(id);
  }
  const context = createContext({
    ChuheRepeatedResult: repeatedResult, document: { querySelector }, localStorage: { getItem: () => 'a'.repeat(36) },
    setTimeout: () => {}, clearTimeout: () => { context.cancelled = true; }, color, variant,
  });
  const run = code => runInContext(code, context);
  run('window = globalThis');
  run(engine);
  // Load the real handlers without running the page bootstrap or playing sound.
  run(app.slice(0, app.lastIndexOf('updateSoundToggle();')));
  run(`
    localMode=true; myColor=color; state=initialState(variant);
    render=renderUndo; playMoveSound=showMoveEffects=renderSideChoice=focusRestoredMove=toast=()=>{};
    render();
  `);
  return {
    run, context, button: querySelector('#undo-request'),
    move: (x,y,u,v) => run(`applyMove({x:${x},y:${y}},{x:${u},y:${v}})`),
    undo: () => {
      querySelector('#undo-request').onclick();
      if (querySelector('#confirm-action').open) return querySelector('#confirm-accept').onclick();
    },
  };
}

test('單機可在電腦思考中取消，揭棋還原原本的暗子', async () => {
  const g = game('red', 'jieqi');
  const opening = g.run('JSON.stringify(state.board)');
  assert.equal(g.button.disabled, true);
  g.move(0,6,0,5);
  g.run('aiThinking=true');
  assert.equal(g.button.disabled, false);
  await g.undo();
  assert.equal(g.context.cancelled, true);
  assert.equal(g.run('aiThinking'), false);
  assert.equal(g.run('JSON.stringify(state.board)'), opening);
  assert.equal(g.button.disabled, true);
});

test('執黑悔棋保留電腦先手，連續悔棋不會越過自己的第一手', async () => {
  const g = game('black');
  g.move(0,6,0,5);
  assert.equal(g.button.disabled, true);
  g.move(0,3,0,4);
  g.move(0,5,0,4);
  assert.equal(g.run('state.captures.red.length'), 1);
  g.move(2,3,2,4);
  g.move(2,6,2,5);
  await g.undo();
  assert.equal(g.run('state.captures.red.length'), 1);
  await g.undo();
  assert.equal(g.run('state.captures.red.length'), 0);
  assert.equal(g.run('state.turn'), 'black');
  assert.equal(g.run('state.history.length'), 2);
  assert.equal(g.button.disabled, true);
});

test('單機終局可悔，回放、沙盤、擺棋與觀戰都不改動棋局', async () => {
  const g = game();
  g.move(0,6,0,5);
  g.run('state.winner="red"');
  for (const flag of ['replayActive', 'sandboxActive', 'setupActive']) {
    g.run(`${flag}=true;render()`);
    assert.equal(g.button.disabled, true);
    assert.ok(g.button.title);
    await g.undo();
    assert.equal(g.run('state.history.length'), 2);
    g.run(`${flag}=false`);
  }
  g.run('localMode=false;myColor="spectator";render()');
  assert.match(g.button.title, /觀戰/);
  g.run('myColor="red";render()');
  assert.match(g.button.title, /結束/);
  g.run('localMode=true;render()');
  await g.undo();
  assert.equal(g.run('state.winner'), null);
  assert.equal(g.run('state.history.length'), 1);
});

test('只有收到請求才開啟悔棋彈窗，送出回覆、同步清除或終局時立即關閉', () => {
  const g = game();
  g.move(0,6,0,5);
  const panel = g.run('$("#undo-panel")');
  panel.open = false;
  panel.showModal = () => { assert.equal(panel.open, false); panel.open = true; };
  panel.close = () => { panel.open = false; };
  g.run('localMode=false; players=[{color:"red"},{color:"black"}]; undoRequestedBy="red"; render()');
  assert.equal(panel.open, false);
  for (const change of ['undoBusy=true', 'undoRequestedBy=null', 'state.winner="red"']) {
    g.run('undoBusy=false; undoRequestedBy="black"; render(); render()');
    assert.equal(panel.open, true);
    g.run(`${change}; render()`);
    assert.equal(panel.open, false);
  }
});

test('單機與線上採相同長捉標準，受保護的棋子不判長捉，悔棋移除終局', async () => {
  for (const defended of [false, true]) {
    const g = game();
    g.run(`
      state.board=Array.from({length:10},()=>Array(9).fill(null));
      state.board[0][4]={t:"K",c:"black"};
      state.board[9][5]={t:"K",c:"red"};
      state.board[6][0]={t:"R",c:"red"};
      state.board[2][1]={t:"H",c:"black"};
    `);
    if (defended) g.run('state.board[2][8]={t:"R",c:"black"}');
    const cycle = [[0,6,1,6],[1,2,0,4],[1,6,0,6],[0,4,1,2]];
    for (let i=0; i<9; i++) g.move(...cycle[i % 4]);
    assert.equal(g.run('state.result.type'), defended ? 'repetition' : 'long-chase');
    assert.equal(g.run('state.winner'), defended ? 'draw' : 'black');
    await g.undo();
    assert.equal(g.run('state.winner'), null);
    assert.equal(g.run('state.result'), undefined);
  }
});

test('AI Worker failure falls back once and late replies after undo are ignored', async () => {
  const g = game();
  g.move(0,6,0,5);
  g.run(`
    aiThinking=true;
    const findNode=document.querySelector;
    document.querySelector=id=>id==="#join-form"?null:findNode(id);
    Worker=class {
      constructor(){globalThis.worker=this}
      postMessage(){}
      terminate(){this.terminated=true}
    };
  `);
  g.run(readFileSync(new URL('../public/ai-client.js', import.meta.url), 'utf8'));
  g.run('ChuheAIClient.makeMove(); worker.onerror({preventDefault(){}})');
  assert.equal(g.run('worker.terminated'), true);
  assert.equal(g.run('ChuhePlatform.ai.lastDecision.source'), 'fallback');
  assert.equal(g.run('state.history.length'), 3);
  g.run('worker.onmessage({data:null})');
  assert.equal(g.run('state.history.length'), 3);
  g.move(2,6,2,5);
  g.run('aiThinking=true;ChuheAIClient.makeMove()');
  await g.undo();
  assert.equal(g.run('worker.terminated'), true);
  g.run('worker.onmessage({data:null})');
  assert.equal(g.run('state.history.length'), 3);
});
