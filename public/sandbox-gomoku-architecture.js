(() => {
  const board = document.querySelector("#board");
  const connection = document.querySelector("#connection");
  const status = document.querySelector("#status");
  const enterButton = document.querySelector("#sandbox-enter");
  const previousButton = document.querySelector("#sandbox-prev");
  const nextButton = document.querySelector("#sandbox-next");
  const exitButton = document.querySelector("#sandbox-exit");

  if (!board || !status || !enterButton || !previousButton || !nextButton || !exitButton) return;

  function sandboxStatusText() {
    const winner = state?.winner;
    if (winner) return `推演結果：${winner === "red" ? "紅方" : "黑方"}獲勝`;
    const side = state?.turn === "red" ? "紅方" : "黑方";
    return `沙盤推演 · 第 ${sandboxIndex} 步 · 輪到${side}`;
  }

  function applySandboxPresentation() {
    board.classList.toggle("sandbox-frame", sandboxActive);
    if (!sandboxActive) return;
    status.textContent = sandboxStatusText();
    if (connection) connection.innerHTML = "<i></i> SANDBOX";
  }

  window.ChuheAppEvents.on('render', applySandboxPresentation);
  window.ChuheAppEvents.on('renderSandbox', () => board.classList.toggle("sandbox-frame", sandboxActive));

  window.ChuheSandbox = {
  enter() {
    if (movePending) return false;
    if (sandboxActive) return true;
    stopAi();
    if (replayActive) {
      sandboxReplaySnapshot = {
        index: replayIndex,
        liveState: cloneState(liveState || state),
        revision: typeof stateRevision === "number" ? stateRevision : null
      };
    } else {
      sandboxReplaySnapshot = null;
      liveState = cloneState(state);
    }
    replayActive = false;
    const initialSnapshot = cloneState(state);
    initialSnapshot.winner = null;
    delete initialSnapshot.result;
    initialSnapshot.lastAction = null;
    sandboxHistory = [initialSnapshot];
    sandboxIndex = 0;
    sandboxActive = true;
    state = cloneState(initialSnapshot);
    selected = null;
    lastMove = null;
    renderSandbox();
    render();
    renderUndo();
    return true;
  },

  step(delta) {
    const nextIndex = sandboxIndex + delta;
    if (nextIndex < 0 || nextIndex >= sandboxHistory.length) return;
    sandboxIndex = nextIndex;
    state = cloneState(sandboxHistory[sandboxIndex]);
    selected = null;
    lastMove = null;
    renderSandbox();
    render();
  },

  exit() {
    if (!sandboxActive) return false;
    sandboxActive = false;
    if (sandboxReplaySnapshot) {
      const snapshot = sandboxReplaySnapshot;
      sandboxReplaySnapshot = null;
      const revisionChanged = snapshot.revision !== null && typeof stateRevision === "number" && stateRevision !== snapshot.revision;
      const liveStateChanged = Boolean(liveState && snapshot.liveState && JSON.stringify(liveState) !== JSON.stringify(snapshot.liveState));
      if (!revisionChanged && !liveStateChanged) liveState = cloneState(snapshot.liveState);
      const history = liveState?.history || [];
      replayActive = history.length > 1;
      replayIndex = Math.max(0, Math.min(snapshot.index, Math.max(0, history.length - 1)));
      state = history[replayIndex]?.position
        ? { ...cloneState(history[replayIndex].position), history: cloneState(history) }
        : cloneState(liveState || snapshot.liveState);
    } else {
      state = cloneState(liveState || state);
      liveState = null;
      replayActive = false;
      replayIndex = 0;
    }
    sandboxHistory = [];
    sandboxIndex = 0;
    selected = null;
    lastMove = null;
    board.classList.remove("sandbox-frame");
    renderSandbox();
    render();
    renderUndo();

    if (localMode) {
      if (connection) connection.innerHTML = replayActive || myColor === "spectator" ? "<i></i> 棋譜回放" : "<i></i> 單機模式";
      scheduleAiMove();
      return true;
    }

    if (connection) connection.innerHTML = "<i></i> 重新同步中";
    void window.xiangqiPerformance.forceSync();
    return true;
  } };

  enterButton.onclick = enterSandbox;
  previousButton.onclick = () => stepSandbox(-1);
  nextButton.onclick = () => stepSandbox(1);
  exitButton.onclick = exitSandbox;
})();
