import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const publicDir = fileURLToPath(new URL('../public/', import.meta.url));
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const aiClient = readFileSync(new URL('../public/ai-client.js', import.meta.url), 'utf8');
const performanceClient = readFileSync(new URL('../public/performance-client.js', import.meta.url), 'utf8');
const loader = readFileSync(new URL('../public/enhancements-loader.js', import.meta.url), 'utf8');
const workerIndex = readFileSync(new URL('../worker/index.js', import.meta.url), 'utf8');
const indexHtml = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

function assetBytes() {
  return readdirSync(publicDir)
    .filter((name) => /\.(?:js|css)$/.test(name))
    .reduce((sum, name) => sum + statSync(join(publicDir, name)).size, 0);
}

test('static JavaScript and CSS stay inside the current 400 KiB performance budget', () => {
  assert.ok(assetBytes() < 400 * 1024, `JS/CSS budget exceeded: ${assetBytes()} bytes`);
});

test('room GET requests carry room id but never player token in the URL', () => {
  assert.match(app, /X-Player-Token/);
  assert.doesNotMatch(app, /[?&]token=/);
});

test('adaptive sync backs off hidden tabs and loader preserves script order', () => {
  assert.match(performanceClient, /hiddenIntervalMs = 15000/);
  assert.match(performanceClient, /visibleIntervalMs = 2400/);
  assert.match(loader, /script\.async = false/);
});

test('frontend features subscribe to app events instead of replacing shared functions', () => {
  const scripts = readdirSync(fileURLToPath(new URL('../public/', import.meta.url)))
    .filter((name) => name.endsWith('.js'))
    .map((name) => readFileSync(new URL(`../public/${name}`, import.meta.url), 'utf8'))
    .join('\n');
  assert.match(scripts, /window\.ChuheAppEvents\.on\('render'/);
  assert.doesNotMatch(scripts, /\b(?:render|pollRoom|renderPlayers|roomRequest|showGame|clickCell|startLocal|renderSandbox|makeAiMove|renderReplay|applyRemote|enterSandbox|stepSandbox|exitSandbox)\s*=\s*(?:async\s+)?function/);
  assert.doesNotMatch(scripts, /socket\.emit\s*=\s*(?:async\s+)?function/);
  assert.equal((scripts.match(/function hasStarted\s*\(/g) || []).length, 1);
  assert.match(scripts, /window\.ChuheText\s*=\s*\{/);
  assert.doesNotMatch(scripts, /\brecordText\s*=/);
});

test('solo play and AI use the same Xiangqi rules engine', () => {
  assert.match(app, /window\.ChuheAI\.legalMoves/);
  assert.match(app, /window\.ChuheAI\.isInCheck/);
  assert.doesNotMatch(app, /function pseudoLegal\(/);
  assert.ok(indexHtml.indexOf('/ai-core.js') > indexHtml.indexOf('/app.js'));
});

test('human, AI and sandbox moves share one state transition', () => {
  assert.match(app, /function applyMove\(/);
  assert.match(aiClient, /applyMove\(from, to/);
  assert.doesNotMatch(app, /makeAiMoveFallback/);
});

test('worker defines explicit cache policy for version, shell, and static assets', () => {
  assert.match(workerIndex, /version\.json/);
  assert.match(workerIndex, /max-age=0, must-revalidate/);
  assert.match(workerIndex, /stale-while-revalidate=86400/);
});
