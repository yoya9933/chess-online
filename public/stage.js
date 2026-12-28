(() => {
  const game = $('#game');
  const drawer = $('#settings');
  const sidebar = $('.game-info');
  const narrow = matchMedia('(max-width: 900px)');
  const replayButtons = $('.replay-buttons');
  function placeReplay() {
    const docked = narrow.matches && replayActive;
    if (docked === (replayButtons.parentElement === $('#sandbox-toolbar'))) return;
    if (docked) $('#sandbox-toolbar').append(replayButtons);
    else $('#replay-label').after(replayButtons);
  }
  function placeSettings() {
    placeReplay();
    if (drawer.open) drawer.close();
    if (narrow.matches) drawer.append(sidebar);
    else game.append(sidebar);
  }
  narrow.addEventListener('change', placeSettings);
  placeSettings();
  $('#open-settings').onclick = () => drawer.showModal();
  $('#close-settings').onclick = () => drawer.close();
  drawer.addEventListener('click', event => {
    if (event.target.closest('#setup-enter, #replay-start, #replay-sandbox, #restart, #copy-link, #copy-watch-link, #analysis-branch')) drawer.close();
  });

  const theme = $('#theme-toggle');
  function setTheme(wood) {
    game.dataset.theme = wood ? 'wood' : 'jade';
    theme.setAttribute('aria-pressed', String(wood));
    theme.querySelector('span').textContent = wood ? '經典木紋' : '霓虹墨玉';
    theme.title = wood ? '切換至霓虹墨玉' : '切換至經典木紋';
  }
  setTheme(localStorage.getItem('xiangqi-theme') === 'wood');
  theme.onclick = () => {
    setTheme(game.dataset.theme !== 'wood');
    localStorage.setItem('xiangqi-theme', game.dataset.theme);
  };

  function paintStage() {
    placeReplay();
    const history = localMode && myColor === 'spectator';
    const watching = myColor === 'spectator';
    const editing = setupActive || replayActive || sandboxActive;
    const finished = state.winner || state.result?.finished;
    game.classList.toggle('watching', watching);
    game.classList.toggle('editing', editing);
    game.classList.toggle('finished', Boolean(finished && !localMode));
    game.classList.toggle('black-view', myColor === 'black');
    $('#undo-request').classList.toggle('hidden', editing || watching ||
      (!localMode && (state.variant === 'jieqi' || Boolean(finished) || players.length < 2)));
    for (const side of ['red', 'black']) {
      const seat = $('#seat-' + side);
      const player = players.find(p => p.color === side);
      seat.querySelector('span').textContent = player ? player.name + (side === myColor ? '（你）' : '') : '等待加入';
      seat.querySelector('small').textContent = !player || history ? '' : localMode
        ? (side === myColor ? '本機' : '電腦') : player.online === false ? '離線' : '在線';
      seat.classList.toggle('present', Boolean(player && (localMode || player.online !== false)));
      seat.classList.toggle('turn', Boolean(!finished && player && state.turn === side && players.length >= 2));
    }
    if (drawer.open && $('.board-area dialog[open]')) drawer.close();
    if (!game.classList.contains('hidden') && !game.contains($('#toast'))) $('.board-area').append($('#toast'));
  }
  window.ChuheAppEvents.on('render', paintStage);
  paintStage();
})();
