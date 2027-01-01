(() => {
  function fetchVersionMetadata() {
    if (!window.__chuheVersionPromise) {
      window.__chuheVersionPromise = fetch('/version.json', { cache: 'no-store' })
        .then((response) => (response.ok ? response.json() : null))
        .catch(() => null);
    }
    return window.__chuheVersionPromise;
  }

  function insertStylesheets(files, cacheKey, beforeSelector) {
    const anchor = beforeSelector ? document.querySelector(beforeSelector) : null;
    for (const file of files) {
      if (document.querySelector(`link[rel="stylesheet"][href="/${file}"], link[rel="stylesheet"][href^="/${file}?"]`)) continue;
      const stylesheet = document.createElement('link');
      stylesheet.rel = 'stylesheet';
      stylesheet.href = `/${file}?v=${encodeURIComponent(cacheKey)}`;
      if (anchor?.parentNode) anchor.parentNode.insertBefore(stylesheet, anchor);
      else document.head.appendChild(stylesheet);
    }
  }

  async function loadEnhancements() {
    let cacheKey = String(Date.now());
    const info = await fetchVersionMetadata();
    if (info) cacheKey = info.commit || info.version || cacheKey;

    insertStylesheets(
      ['enhancements-runtime.css','diagnostics.css','game-ux.css','pwa.css','record-system.css','history.css'],
      cacheKey,
      'link[rel="stylesheet"][href^="/accessibility.css"]'
    );
    insertStylesheets(
      ['platform-runtime.css','analysis.css','timeout-finish.css','match-panel.css'],
      cacheKey,
      'link[rel="stylesheet"][href^="/solo-setup.css"]'
    );

    for (const file of ['enhancements-runtime.js','diagnostics-client.js','pwa-client.js','record-parser.js','record-system.js','history-client.js','accessibility.js','performance-client.js','platform-runtime.js','realtime-client.js','clock-client.js','spectator-client.js','ai-client.js','analysis-client.js','timeout-finish.js','stage.js']) {
      const script = document.createElement('script');
      script.async = false;
      script.src = `/${file}?v=${encodeURIComponent(cacheKey)}`;
      document.body.appendChild(script);
    }
  }
  loadEnhancements();
})();
