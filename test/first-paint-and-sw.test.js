import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { assertCurrentShell } from '../scripts/assertions.js';

const indexHtml = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const loaderSrc = readFileSync(new URL('../public/enhancements-loader.js', import.meta.url), 'utf8');
const historySrc = readFileSync(new URL('../public/history-client.js', import.meta.url), 'utf8');
const updatesSrc = readFileSync(new URL('../public/chess-ui-updates.js', import.meta.url), 'utf8');
const pwaSrc = readFileSync(new URL('../public/pwa-client.js', import.meta.url), 'utf8');
const swSrc = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');

test('core first-paint stylesheets load statically in head without duplicate dynamic insertion', () => {
  const head = indexHtml.slice(0, indexHtml.indexOf('</head>'));
  const expectedOrder = [
    '/style.css',
    '/accessibility.css',
    '/solo-setup.css',
    '/responsive.css',
    '/stage.css',
  ];
  let prevIndex = -1;
  for (const href of expectedOrder) {
    const idx = head.indexOf(`<link rel="stylesheet" href="${href}">`);
    assert.ok(idx > prevIndex, `${href} must be statically linked in <head> in order`);
    prevIndex = idx;
  }

  for (const staticCss of ['accessibility.css', 'solo-setup.css', 'responsive.css', 'stage.css']) {
    assert.doesNotMatch(
      loaderSrc,
      new RegExp(`'${staticCss.replace('.', '\\.')}'`),
      `enhancements-loader.js must not dynamically append static ${staticCss}`
    );
  }
  assert.match(loaderSrc, /insertBefore\(stylesheet, anchor\)/);
});

test('lobby static markup prevents SVG black-box flash and late #recent-games insertion', () => {
  const lobby = indexHtml.slice(indexHtml.indexOf('<section id="lobby"'), indexHtml.indexOf('<section id="game"'));
  const svgs = lobby.match(/<svg\b[^>]*>/g) || [];
  assert.equal(svgs.length, 4);
  for (const svg of svgs) {
    assert.match(svg, /\bwidth="\d+"/);
    assert.match(svg, /\bheight="\d+"/);
    assert.match(svg, /\bfill="none"/);
  }

  assert.match(lobby, /<button id="recent-games" type="button" class="secondary recent-games-button">最近對局<\/button>/);
  assert.match(historySrc, /document\.querySelector\('#recent-games'\)/);
});

test('version badge does not flash v1.0.0 and shares one /version.json fetch with enhancements-loader', async () => {
  let versionFetchCalls = 0;
  let resolveFetch;
  const fetchPromise = new Promise((resolve) => { resolveFetch = resolve; });

  const inserted = [];
  const headChildren = [
    { rel: 'stylesheet', href: '/accessibility.css', parentNode: null },
    { rel: 'stylesheet', href: '/solo-setup.css', parentNode: null },
  ];
  const header = {
    insertBefore(node) { inserted.push(node); },
  };
  const connection = {};
  const body = { appendChild() {} };
  const head = {
    appendChild(node) { headChildren.push(node); },
    insertBefore(node, ref) {
      const idx = headChildren.indexOf(ref);
      if (idx >= 0) headChildren.splice(idx, 0, node);
      else headChildren.push(node);
    },
  };
  for (const child of headChildren) child.parentNode = head;

  const document = {
    head,
    body,
    querySelector(sel) {
      if (sel === 'header') return header;
      if (sel === '#connection') return connection;
      if (sel === 'link[rel="stylesheet"][href^="/accessibility.css"]') return headChildren.find((c) => c.href === '/accessibility.css');
      if (sel === 'link[rel="stylesheet"][href^="/solo-setup.css"]') return headChildren.find((c) => c.href === '/solo-setup.css');
      return null;
    },
    createElement(tag) {
      return { tagName: tag.toUpperCase(), style: {}, setAttribute() {} };
    },
  };
  const windowObj = {};
  const context = {
    window: windowObj,
    document,
    fetch(url) {
      if (url === '/version.json') {
        versionFetchCalls += 1;
        return fetchPromise;
      }
      throw new Error(`Unexpected fetch: ${url}`);
    },
    URL,
  };

  runInNewContext(updatesSrc, context);
  runInNewContext(loaderSrc, context);

  assert.equal(versionFetchCalls, 1, 'chess-ui-updates.js and enhancements-loader.js must share one /version.json fetch');
  assert.equal(inserted.length, 1);
  assert.equal(inserted[0].id, 'app-version');
  assert.equal(inserted[0].textContent, '', 'version badge must not pre-populate v1.0.0 before /version.json resolves');
  assert.equal(inserted[0].style.visibility, 'hidden');

  resolveFetch({
    ok: true,
    async json() {
      return { version: '1.24.6', commit: 'abcdef1234567890', deployedAt: '2027-01-01T00:00:00Z' };
    },
  });
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));

  assert.equal(inserted[0].textContent, 'v1.24.6 · abcdef1');
  assert.equal(inserted[0].style.visibility, 'visible');
  assert.ok(
    headChildren.findIndex((c) => String(c.href).startsWith('/match-panel.css')) <
    headChildren.findIndex((c) => String(c.href) === '/solo-setup.css'),
    'dynamic match-panel.css must be inserted before static solo-setup.css'
  );
});

test('pwa-client registers Service Worker immediately when document.readyState is already complete', async () => {
  const registered = [];
  let updateCalls = 0;
  let loadListeners = 0;
  const registration = {
    waiting: null,
    installing: null,
    addEventListener() {},
    async update() { updateCalls += 1; },
  };
  const context = {
    document: {
      readyState: 'complete',
      head: { appendChild() {} },
      body: { appendChild() {} },
      createElement() { return { style: {}, setAttribute() {}, querySelector() {} }; },
      querySelector() { return null; },
    },
    window: {
      addEventListener(event) { if (event === 'load') loadListeners += 1; },
    },
    navigator: {
      serviceWorker: {
        controller: null,
        async register(url, options) {
          registered.push({ url, options });
          return registration;
        },
        addEventListener() {},
      },
    },
    location: { reload() {} },
    console,
  };

  runInNewContext(pwaSrc, context);
  await new Promise((r) => setImmediate(r));

  assert.equal(loadListeners, 0);
  assert.equal(registered.length, 1);
  assert.equal(registered[0].url, '/sw.js');
  assert.equal(registered[0].options.scope, '/');
  assert.equal(registered[0].options.updateViaCache, 'none');
  assert.equal(updateCalls, 1);
});

test('service worker skips waiting, claims clients, and serves JS/CSS network-first with offline fallback', async () => {
  assertCurrentShell(swSrc);
  assert.doesNotMatch(swSrc, /ignoreSearch/);

  const listeners = new Map();
  let skipWaitingCalled = false;
  let clientsClaimCalled = false;
  const cacheData = new Map();

  function getStore(name) {
    if (!cacheData.has(name)) cacheData.set(name, new Map());
    const map = cacheData.get(name);
    return {
      async addAll(reqs) {
        for (const req of reqs) {
          const url = typeof req === 'string' ? req : req.url;
          map.set(url, { body: `precached:${url}`, ok: true, clone() { return this; } });
        }
      },
      async put(key, val) {
        const k = typeof key === 'string' ? key : key.url;
        map.set(k, val);
      },
      async match(key) {
        const k = typeof key === 'string' ? key : key.url;
        return map.get(k);
      },
    };
  }

  let networkOnline = true;
  let networkVersion = 'v2';

  const selfObj = {
    location: { origin: 'https://example.test' },
    addEventListener(type, fn) { listeners.set(type, fn); },
    async skipWaiting() { skipWaitingCalled = true; },
    clients: { async claim() { clientsClaimCalled = true; } },
  };
  const cachesObj = {
    async open(name) { return getStore(name); },
    async keys() { return Array.from(cacheData.keys()); },
    async delete(name) { return cacheData.delete(name); },
    async match(key) {
      const k = typeof key === 'string' ? key : key.url;
      for (const map of cacheData.values()) {
        if (map.has(k)) return map.get(k);
      }
      return undefined;
    },
  };

  cacheData.set('chuhe-shell-v1.24.5-hardening', new Map([['/app.js', { body: 'stale-v1', ok: true }]]));

  runInNewContext(swSrc, {
    self: selfObj,
    caches: cachesObj,
    URL,
    Request: class FakeRequest { constructor(url, opts) { this.url = url; this.opts = opts; } },
    async fetch(req) {
      if (!networkOnline) throw new Error('offline');
      const url = typeof req === 'string' ? req : req.url;
      return { body: `network:${networkVersion}:${url}`, ok: true, clone() { return this; } };
    },
  });

  // install -> precache + skipWaiting
  let installPromise;
  listeners.get('install')({ waitUntil(p) { installPromise = p; } });
  await installPromise;
  assert.equal(skipWaitingCalled, true);

  // activate -> remove old cache + claim clients
  let activatePromise;
  listeners.get('activate')({ waitUntil(p) { activatePromise = p; } });
  await activatePromise;
  assert.equal(clientsClaimCalled, true);
  assert.equal(cacheData.has('chuhe-shell-v1.24.5-hardening'), false);

  // fetch online -> network-first for JS/CSS (even with ?v= query)
  let responsePromise;
  listeners.get('fetch')({
    request: { method: 'GET', url: 'https://example.test/stage.css?v=newsha', mode: 'no-cors' },
    respondWith(p) { responsePromise = p; },
  });
  const onlineRes = await responsePromise;
  assert.equal(onlineRes.body, 'network:v2:https://example.test/stage.css?v=newsha');

  // fetch offline -> falls back to canonical cached pathname
  networkOnline = false;
  listeners.get('fetch')({
    request: { method: 'GET', url: 'https://example.test/stage.css?v=other', mode: 'no-cors' },
    respondWith(p) { responsePromise = p; },
  });
  const offlineRes = await responsePromise;
  assert.equal(offlineRes.body, 'network:v2:https://example.test/stage.css?v=newsha');
});
