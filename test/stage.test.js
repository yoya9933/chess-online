import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../public/platform-runtime.js', import.meta.url), 'utf8');

function match(color = 'red') {
  const nodes = new Map();
  function $(selector) {
    if (!nodes.has(selector)) nodes.set(selector, {
      open: false,
      showModal() { assert.equal(this.open, false); this.open = true; },
      close() { this.open = false; },
      classList: { remove() {}, toggle(name, value) { this[name] = value; } },
    });
    return nodes.get(selector);
  }
  const context = {
    $, myColor: color, players: [{color:'red'}, {color:'black'}], state: {},
    localMode: false, sandboxActive: false, replayActive: false, setupActive: false,
    document: {},
    window: { ChuheAppEvents: { on() {} }, ChuheText: { colorName: side => side } },
    toast() {},
  };
  runInNewContext(source, context);
  return { $, context, render: context.window.ChuhePlatform.adjudication.render };
}

test('only incoming online draws open a modal and clearing the offer releases it', () => {
  const { $, context, render } = match();
  context.state.drawRequestBy = 'red';
  render();
  assert.equal($('#draw-response').open, false);
  assert.equal($('#draw-request').disabled, true);
  context.state.drawRequestBy = 'black';
  render();
  render();
  assert.equal($('#draw-response').open, true);
  context.state.drawRequestBy = null;
  render();
  assert.equal($('#draw-response').open, false);
  assert.equal($('#draw-request').disabled, false);
  context.localMode = true;
  render();
  assert.equal($('#adjudication-panel').classList.hidden, true);
});

test('result replaces draw, stays dismissed on repaint and resets for a new match', () => {
  const { $, context, render } = match();
  context.state.drawRequestBy = 'black';
  render();
  context.state = { winner: 'draw', result: { finished: true, type: 'draw-agreed' } };
  render();
  assert.equal($('#draw-response').open, false);
  assert.equal($('#finish-panel').open, true);
  assert.equal($('#finish-reason').textContent, '協議和棋');
  $('#view-board').onclick();
  render();
  assert.equal($('#finish-panel').open, false);
  context.state = {};
  render();
  context.state.result = { finished: true, type: 'resign', winner: 'red' };
  render();
  assert.equal($('#finish-panel').open, true);
  assert.equal($('#finish-reason').textContent, '認輸');
});

test('spectators see the result without player actions or replay interruptions', () => {
  const { $, context, render } = match('spectator');
  context.state.drawRequestBy = 'red';
  render();
  assert.equal($('#draw-response').open, false);
  assert.equal($('#adjudication-panel').classList.hidden, true);
  context.state.result = { finished: true, type: 'checkmate', winner: 'black' };
  context.replayActive = true;
  render();
  assert.equal($('#finish-panel').open, false);
  context.replayActive = false;
  render();
  assert.equal($('#finish-panel').open, true);
  assert.equal($('#play-again').classList.hidden, true);
});
