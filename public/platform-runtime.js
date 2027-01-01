(() => {
  const platform = window.ChuhePlatform = window.ChuhePlatform || {};

  const colorName = (color) => window.ChuheText.colorName(color);
  function resultLabel(result) {
    const labels = {
      resign: '認輸',
      'draw-agreed': '協議和棋',
      repetition: '三次重複局面',
      'long-check': '長將循環判負',
      'long-chase': '長捉循環判負',
      checkmate: '將死',
      'king-capture': '將帥被吃',
      'no-legal-move': '無合法著法',
      timeout: '時間到',
    };
    return labels[result?.type] || '棋局結束';
  }
  function finishedText(result) {
    if (!result?.finished) return '';
    if (result.type === 'timeout') {
      return window.ChuheText.timeout(result)?.resultText || '';
    }
    const reason = resultLabel(result);
    return result.winner ? `${colorName(result.winner)}勝出 · ${reason}` : `和棋 · ${reason}`;
  }
  async function api(action, extra = {}) {
    const response = await fetch('/api/adjudication', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Player-Token': playerToken,
      },
      body: JSON.stringify({ action, roomId, revision: stateRevision, ...extra }),
      cache: 'no-store',
    });
    let data = {};
    try { data = await response.json(); } catch {}
    if (!response.ok) {
      const error = new Error(data.error || '操作失敗');
      error.requestId = response.headers.get('X-Request-ID') || '';
      window.reportAppError?.(error);
      throw error;
    }
    await window.xiangqiPerformance.forceSync();
    return data;
  }

  const response = $('#draw-response');
  const finish = $('#finish-panel');
  let previousOffer = null;
  let resultShown = false;

  async function submit(action, extra, message) {
    try {
      await api(action, extra);
      if (message) toast(message);
    } catch (error) { toast(error.message); }
  }

  $('#draw-request').onclick = () => submit('request-draw', {}, '和棋請求已送出');
  $('#resign-game').onclick = () => {
    confirmAction('確定認輸？', '認輸後，本局將由對方獲勝。', '認輸', () => submit('resign'));
  };
  $('#draw-accept').onclick = () => submit('respond-draw', { accept: true });
  $('#draw-reject').onclick = () => submit('respond-draw', { accept: false }, '已拒絕和棋，繼續對局');
  response.oncancel = event => {
    event.preventDefault();
    $('#draw-reject').click();
  };
  $('#view-board').onclick = () => finish.close();
  $('#play-again').onclick = () => {
    finish.close();
    $('#restart').click();
  };

  function renderAdjudication() {
    const player = myColor !== 'spectator';
    const live = !sandboxActive && !replayActive && !setupActive;
    const finished = Boolean(state.result?.finished || state.winner);
    const online = live && player && !localMode && !finished;
    const offer = state.drawRequestBy;
    const incoming = online && offer && offer !== myColor;
    $('#adjudication-panel').classList.toggle('hidden', !online || players.length < 2);
    $('#draw-request').disabled = Boolean(offer);
    $('#draw-label').textContent = offer === myColor ? '等待回覆' : '提議和棋';
    if (incoming) {
      $('#draw-message').textContent = colorName(offer) + '提議和棋';
      if (!response.open) response.showModal();
    } else if (response.open) response.close();

    if (!live || (localMode && !player)) return;
    if (previousOffer === myColor && !offer && !finished) toast('和棋請求未成立，繼續對局');
    previousOffer = offer;
    if (!finished) {
      resultShown = false;
      if (finish.open) finish.close();
      return;
    }

    const winner = state.result?.winner || state.winner;
    const title = winner === 'draw' || !winner ? '和棋' : colorName(winner) + '勝出';
    const reason = state.result?.finished ? resultLabel(state.result)
      : !state.board.flat().some(piece => piece?.c === state.turn && piece.t === 'K')
        ? '將帥被吃' : inCheck(state.turn, state.board) ? '將死' : '無合法著法';
    const text = finishedText(state.result) || title + ' · ' + reason;
    $('#status').textContent = text;
    document.title = text + ' · 楚河棋局';
    $('#finish-title').textContent = title;
    $('#finish-reason').textContent = reason;
    $('#play-again').classList.toggle('hidden', !player);
    if (!resultShown) {
      if (state.result?.type === 'long-check') toast(reason);
      else $('#toast').classList.remove('show');
      resultShown = true;
      finish.showModal();
    }
  }

  window.ChuheAppEvents.on('render', renderAdjudication);
  window.ChuheAppEvents.on('beforeClick', () => !(state?.result?.finished || state?.winner === 'draw'));

  platform.adjudication = { api, render: renderAdjudication, resultLabel, finishedText };
  renderAdjudication();
})();
