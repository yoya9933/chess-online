import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const responsive = readFileSync(new URL('../public/responsive.css', import.meta.url), 'utf8');
const baseStyles = readFileSync(new URL('../public/style.css', import.meta.url), 'utf8');

test('首頁提供好友、電腦與觀戰三種直接入口', () => {
  assert.match(html, /和朋友下棋/);
  assert.match(html, /與電腦練習/);
  assert.match(html, /觀戰/);
  assert.match(html, /name="game-mode" value="watch"/);
  assert.ok(app.includes('if(mode==="watch")'));
  assert.ok(app.includes('window.ChuhePlatform.watch.enter(roomCode)'));
});

test('預設棋手稱呼並說明房間代碼的用途', () => {
  assert.match(html, /id="name"[^>]*value="棋友"[^>]*required/);
  assert.match(html, /必填，會顯示在棋手名單/);
  assert.match(html, /留空建立新房，輸入代碼即可加入/);
});

test('規則與陣營收在進階設定，手機先顯示開局表單', () => {
  assert.match(html, /<details class="advanced-settings">[\s\S]*name="game-variant"[\s\S]*name="preferred-color"[\s\S]*<\/details>/);
  assert.match(responsive, /\.lobby>\.join-card\{grid-column:1;grid-row:1;order:-1\}/);
  assert.match(responsive, /\.entry-modes\{display:grid;grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
  assert.match(html, /揭棋的暗子先按原位走法移動，走完第一步就翻開/);
  assert.match(html, /試走不同變化，不會影響正式棋局/);
});

test('桌面首頁維持原本的介紹與開局卡構圖', () => {
  assert.match(responsive, /\.lobby>\.intro\{grid-column:1;grid-row:1\}/);
  assert.match(responsive, /\.lobby>\.join-card\{grid-column:2;grid-row:1\}/);
  assert.match(baseStyles, /content:"SYSTEM READY"/);
  assert.match(baseStyles, /XIANGQI \/\/ ONLINE ARENA/);
});
