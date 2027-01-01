import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { assertCurrentShell } from '../scripts/assertions.js';

const indexHtml=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const loader=readFileSync(new URL('../public/enhancements-loader.js',import.meta.url),'utf8');
const styles=readFileSync(new URL('../public/solo-setup.css',import.meta.url),'utf8');
const sw=readFileSync(new URL('../public/sw.js',import.meta.url),'utf8');

test('solo setup loads after match panel and before final responsive rules',()=>{
  assert.match(indexHtml,/<link rel="stylesheet" href="\/solo-setup\.css">/);
  assert.match(loader,/match-panel\.css[\s\S]*href\^="\/solo-setup\.css"/);
  assert.ok(indexHtml.indexOf('/responsive.css')>indexHtml.indexOf('/solo-setup.css'));
});

test('name room and AI difficulty share the dark tech field treatment',()=>{
  assert.match(styles,/#ai-difficulty-wrap select/);
  assert.match(styles,/appearance:none/);
  assert.match(styles,/color-scheme:dark/);
  assert.match(styles,/border-radius:10px/);
  assert.match(styles,/border-color:#62e4ed/);
  assert.match(styles,/#name\{text-transform:none\}/);
});

test('PWA shell includes the solo setup stylesheet and current cache generation',()=>{
  assertCurrentShell(sw);
  assert.match(sw,/solo-setup\.css/);
});
