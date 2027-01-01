import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const VIEWPORTS = [
  { name: 'mobile-375x812', width: 375, height: 812 },
  { name: 'tablet-768x1024', width: 768, height: 1024 },
  { name: 'desktop-1280x800', width: 1280, height: 800 },
];

function findBrowser() {
  const candidates = [
    process.env.EDGE_PATH,
    process.env.CHUHE_BROWSER,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    '/usr/bin/microsoft-edge',
    '/usr/bin/microsoft-edge-stable',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  ].filter(Boolean);
  for (const candidate of candidates) if (existsSync(candidate)) return candidate;
  return '';
}

function stopBrowser(child) {
  if (!child || child.exitCode !== null) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    child.kill('SIGKILL');
  }
}

async function launchBrowser(executable, viewport, profileDir) {
  const args = [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--disable-dev-shm-usage',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-background-networking',
    '--disable-sync',
    '--disable-component-update',
    '--disable-default-apps',
    '--disable-features=Translate,MediaRouter,OptimizationHints,InterestFeedContentSuggestions',
    '--mute-audio',
    '--autoplay-policy=no-user-gesture-required',
    `--user-data-dir=${profileDir}`,
    '--remote-debugging-port=0',
    `--window-size=${viewport.width},${viewport.height}`,
    'about:blank',
  ];
  const child = spawn(executable, args, { stdio: 'ignore', windowsHide: true });
  const portFile = join(profileDir, 'DevToolsActivePort');
  const deadline = Date.now() + 20000;
  while (!existsSync(portFile) && Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`Edge exited before DevTools was ready (code ${child.exitCode})`);
    await sleep(100);
  }
  if (!existsSync(portFile)) throw new Error('Timed out waiting for Edge DevToolsActivePort');
  const port = Number(readFileSync(portFile, 'utf8').split(/\r?\n/)[0]);
  if (!Number.isInteger(port) || port <= 0) throw new Error('Edge returned an invalid DevTools port');

  let target = null;
  while (Date.now() < deadline) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      target = targets.find((item) => item.type === 'page' && item.webSocketDebuggerUrl);
      if (target) break;
    } catch {}
    await sleep(100);
  }
  if (!target) throw new Error('Timed out waiting for an Edge page target');
  return { child, port, target };
}

function connectCdp(webSocketDebuggerUrl, errors) {
  const ws = new WebSocket(webSocketDebuggerUrl);
  let nextId = 1;
  const pending = new Map();
  const listeners = new Map();
  const cdp = {
    on(method, handler) {
      const list = listeners.get(method) || [];
      list.push(handler);
      listeners.set(method, list);
      return () => listeners.set(method, (listeners.get(method) || []).filter((item) => item !== handler));
    },
    send(method, params = {}) {
      const id = nextId++;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        ws.send(JSON.stringify({ id, method, params }));
      });
    },
    close() { try { ws.close(); } catch {} },
  };

  ws.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (message.id) {
      const waiter = pending.get(message.id);
      if (!waiter) return;
      pending.delete(message.id);
      if (message.error) waiter.reject(new Error(`${message.error.message || 'CDP error'} (${message.error.code})`));
      else waiter.resolve(message.result);
      return;
    }
    if (!message.method) return;
    if (message.method === 'Runtime.exceptionThrown') {
      const details = message.params.exceptionDetails;
      errors.push(`exception: ${details.exception?.description || details.text}`);
      return;
    }
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
      const text = message.params.args.map((arg) => arg.value ?? arg.description ?? arg.unserializableValue ?? '').join(' ');
      errors.push(`console.error: ${text}`);
      return;
    }
    if (message.method === 'Log.entryAdded' && message.params.entry.level === 'error') {
      const entry = message.params.entry;
      errors.push(`log.error: ${entry.text}${entry.url ? ` (${entry.url})` : ''}`);
      return;
    }
    for (const handler of listeners.get(message.method) || []) {
      Promise.resolve(handler(message.params)).catch((error) => errors.push(`cdp handler: ${error.message || error}`));
    }
  });

  const openPromise = new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', () => reject(new Error('CDP WebSocket failed to open')), { once: true });
  });
  return { cdp, openPromise };
}

async function evaluate(cdp, expression) {
  const result = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  }
  return result.result.value;
}

async function waitFor(cdp, expression, label, timeout = 20000) {
  const deadline = Date.now() + timeout;
  let last;
  while (Date.now() < deadline) {
    try {
      last = await evaluate(cdp, expression);
      if (last) return last;
    } catch (error) {
      last = error.message;
    }
    await sleep(100);
  }
  throw new Error(`Timed out waiting for ${label}; last=${JSON.stringify(last)}`);
}

async function navigate(cdp, url) {
  const loaded = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out loading ${url}`)), 20000);
    const off = cdp.on('Page.loadEventFired', () => {
      clearTimeout(timer);
      off();
      resolve();
    });
  });
  await cdp.send('Page.navigate', { url });
  await loaded;
}

async function assertNoHorizontalOverflow(cdp, stage) {
  const metrics = await evaluate(cdp, `(() => {
    const de = document.documentElement;
    return {
      clientWidth: de.clientWidth,
      scrollWidth: de.scrollWidth,
      bodyWidth: document.body.scrollWidth,
      innerWidth: window.innerWidth,
    };
  })()`);
  assert.ok(metrics.scrollWidth <= metrics.clientWidth + 1,
    `${stage}: document overflows horizontally (${metrics.scrollWidth} > ${metrics.clientWidth})`);
  assert.ok(metrics.bodyWidth <= metrics.clientWidth + 1,
    `${stage}: body overflows horizontally (${metrics.bodyWidth} > ${metrics.clientWidth})`);
  return metrics;
}

async function createProxyServer(harness) {
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      const headers = {};
      for (const [key, value] of Object.entries(req.headers)) {
        if (['host', 'connection', 'content-length', 'transfer-encoding'].includes(key) || value === undefined) continue;
        headers[key] = Array.isArray(value) ? value.join(', ') : value;
      }
      let body;
      if (!['GET', 'HEAD'].includes(req.method)) {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        body = Buffer.concat(chunks);
      }
      const response = await harness.server.fetch(url.pathname + url.search, { method: req.method, headers, body });
      const outHeaders = {};
      response.headers.forEach((value, key) => {
        if (['content-encoding', 'content-length', 'transfer-encoding', 'connection', 'keep-alive'].includes(key)) return;
        outHeaders[key] = value;
      });
      res.writeHead(response.status, outHeaders);
      const payload = Buffer.from(await response.arrayBuffer());
      res.end(req.method === 'HEAD' ? undefined : payload);
    } catch (error) {
      res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
      res.end(String(error?.stack || error));
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return { server, baseUrl: `http://127.0.0.1:${server.address().port}` };
}

async function runViewport({ executable, baseUrl, viewport }) {
  const profileDir = mkdtempSync(join(tmpdir(), 'chuhe-edge-'));
  const errors = [];
  let child = null;
  let cdp = null;
  try {
    const launched = await launchBrowser(executable, viewport, profileDir);
    child = launched.child;
    const connection = connectCdp(launched.target.webSocketDebuggerUrl, errors);
    cdp = connection.cdp;
    await connection.openPromise;

    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Log.enable');
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: viewport.width,
      height: viewport.height,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await cdp.send('Fetch.enable', {
      patterns: [
        { urlPattern: 'https://fonts.googleapis.com/*', requestStage: 'Request' },
        { urlPattern: 'https://fonts.gstatic.com/*', requestStage: 'Request' },
      ],
    });
    cdp.on('Fetch.requestPaused', async ({ requestId, request }) => {
      if (request.url.startsWith('https://fonts.googleapis.com/') || request.url.startsWith('https://fonts.gstatic.com/')) {
        await cdp.send('Fetch.fulfillRequest', {
          requestId,
          responseCode: 200,
          responseHeaders: [
            { name: 'Content-Type', value: request.url.startsWith('https://fonts.googleapis.com/') ? 'text/css; charset=utf-8' : 'font/woff2' },
            { name: 'Access-Control-Allow-Origin', value: '*' },
          ],
          body: '',
        });
      } else {
        await cdp.send('Fetch.continueRequest', { requestId });
      }
    });

    await navigate(cdp, `${baseUrl}/`);
    await waitFor(cdp,
      "document.readyState === 'complete' && document.querySelectorAll('#board .cell').length === 90 && !!window.ChuheRecordParser && !!window.ChuheAnalysis && !!document.querySelector('#record-import')",
      'app and enhancement scripts');

    const viewportMetrics = await evaluate(cdp, '({ width: window.innerWidth, height: window.innerHeight })');
    assert.ok(Math.abs(viewportMetrics.width - viewport.width) <= 1, `viewport width ${viewportMetrics.width} != ${viewport.width}`);
    await assertNoHorizontalOverflow(cdp, `${viewport.name} lobby`);
    const lobby = await evaluate(cdp, `(() => {
      const rect = (selector) => {
        const node = document.querySelector(selector);
        if (!node) return null;
        const r = node.getBoundingClientRect();
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
      };
      return {
        form: rect('#join-form'),
        submit: rect('#join-submit'),
        brand: rect('.brand'),
        heading: rect('.intro h1'),
        formVisible: document.querySelector('#join-form').getBoundingClientRect().width > 0,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        clientWidth: document.documentElement.clientWidth,
      };
    })()`);
    assert.equal(lobby.formVisible, true);
    assert.ok(lobby.form.width > 0 && lobby.form.height > 0);
    assert.ok(lobby.form.left >= -1 && lobby.form.right <= lobby.clientWidth + 1, 'lobby form must fit viewport width');
    assert.ok(lobby.submit.left >= -1 && lobby.submit.right <= lobby.clientWidth + 1, 'join button must fit viewport width');
    assert.ok(lobby.brand.top >= -1 && lobby.brand.bottom <= viewport.height + 1, 'brand must be visible on first screen');
    assert.ok(lobby.heading.top >= -1 && lobby.heading.top < viewport.height, 'intro heading must start on first screen');

    await evaluate(cdp, `(() => {
      document.querySelector('input[name="game-mode"][value="solo"]').click();
      document.querySelector('#name').value = 'E2E 棋手';
      const red = document.querySelector('input[name="preferred-color"][value="red"]');
      if (red) red.checked = true;
      document.querySelector('#join-form').requestSubmit();
      return true;
    })()`);
    await waitFor(cdp,
      "!document.querySelector('#game').classList.contains('hidden') && document.querySelector('#game-title').textContent === '人機對戰' && document.querySelectorAll('#board .cell').length === 90 && typeof localMode !== 'undefined' && localMode === true",
      'solo game start');
    await evaluate(cdp, "document.querySelector('#board').scrollIntoView({ block: 'center' })");
    await sleep(100);
    await assertNoHorizontalOverflow(cdp, `${viewport.name} solo game`);
    const board = await evaluate(cdp, `(() => {
      const node = document.querySelector('#board');
      const r = node.getBoundingClientRect();
      return {
        left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height,
        clientWidth: document.documentElement.clientWidth, innerHeight: window.innerHeight,
        cells: node.querySelectorAll('.cell').length,
        pieces: node.querySelectorAll('.piece').length,
        status: document.querySelector('#status').textContent,
      };
    })()`);
    assert.equal(board.cells, 90);
    assert.equal(board.pieces, 32);
    assert.ok(board.width > 0 && board.height > 0);
    assert.ok(board.left >= -1 && board.right <= board.clientWidth + 1, 'board must fit viewport width');
    assert.ok(board.top >= -1 && board.bottom <= board.innerHeight + 1, 'board should fit the viewport after scrolling');

    await evaluate(cdp, "document.querySelector('#board .cell[data-x=\"1\"][data-y=\"9\"]').click()");
    await waitFor(cdp, "document.querySelector('#board .cell[data-x=\"1\"][data-y=\"9\"] .piece.selected') !== null", 'piece selection');
    await evaluate(cdp, "document.querySelector('#board .cell[data-x=\"2\"][data-y=\"7\"]').click()");
    await waitFor(cdp,
      "typeof state !== 'undefined' && state.history.length >= 3 && !document.querySelector('#status').textContent.includes('電腦思考中')",
      'player move and AI reply', 20000);
    const afterMove = await evaluate(cdp, `(() => ({
      history: state.history.map((item) => item.label),
      turn: state.turn,
      status: document.querySelector('#status').textContent,
      blackHorseAt: state.board[2][2]?.t || null,
    }))()`);
    assert.ok(afterMove.history.length >= 3, 'solo game should contain player and AI moves');
    assert.ok(afterMove.history[1] && afterMove.history[2], 'both moves should be recorded');
    assert.equal(afterMove.turn, 'red');

    await evaluate(cdp, "document.querySelector('#restart').click()");
    await waitFor(cdp, "document.querySelector('#confirm-action').open === true", 'restart confirmation dialog');
    const dialog = await evaluate(cdp, `(() => {
      const node = document.querySelector('#confirm-action');
      const r = node.getBoundingClientRect();
      const accept = getComputedStyle(document.querySelector('#confirm-accept'));
      const cancel = getComputedStyle(document.querySelector('#confirm-cancel'));
      return {
        open: node.open,
        left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height,
        clientWidth: document.documentElement.clientWidth,
        innerHeight: window.innerHeight,
        acceptBorder: accept.borderTopStyle + ' ' + accept.borderTopWidth,
        cancelBorder: cancel.borderTopStyle + ' ' + cancel.borderTopWidth,
      };
    })()`);
    assert.equal(dialog.open, true);
    assert.ok(dialog.width > 0 && dialog.height > 0);
    assert.ok(Math.abs((dialog.left + dialog.right) / 2 - dialog.clientWidth / 2) <= 2, 'confirmation dialog must be horizontally centered');
    assert.ok(Math.abs((dialog.top + dialog.bottom) / 2 - dialog.innerHeight / 2) <= 2, 'confirmation dialog must be vertically centered');
    assert.ok(dialog.left >= -1 && dialog.right <= dialog.clientWidth + 1);
    assert.ok(dialog.top >= -1 && dialog.bottom <= dialog.innerHeight + 1);
    assert.match(dialog.acceptBorder, /^(solid|double|groove|ridge|inset|outset) [1-9]/);
    assert.match(dialog.cancelBorder, /^(solid|double|groove|ridge|inset|outset) [1-9]/);
    await evaluate(cdp, "document.querySelector('#confirm-cancel').click()");
    await waitFor(cdp, "document.querySelector('#confirm-action').open === false", 'confirmation dialog close');
    await assertNoHorizontalOverflow(cdp, `${viewport.name} after dialog`);

    const pgn = `[Format "ICCS"]\n[Red "E2E Red"]\n[Black "E2E Black"]\n[Result "1-0"]\n\n1. h2-e2 h7-e7 2. b0-c2 b9-c7 1-0`;
    const dispatched = await evaluate(cdp, `(() => {
      const input = document.querySelector('#record-import');
      if (!input) return 'missing input';
      const file = new File([${JSON.stringify(pgn)}], 'e2e.xqg', { type: 'text/plain' });
      const transfer = new DataTransfer();
      transfer.items.add(file);
      input.files = transfer.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return transfer.files.length;
    })()`);
    assert.equal(dispatched, 1);
    await waitFor(cdp,
      "document.querySelector('#game-title').textContent === '匯入棋譜分析' && typeof state !== 'undefined' && state.history.length === 5 && replayActive === true && sandboxActive === false",
      'record import');
    await assertNoHorizontalOverflow(cdp, `${viewport.name} imported replay`);
    const imported = await evaluate(cdp, `(() => ({
      cells: document.querySelectorAll('#board .cell').length,
      panel: !!document.querySelector('#analysis-panel'),
      replayHidden: document.querySelector('#replay-panel').classList.contains('hidden'),
      replayIndex,
      labels: state.history.map((item) => item.label),
      redCannon: state.history[4].position.board[7][4],
      blackCannon: state.history[4].position.board[2][4],
      turn: state.history[4].position.turn,
      annotations: Object.keys(window.ChuheAnalysis.annotations).length,
    }))()`);
    assert.equal(imported.cells, 90);
    assert.equal(imported.panel, true);
    assert.equal(imported.replayHidden, false);
    assert.equal(imported.replayIndex, 0);
    assert.deepEqual(imported.labels, ['開局', '炮二平五', '砲８平５', '傌八進七', '馬２進３']);
    assert.equal(imported.redCannon.t, 'C');
    assert.equal(imported.redCannon.c, 'red');
    assert.equal(imported.blackCannon.t, 'C');
    assert.equal(imported.blackCannon.c, 'black');
    assert.equal(imported.turn, 'red');

    await evaluate(cdp, "document.querySelector('#replay-next').click()");
    await waitFor(cdp, "typeof replayIndex !== 'undefined' && replayIndex === 1", 'replay step forward');
    await evaluate(cdp, "document.querySelector('#analysis-branch').click()");
    await waitFor(cdp, "typeof sandboxActive !== 'undefined' && sandboxActive === true && window.ChuheAnalysis.branchFrom === 1 && replayActive === false", 'sandbox branch from replay');
    const branch = await evaluate(cdp, `(() => ({
      controlsHidden: document.querySelector('#sandbox-controls').classList.contains('hidden'),
      status: document.querySelector('#status').textContent,
      history: state.history.length,
    }))()`);
    assert.equal(branch.controlsHidden, false);
    assert.match(branch.status, /沙盤推演/);
    await assertNoHorizontalOverflow(cdp, `${viewport.name} sandbox branch`);
    await evaluate(cdp, "document.querySelector('#sandbox-exit').click()");
    await waitFor(cdp, "sandboxActive === false && replayActive === true && replayIndex === 1", 'sandbox exit restores replay position');
    const restored = await evaluate(cdp, `(() => ({
      title: document.querySelector('#game-title').textContent,
      status: document.querySelector('#status').textContent,
      index: replayIndex,
    }))()`);
    assert.equal(restored.title, '匯入棋譜分析');
    assert.match(restored.status, /棋譜回放 · 第 1\/4 手/);
    await assertNoHorizontalOverflow(cdp, `${viewport.name} restored replay`);

    await sleep(300);
    assert.deepEqual(errors, [], `${viewport.name}: browser errors detected`);
    return { name: viewport.name, moves: afterMove.history.length, replayPlies: imported.labels.length - 1 };
  } finally {
    if (cdp) cdp.close();
    stopBrowser(child);
    await sleep(200);
    rmSync(profileDir, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 });
  }
}

const executable = findBrowser();
if (!executable) {
  console.log('[browser-edge] Microsoft Edge not found; skipping headless browser checks');
  process.exit(0);
}

const { startHarness } = await import('./harness.mjs');
const harness = await startHarness();
const proxy = await createProxyServer(harness);
const completed = [];
try {
  for (const viewport of VIEWPORTS) {
    try {
      completed.push(await runViewport({ executable, baseUrl: proxy.baseUrl, viewport }));
      console.log(`[browser-edge] ${viewport.name}: lobby, solo AI move, centered dialog, import/replay, sandbox branch passed`);
    } catch (error) {
      throw new Error(`${viewport.name}: ${error.message}`);
    }
  }
} finally {
  await new Promise((resolve) => proxy.server.close(resolve));
  await harness.server.close();
}

console.log(`[browser-edge] passed ${completed.map((item) => item.name).join(', ')} with ${executable}`);
