(() => {
  const game = document.querySelector("#game");
  const gameInfo = document.querySelector(".game-info");
  const headingBlock = gameInfo?.firstElementChild;
  const modeEyebrow = headingBlock?.querySelector(".eyebrow");
  const gameTitle = document.querySelector("#game-title");
  const roomLabel = document.querySelector("#room-label");
  const copyLink = document.querySelector("#copy-link");
  const toolGrid = document.querySelector(".side-tool-grid");
  const actions = document.querySelector(".actions");
  const restartButton = document.querySelector("#restart");
  const leaveLink = actions?.querySelector('a[href="/"]');

  if (!game || !gameInfo) return;

  function canChangeSide() {
    const isPlayer = myColor === "red" || myColor === "black";
    return isPlayer && !hasStarted() && !sandboxActive && !replayActive;
  }

  function restoreRestartButton() {
    if (!restartButton || !actions) return;
    restartButton.classList.remove("secondary", "solo-restart-tool");
    restartButton.classList.add("text-button");
    if (leaveLink) actions.insertBefore(restartButton, leaveLink);
    else actions.appendChild(restartButton);
  }

  function applySoloPanel() {
    game.classList.toggle("solo-mode", localMode);

    if (document.body.classList.contains("history-mode") || (localMode && myColor === "spectator")) return;
    if (localMode) {
      if (modeEyebrow) modeEyebrow.textContent = "SOLO MATCH";
      if (gameTitle) gameTitle.textContent = "人機對戰";
      if (roomLabel) roomLabel.textContent = `單機模式 · ${state.variant === "jieqi" ? "揭棋" : "標準象棋"}`;
      copyLink?.classList.add("hidden");
      if (restartButton && toolGrid) {
        restartButton.classList.remove("text-button");
        restartButton.classList.add("secondary", "solo-restart-tool");
        const setupButton = document.querySelector("#setup-enter");
        if (setupButton) toolGrid.insertBefore(restartButton, setupButton);
        else toolGrid.appendChild(restartButton);
      }
      return;
    }

    if (modeEyebrow) modeEyebrow.textContent = "PRIVATE MATCH";
    if (gameTitle) gameTitle.textContent = (myColor === "spectator" ? "觀戰 · " : "") + (state.variant === "jieqi" ? "揭棋對局" : "好友對局");
    if (roomLabel && roomId) roomLabel.textContent = `房間代碼 · ${roomId}`;
    copyLink?.classList.remove("hidden");
    restoreRestartButton();
  }

  function renderCapturedRecord() {
    const panel = document.querySelector("#captured-panel");
    const list = document.querySelector("#captured-list");
    const visible = state.variant === "jieqi" && (myColor === "red" || myColor === "black");
    panel?.classList.toggle("hidden", !visible);
    if (!visible || !panel || !list) return;

    const chip = (item, ownerSide) => {
      const hidden = item.hidden !== false;
      const isMine = ownerSide === myColor;
      if (hidden && !isMine) {
        const hint = "對方吃到暗子，真實棋種不可見";
        return `<span class="captured-token opponent-hidden" title="${hint}" aria-label="${hint}"><span class="captured-chip covered-capture">暗</span></span>`;
      }

      const kind = names[item.c]?.[item.t] || "暗";
      const hint = hidden ? `${kind}，吃掉時為暗子` : `${kind}，吃掉時為明子`;
      return `<span class="captured-token${hidden ? " known-hidden" : ""}" title="${hint}" aria-label="${hint}"><span class="captured-chip ${item.c}">${kind}</span>${hidden ? '<i class="capture-state-badge">暗</i>' : ""}</span>`;
    };

    const group = (side, label) => {
      const items = state.captures?.[side] || [];
      const chips = items.map((item) => chip(item, side)).join("");
      return `<div class="captured-group"><b>${label}</b><div class="captured-row">${chips || "<em>尚無吃子</em>"}</div></div>`;
    };

    const opponent = myColor === "red" ? "black" : "red";
    list.innerHTML = group(myColor, "我方吃子") + group(opponent, "對方吃子");
    const note = panel.querySelector("small");
    if (note) note.textContent = "我方暗吃顯示棋種與暗標記；對方暗吃只顯示暗";
  }
  window.ChuheAppEvents.on('renderCaptured', renderCapturedRecord);

  window.ChuheAppEvents.on('render', () => { applySoloPanel(); renderSideChoice(); });
  window.ChuheAppEvents.on('renderPlayers', () => { applySoloPanel(); renderSideChoice(); });
  window.ChuheAppEvents.on('startLocal', () => { applySoloPanel(); renderSideChoice(); });
  window.ChuheAppEvents.on('showGame', () => { applySoloPanel(); renderSideChoice(); });

  document.querySelector("#choose-red").onclick = () => changeSide("red");
  document.querySelector("#choose-black").onclick = () => changeSide("black");

  applySoloPanel();
  renderSideChoice();
})();
(() => {
  const header = document.querySelector("header");
  const connection = document.querySelector("#connection");
  if (!header || !connection) return;

  const versionLink = document.createElement("a");
  versionLink.id = "app-version";
  versionLink.href = "https://github.com/yoya9933/chess-online";
  versionLink.target = "_blank";
  versionLink.rel = "noreferrer";
  versionLink.textContent = "";
  versionLink.setAttribute("aria-label", "查看目前網站版本");
  Object.assign(versionLink.style, {
    marginLeft: "auto",
    marginRight: "18px",
    minWidth: "118px",
    minHeight: "14px",
    textAlign: "right",
    visibility: "hidden",
    color: "#9e9588",
    textDecoration: "none",
    fontFamily: "monospace",
    fontSize: "11px",
    letterSpacing: ".06em",
    whiteSpace: "nowrap",
  });
  header.insertBefore(versionLink, connection);

  if (!window.__chuheVersionPromise) {
    window.__chuheVersionPromise = fetch("/version.json", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .catch(() => null);
  }

  window.__chuheVersionPromise
    .then((metadata) => {
      if (!metadata) return;
      const version = String(metadata.version || "");
      const commit = String(metadata.commit || "");
      const isCommit = /^[0-9a-f]{7,40}$/i.test(commit);
      const shortCommit = isCommit ? commit.slice(0, 7) : "";
      if (!version && !shortCommit) return;
      versionLink.textContent = `${version ? `v${version}` : ""}${version && shortCommit ? " · " : ""}${shortCommit}`;
      if (isCommit) versionLink.href = `https://github.com/yoya9933/chess-online/commit/${commit}`;
      const deployedAt = metadata.deployedAt ? new Date(metadata.deployedAt) : null;
      versionLink.title = deployedAt && !Number.isNaN(deployedAt.getTime())
        ? `版本 v${version} · 部署 ${deployedAt.toLocaleString("zh-TW", { hour12: false })}`
        : `版本 v${version}`;
      versionLink.style.visibility = "visible";
    })
    .catch(() => {});
})();
