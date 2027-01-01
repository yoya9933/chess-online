const socketHandlers = {};
const appHooks = new Map();
window.ChuheText = {
  colorName(color, unknown = '觀戰者') {
    return color === 'red' ? '紅方' : color === 'black' ? '黑方' : unknown;
  },
  sideName(color, source = players) {
    const list = Array.isArray(source) ? source : source?.players;
    const fromPlayers = list?.find((player) => player.color === color)?.name;
    const fromHistory = source?.[color === 'red' ? 'redName' : 'blackName'];
    return fromPlayers || fromHistory || this.colorName(color, color === 'red' ? '紅方' : '黑方');
  },
  timeout(result, nameForColor = (color) => this.colorName(color)) {
    if (result?.type !== 'timeout') return null;
    const loser = result.loser === 'black' ? 'black' : 'red';
    const winner = result.winner === 'red' || result.winner === 'black'
      ? result.winner
      : (loser === 'red' ? 'black' : 'red');
    return {
      loser,
      winner,
      resultText: result.resultText || `${nameForColor(loser)}超時，${nameForColor(winner)}勝`,
      loserText: `${nameForColor(loser)}超時`,
      winnerText: `${nameForColor(winner)}勝`,
    };
  },
};
window.ChuheAppEvents = {
  on(name, callback) {
    const callbacks = appHooks.get(name) || new Set();
    callbacks.add(callback);
    appHooks.set(name, callbacks);
    return () => callbacks.delete(callback);
  },
  emit(name, detail) {
    let allowed = true;
    for (const callback of appHooks.get(name) || []) if (callback(detail) === false) allowed = false;
    return allowed;
  },
  async allow(name, detail) {
    for (const callback of appHooks.get(name) || []) if (await callback(detail) === false) return false;
    return true;
  },
};
let playerToken = localStorage.getItem("xiangqi-player-token");
if (!/^[A-Za-z0-9_-]{32,80}$/.test(playerToken || "")) {
  playerToken = crypto.randomUUID();
  localStorage.setItem("xiangqi-player-token", playerToken);
}
let pollTimer = null, stateRevision = 0, lastPlayers = "";

async function roomRequest(method, payload) {
  const sentAt = Date.now();
  const safePayload = { ...(payload || {}) };
  delete safePayload.token;
  const response = await fetch(method === "GET" ? `/api/rooms?room=${encodeURIComponent(safePayload.roomId || roomId)}` : "/api/rooms", {
    method,
    headers: { "Content-Type": "application/json", "X-Player-Token": playerToken },
    body: method === "POST" ? JSON.stringify(safePayload) : undefined,
    cache: "no-store"
  });
  let data;
  try { data = await response.json(); } catch { data = { error: "伺服器回應格式異常" }; }
  if (!response.ok) {
    const error = new Error(data.error || "連線失敗");
    error.requestId = data.requestId || response.headers.get("X-Request-ID") || "";
    window.reportAppError?.(error);
    throw error;
  }
  window.ChuhePlatform?.clock?.sample(data, sentAt);
  window.ChuheAppEvents.emit('roomRequestSuccess', { method, payload: safePayload, data });
  return data;
}

function applyRemote(data) {
  if (localMode || data.roomId !== roomId || data.revision < stateRevision) return;
  const changedSeat = data.color && data.color !== myColor;
  const previousColor = myColor;
  if(data.color&&data.color!==myColor){myColor=data.color;selected=null}
  const playersKey = JSON.stringify(data.players || []);
  if (playersKey !== lastPlayers) {
    lastPlayers = playersKey;
    socketHandlers.players?.(data.players || []);
  }
  if (changedSeat || data.revision !== stateRevision) {
    if($("#confirm-action").open)$("#confirm-action").close();
    stateRevision = data.revision;
    socketHandlers.moved?.(data);
  }
  window.ChuheAppEvents.emit('applyRemote', { data, previousColor });
}

async function pollRoom() {
  if (!roomId) return;
  if (!await window.ChuheAppEvents.allow('beforePoll', { roomId })) return;
  try {
    const sentAt = Date.now();
    const response = await fetch(`/api/rooms?room=${encodeURIComponent(roomId)}`, {
      headers: { "X-Player-Token": playerToken },
      cache: "no-store",
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "同步失敗");
    window.ChuhePlatform?.clock?.sample(data, sentAt);
    applyRemote(data);
    window.ChuheAppEvents.emit('pollSuccess', data);
  } catch (error) {
    window.ChuheAppEvents.emit('pollError', error);
  } finally {
    window.ChuheAppEvents.emit('pollFinished');
  }
}

const socket = {
  on(event, callback) {
    socketHandlers[event] = callback;
    if (event === "connect") setTimeout(callback, 0);
  },
  async emit(event, payload, callback) {
    window.ChuheAppEvents.emit('socketEmitStart', { event, payload });
    try {
      if (event === "join-room") {
        const data = await roomRequest("POST", {
          action: "join", roomId: payload.roomId, name: payload.name, preferredColor: payload.preferredColor, gameVariant: payload.gameVariant, token: playerToken
        });
        stateRevision = data.revision;
        lastPlayers = JSON.stringify(data.players || []);
        callback(data);
        clearInterval(pollTimer);
        pollTimer = setInterval(pollRoom, 1200);
      } else if (event === "move") {
        movePending=true;
        renderUndo();
        const data = await roomRequest("POST", {
          action: "move", roomId, token: playerToken, revision: stateRevision,
          from: payload.from, to: payload.to, label: payload.label
        });
        applyRemote(data);
      } else if (event === "request-undo" || event === "respond-undo") {
        const data = await roomRequest("POST", {
          action: event, roomId, token: playerToken, revision: stateRevision, accept: payload.accept
        });
        applyRemote(data);
        if(event==="request-undo"&&undoRequestedBy===myColor)toast("悔棋請求已送出");
      } else if (event === "restart" || event === "custom-setup") {
        const data = await roomRequest("POST", { action: event, roomId, revision: stateRevision, state: payload?.state });
        applyRemote(data);
      }
    } catch (error) {
      toast(error.message);
      await (window.xiangqiPerformance?.forceSync?.() ?? pollRoom());
      if (callback) callback({ error: error.message });
    } finally {
      if(event==='move'){movePending=false;renderUndo()}
      window.ChuheAppEvents.emit('socketEmitFinish', { event, payload });
    }
  }
};
const $ = (s) => document.querySelector(s);
const boardEl = $("#board");
let myColor = "spectator", roomId = "", selected = null, players = [];
let state = initialState();
let lastMove = null;
let undoRequestedBy = null, undoBusy = false, movePending = false, aiTimer;
let sandboxActive = false, liveState = null, sandboxHistory = [], sandboxIndex = 0, sandboxReplaySnapshot = null;
let replayActive = false, replayIndex = 0, recordLoaded = false;
let localMode = false, aiThinking = false;
let setupActive = false, setupBase = null;
let soundEnabled = localStorage.getItem("xiangqi-sound") !== "off";
let audioContext = null;

function ensureAudio(){
  if(!soundEnabled)return null;
  const AudioContextClass=window.AudioContext||window.webkitAudioContext;
  if(!AudioContextClass)return null;
  if(!audioContext)audioContext=new AudioContextClass();
  if(audioContext.state==="suspended")audioContext.resume().catch(()=>{});
  return audioContext;
}
function tone(ctx,frequency,start,duration,volume,type="triangle"){
  const oscillator=ctx.createOscillator(),gain=ctx.createGain();
  oscillator.type=type;oscillator.frequency.setValueAtTime(frequency,start);
  gain.gain.setValueAtTime(volume,start);gain.gain.exponentialRampToValueAtTime(.0001,start+duration);
  oscillator.connect(gain).connect(ctx.destination);oscillator.start(start);oscillator.stop(start+duration);
}
function playMoveSound(capture=false){
  if(window.ChuheSfx?.playMoveSound){window.ChuheSfx.playMoveSound(capture);return}
  const ctx=ensureAudio();if(!ctx)return;const now=ctx.currentTime;
  if(capture){tone(ctx,210,now,.13,.13);tone(ctx,125,now+.065,.18,.11,"sine")}
  else{tone(ctx,360,now,.09,.1);tone(ctx,260,now+.025,.08,.055,"sine")}
}
function showMoveEffects(capture,winner,to,check=false){
  if(capture&&to){
    const effect=document.createElement("div"),blackView=myColor==="black";
    effect.className="capture-fx";effect.style.setProperty("--fx-x",blackView?8-to.x:to.x);effect.style.setProperty("--fx-y",blackView?9-to.y:to.y);
    boardEl.appendChild(effect);setTimeout(()=>effect.remove(),750);
  }
  if(check&&!winner)toast("將軍");
  window.ChuheAppEvents.emit('moveEffects', { capture, winner, to, check });
}
function updateSoundToggle(){
  const button=$("#sound-toggle");if(!button)return;
  button.title=`音效：${soundEnabled?"開":"關"}`;
  button.setAttribute("aria-pressed",String(soundEnabled));
}

const names = {
  red: { K:"帥", A:"仕", E:"相", H:"傌", R:"俥", C:"炮", P:"兵" },
  black:{ K:"將", A:"士", E:"象", H:"馬", R:"車", C:"砲", P:"卒" }
};

function initialState(variant="standard"){
  const b = Array.from({length:10},()=>Array(9).fill(null));
  const row = ["R","H","E","A","K","A","E","H","R"];
  row.forEach((t,x)=>{b[0][x]={t,c:"black"};b[9][x]={t,c:"red"}});
  [1,7].forEach(x=>b[2][x]={t:"C",c:"black"});[1,7].forEach(x=>b[7][x]={t:"C",c:"red"});
  [0,2,4,6,8].forEach(x=>{b[3][x]={t:"P",c:"black"};b[6][x]={t:"P",c:"red"}});
  if(variant==="jieqi")for(const color of ["red","black"]){const spots=[],types=[];for(let y=0;y<10;y++)for(let x=0;x<9;x++){const p=b[y][x];if(p?.c===color&&p.t!=="K"){spots.push({y,x,o:p.t});types.push(p.t)}}for(let i=types.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[types[i],types[j]]=[types[j],types[i]]}spots.forEach((s,i)=>b[s.y][s.x]={t:types[i],c:color,h:true,o:s.o})}
  return {board:b,turn:"red",winner:null,history:[],variant,captures:{red:[],black:[]}};
}
function cloneBoard(b){return b.map(r=>r.map(p=>p?{...p}:null))}
function cloneState(value){return JSON.parse(JSON.stringify(value))}
function positionSnapshot(value){return {board:cloneBoard(value.board),turn:value.turn,winner:value.winner||null,lastAction:value.lastAction?cloneState(value.lastAction):null,variant:value.variant||"standard",captures:cloneState(value.captures||{red:[],black:[]})}}
const redNumbers=["","一","二","三","四","五","六","七","八","九"];
const blackNumbers=["","１","２","３","４","５","６","７","８","９"];
function notationNumber(color,value){return (color==="red"?redNumbers:blackNumbers)[value]}
function notationFile(color,x){return notationNumber(color,color==="red"?9-x:x+1)}
function piecePrefix(from,moving,board){
  const same=[];
  for(let y=0;y<10;y++){const piece=board[y][from.x],type=piece?.h?piece.o:piece?.t;if(piece?.c===moving.c&&type===moving.t)same.push(y)}
  if(same.length<2)return `${names[moving.c][moving.t]}${notationFile(moving.c,from.x)}`;
  same.sort((a,b)=>moving.c==="red"?a-b:b-a);
  const rank=same.indexOf(from.y),label=rank===0?"前":rank===same.length-1?"後":same.length===3?"中":redNumbers[rank+1];
  return `${label}${names[moving.c][moving.t]}`;
}
function chineseNotation(from,to,moving,board){
  const prefix=piecePrefix(from,moving,board);
  if(from.y===to.y)return `${prefix}平${notationFile(moving.c,to.x)}`;
  const forward=moving.c==="red"?to.y<from.y:to.y>from.y,verb=forward?"進":"退";
  const value=["H","E","A"].includes(moving.t)?notationFile(moving.c,to.x):notationNumber(moving.c,Math.abs(to.y-from.y));
  return `${prefix}${verb}${value}`;
}
function recordMove(from,to,moving,captured,beforePosition){
  if(!Array.isArray(state.history)||!state.history.length)state.history=[{label:"開局",position:beforePosition}];
  state.history.push({label:chineseNotation(from,to,moving,beforePosition.board),position:positionSnapshot(state)});
}
function inCheck(color,b){return window.ChuheAI.isInCheck(color,b,state.variant||"standard")}
function legal(f,t){return window.ChuheAI.legalMoves(state.board,state.board[f.y]?.[f.x]?.c||state.turn,state.variant||"standard").some(move=>move.from.x===f.x&&move.from.y===f.y&&move.to.x===t.x&&move.to.y===t.y)}
function movesFrom(f){return window.ChuheAI.legalMoves(state.board,state.board[f.y]?.[f.x]?.c||state.turn,state.variant||"standard").filter(move=>move.from.x===f.x&&move.from.y===f.y).map(move=>move.to)}
function hasAnyLegalMove(color){return window.ChuheAI.legalMoves(state.board,color,state.variant||"standard").length>0}
function detectMove(previous,next){
  if(!previous?.board||!next?.board)return null;
  const from=[],to=[];
  for(let y=0;y<10;y++)for(let x=0;x<9;x++){
    const before=previous.board[y][x],after=next.board[y][x];
    if(before&&!after)from.push({y,x,piece:before});
    if(after&&(!before||before.c!==after.c||before.t!==after.t))to.push({y,x,piece:after,capture:Boolean(before)});
  }
  if(from.length!==1||to.length!==1)return null;
  if(from[0].piece.c!==to[0].piece.c||from[0].piece.t!==to[0].piece.t)return null;
  return {from:{y:from[0].y,x:from[0].x},to:{y:to[0].y,x:to[0].x},capture:to[0].capture};
}
function render(){
  const animatedMove=lastMove;lastMove=null;
  const displayedMove=state.lastAction||animatedMove;
  const checkedColor=window.ChuheAI&&!setupActive&&!state.winner&&inCheck(state.turn,state.board)?state.turn:null;
  const blackView=myColor==="black",viewDirection=blackView?-1:1;
  boardEl.classList.toggle("black-view",blackView);
  boardEl.ariaLabel=`中國象棋棋盤，${blackView?"黑":"紅"}方視角`;
  boardEl.innerHTML="";
  const grid=document.createElement("div");grid.className="grid-lines";
  grid.innerHTML='<div class="river">楚 河　　　　漢 界</div><i class="palace top"></i><i class="palace bottom"></i>';
  boardEl.appendChild(grid);
  if(displayedMove?.from&&displayedMove?.to){
    const markerLayer=document.createElement("div");markerLayer.className="last-move-layer";
    [[displayedMove.from,"from"],[displayedMove.to,"to"]].forEach(([point,type])=>{const marker=document.createElement("i");marker.className=`last-move-marker ${type}`;marker.style.setProperty("--marker-x",blackView?8-point.x:point.x);marker.style.setProperty("--marker-y",blackView?9-point.y:point.y);markerLayer.appendChild(marker)});
    boardEl.appendChild(markerLayer);
  }
  const targets=selected?movesFrom(selected):[];
  state.board.forEach((row,y)=>row.forEach((p,x)=>{
    const cell=document.createElement("div");cell.className="cell";cell.dataset.x=x;cell.dataset.y=y;
    cell.style.setProperty("--x",blackView?8-x:x);cell.style.setProperty("--y",blackView?9-y:y);
    const isTarget=targets.some(t=>t.x===x&&t.y===y);
    if(isTarget)cell.classList.add(p?"capture":"target");
    if(p){const el=document.createElement("button"),covered=Boolean(p.h);el.className=`piece ${p.c}`+(covered?" covered":"")+(selected?.x===x&&selected?.y===y?" selected":"")+(p.t==="K"&&p.c===checkedColor?" checked":"");el.textContent=covered?"暗":names[p.c][p.t];el.ariaLabel=`${p.c==="red"?"紅":"黑"}方${covered?"暗子":el.textContent}${p.t==="K"&&p.c===checkedColor?"，被將軍":""}`;if(animatedMove?.to.x===x&&animatedMove?.to.y===y){el.classList.add("moving");if(animatedMove.reveal)el.classList.add("revealed");el.style.setProperty("--move-x",`${(animatedMove.from.x-x)*125*viewDirection}%`);el.style.setProperty("--move-y",`${(animatedMove.from.y-y)*125*viewDirection}%`)}cell.appendChild(el)}
    cell.onclick=()=>clickCell(y,x,isTarget);boardEl.appendChild(cell);
  }));
  const colorName=state.turn==="red"?"紅方":"黑方";
  $("#status").textContent=setupActive?"自訂棋局 · 選擇棋子後點擊棋盤放置":replayActive?`棋譜回放 · 第 ${replayIndex}/${Math.max(0,(liveState?.history?.length||1)-1)} 手`:sandboxActive?`沙盤推演 · ${colorName}試走`:state.winner==="draw"?"和棋":state.winner?`${state.winner==="red"?"紅方":"黑方"}勝出`:(aiThinking?"電腦思考中…":!localMode&&players.length<2?"等待棋友加入…":inCheck(state.turn,state.board)?`${colorName}被將軍`:`${colorName}行棋`);
  renderReplay();
  renderUndo();
  window.ChuheAppEvents.emit('renderCaptured');
  window.ChuheAppEvents.emit('render');
}
function applyMove(from,to,{record=!sandboxActive,saveSandbox=sandboxActive}={}){
  const moving=state.board[from.y][from.x],captured=state.board[to.y][to.x];
  if(!moving)return null;
  if($("#confirm-action").open)$("#confirm-action").close();
  const beforePosition=positionSnapshot(state),mover=state.turn,wasHidden=Boolean(moving.h);
  const notationMoving={...moving,t:wasHidden?moving.o:moving.t};
  state.board[to.y][to.x]=moving;state.board[from.y][from.x]=null;
  if(wasHidden){
    if(saveSandbox && moving.t==="?"){
      moving.t=moving.o;
      toast("暗子尚未揭曉，推演暫按原位棋種計算");
    }
    moving.h=false;
  }
  lastMove={from:{...from},to:{...to},capture:Boolean(captured),reveal:wasHidden};
  if(captured){state.captures=state.captures||{red:[],black:[]};state.captures[mover].push({t:captured.t,c:captured.c,hidden:Boolean(captured.h)})}
  if(captured?.t==="K")state.winner=mover;
  state.turn=mover==="red"?"black":"red";
  if(!state.winner&&!hasAnyLegalMove(state.turn))state.winner=mover;
  state.lastAction={from:{...from},to:{...to},capture:Boolean(captured),reveal:wasHidden};
  if(record)recordMove(from,to,notationMoving,captured,beforePosition);
  if(localMode && record && !state.winner && state.history.length >= 10){
    const result=window.ChuheRepeatedResult(state.history,window.ChuheAI.isInCheck,window.ChuheAI.legalMove);
    if(result){
      state.result={finished:true,...result,at:Date.now()};
      state.winner=result.winner||"draw";
      state.history.at(-1).position.winner=state.winner;
    }
  }
  selected=null;playMoveSound(Boolean(captured));
  const givesCheck=!state.winner&&inCheck(state.turn,state.board);
  if(saveSandbox){sandboxHistory=sandboxHistory.slice(0,sandboxIndex+1);sandboxHistory.push(cloneState(state));sandboxIndex++;renderSandbox()}
  render();showMoveEffects(Boolean(captured),state.winner,to,givesCheck);
  return {captured,givesCheck};
}
function clickCell(y,x,isTarget){
  if (window.ChuheAppEvents.emit('beforeClick', { y, x, isTarget }) === false) return;
  if(setupActive){
    const choice=$("#setup-piece").value;
    if(choice==="erase")state.board[y][x]=null;
    else{const [c,t]=choice.split(":");if(t==="K")for(let row=0;row<10;row++)for(let col=0;col<9;col++)if(state.board[row][col]?.c===c&&state.board[row][col]?.t==="K")state.board[row][col]=null;state.board[y][x]={c,t}}
    selected=null;state.lastAction=null;render();return;
  }
  if(replayActive)return;
  const activeColor = sandboxActive ? state.turn : myColor === "local" ? state.turn : myColor;
  if(movePending||undoBusy||aiThinking||state.winner||activeColor!==state.turn||(!sandboxActive&&!localMode&&players.filter(p=>p.color!=="spectator").length<2))return;
  const p=state.board[y][x];
  if(selected&&isTarget){
    const from={...selected},to={y,x};
    if(!sandboxActive&&!localMode){
      // The server alone reveals covered pieces and adjudicates online moves.
      const piece=state.board[from.y][from.x];
      const label=chineseNotation(from,to,piece.h?{...piece,t:piece.o}:piece,state.board);
      selected=null;
      socket.emit("move",{from,to,label});
      return;
    }
    const result=applyMove(from,to);
    if(!sandboxActive)scheduleAiMove(result?.givesCheck?1050:result?.captured?720:380);
    return;
  }
  selected=p?.c===activeColor?{y,x}:null;render();
}
function showGame(result){
  localMode=false;
  myColor=result.color;roomId=result.roomId;players=result.players||[];undoRequestedBy=result.undoRequestedBy||null;lastMove=null;if(result.state)state=result.state;
  $("#lobby").classList.add("hidden");$("#game").classList.remove("hidden");
  $("#room-label").textContent=`房間代碼 · ${roomId}`;
  $("#game-title").textContent=state.variant==="jieqi"?"揭棋對局":"好友對局";
  history.replaceState(null,"",`?room=${roomId}`);renderPlayers();render();renderUndo();renderSandbox();
  window.ChuheAppEvents.emit('showGame', result);
}
function startLocal(color,name,variant="standard"){
  localMode=true;myColor=color;roomId="單機";state=initialState(variant);players=[{name,color},{name:"電腦棋手",color:color==="red"?"black":"red"}];undoRequestedBy=null;lastMove=null;
  $("#lobby").classList.add("hidden");$("#game").classList.remove("hidden");$("#room-label").textContent="單機人機對局";$("#game-title").textContent=variant==="jieqi"?"揭棋對局":"人機對局";$("#copy-link").classList.add("hidden");$("#connection").classList.add("online");$("#connection").innerHTML="<i></i> 單機模式";history.replaceState(null,"",location.pathname);renderPlayers();renderUndo();renderSandbox();
  scheduleAiMove();
  window.ChuheAppEvents.emit('startLocal', { color, name, variant });
}
function stopAi(){
  clearTimeout(aiTimer);
  window.ChuheAIClient?.cancelSearch();
  aiThinking=false;
}
function scheduleAiMove(effectDelay=0){
  stopAi();
  if(!localMode||myColor==="spectator"||sandboxActive||replayActive||setupActive||state.winner||state.turn===myColor)return;
  aiTimer=setTimeout(()=>{
    if(!localMode||sandboxActive||replayActive||setupActive||state.winner||state.turn===myColor)return;
    aiThinking=true;render();aiTimer=setTimeout(makeAiMove,500);
  },effectDelay);
}
function makeAiMove(){
  if (window.ChuheAIClient?.makeMove) return window.ChuheAIClient.makeMove();
  aiThinking=false;
  scheduleAiMove(250);
}
function renderPlayers(){
  $("#players").innerHTML=players.map(p=>`<div class="player"><span>${escapeHtml(p.name)}</span><b class="${p.color}">${p.color==="red"?"紅方":p.color==="black"?"黑方":"觀戰"}</b></div>`).join("");
  render();renderSideChoice();
  window.ChuheAppEvents.emit('renderPlayers');
}
function hasStarted(){return Boolean(state?.lastAction)||(Array.isArray(state?.history)&&state.history.length>1)}
function canChangeSide(){return (myColor==="red"||myColor==="black")&&!state.winner&&!state.clock?.started&&!hasStarted()&&!sandboxActive&&!replayActive&&!setupActive}
function renderSideChoice(){
  const red=$("#choose-red"),black=$("#choose-black"),wrapper=$(".in-game-color");
  if(!red||!black)return;
  const unlocked=canChangeSide();
  red.classList.toggle("active",myColor==="red");black.classList.toggle("active",myColor==="black");
  red.setAttribute("aria-pressed",String(myColor==="red"));black.setAttribute("aria-pressed",String(myColor==="black"));
  red.disabled=myColor==="red"||!unlocked;black.disabled=myColor==="black"||!unlocked;
  wrapper?.classList.toggle("side-choice-locked",!unlocked);
  const reason=hasStarted()?"第一手落下後不可換邊；重新開局後會再次開放":"開局前可切換陣營";
  red.title=reason;black.title=reason;
}
async function changeSide(color){
  if(color===myColor)return;
  if(!canChangeSide()){toast("第一手落下後不可換邊；請先重新開局");renderSideChoice();return}
  if(localMode){
    const playerName=players.find(player=>player.name!=="電腦棋手")?.name||"玩家";
    aiThinking=false;myColor=color;
    players=[{name:playerName,color},{name:"電腦棋手",color:color==="red"?"black":"red"}];
    selected=null;renderPlayers();toast(`已切換為${color==="red"?"紅方":"黑方"}`);scheduleAiMove();return;
  }
  try{
    const response=await fetch("/api/change-side",{method:"POST",headers:{"Content-Type":"application/json","X-Player-Token":playerToken},body:JSON.stringify({roomId,color,revision:stateRevision}),cache:"no-store"});
    const data=await response.json();if(!response.ok)throw new Error(data.error||"換邊失敗");
    if(data.revision<stateRevision)return;
    if(data.state)applyRemote(data);
    else await (window.xiangqiPerformance?.forceSync?.() ?? pollRoom());
    toast(data.swapped?"雙方已交換陣營":`已切換為${myColor==="red"?"紅方":"黑方"}`);
  }catch(error){toast(error.message||"換邊失敗");await pollRoom()}
}
// Each entry is the position AFTER its move. Keep the AI opening when playing black.
function localUndoIndex(history, color){
  for(let i=history.length-2;i>=0;i--){
    if(history[i].position.turn===color)return i;
  }
  return -1;
}
function undoBlockReason(){
  if(myColor==="spectator")return "觀戰者不能悔棋";
  if(sandboxActive)return "沙盤推演請用「上一步」";
  if(replayActive)return "回放請用「上一步」查看棋譜";
  if(setupActive)return "請先結束棋局設定";
  if(localMode)return localUndoIndex(state.history||[],myColor)<0?"你還沒走棋":"";
  if(movePending)return "正在同步棋步";
  if(state.winner||state.result?.finished)return "對局已結束，無法悔棋";
  if(state.variant==="jieqi")return "為保護暗子，線上揭棋不開放悔棋";
  if(state.drawRequestBy)return "請先處理和棋請求";
  if(players.length<2)return "請等待對手加入";
  if((state.history?.length||0)<2)return "開局尚無棋步可撤回";
  return "";
}
function renderUndo(){
  const request=$("#undo-request"), panel=$("#undo-panel"), waiting=$("#undo-waiting");
  const reason=undoBlockReason(), pending=!reason&&Boolean(undoRequestedBy);
  const mine=undoRequestedBy===myColor;
  const side=state.turn==="red"?"黑方":"紅方";
  const target=side+"上一手";
  const clock=state.clock?.configured?"等待時繼續計時，悔棋不退還用時。":"";
  const hint=reason||(localMode?"撤回你的上一手與電腦回應。":
    pending?"繼續走棋會取消請求。"+clock:"需對手同意，只撤回"+target+"。"+clock);
  $("#undo-label").textContent=undoBusy?"處理中…":localMode?"悔棋":pending?(mine?"等待對方回覆":"請回覆悔棋"):"請求悔棋";
  request.disabled=Boolean(reason||pending||undoBusy);
  request.title=hint;
  $("#undo-help").textContent=pending?"":hint;
  waiting.classList.toggle("hidden",!pending||!mine);
  if(pending&&mine)$("#undo-waiting-detail").textContent="已請求撤回"+target+"。"+hint;

  const incoming=pending&&!mine&&!undoBusy;
  $("#undo-accept").disabled=$("#undo-reject").disabled=!incoming;
  if(incoming){
    $("#undo-message").textContent="對方想撤回"+target;
    $("#undo-detail").textContent=hint;
    if(!panel.open)panel.showModal();
  }else if(panel.open){
    panel.close();
  }
}
function focusRestoredMove(from){
  if(!from)return;
  const cell=boardEl.querySelector(`.cell[data-x="${from.x}"][data-y="${from.y}"]`);
  if(cell){
    boardEl.querySelectorAll(".cell[tabindex='0']").forEach(node=>node.tabIndex=-1);
    cell.tabIndex=0;
    cell.focus();
  }
}
async function handleUndo(accept){
  if(undoBusy||undoBlockReason())return;
  if(localMode){
    const index=localUndoIndex(state.history,myColor);
    const from=state.history[index+1].position.lastAction.from;
    stopAi();
    state={...cloneState(state.history[index].position),history:state.history.slice(0,index+1)};
    selected=null;
    lastMove=null;
    render();
    renderSideChoice();
    focusRestoredMove(from);
    toast("已退回你上一手之前，輪到你行棋");
    return;
  }
  const responding=typeof accept==="boolean";
  if(undoRequestedBy===myColor||Boolean(undoRequestedBy)!==responding)return;
  undoBusy=true;
  renderUndo();
  try{await socket.emit(responding?"respond-undo":"request-undo",{accept})}
  finally{undoBusy=false;renderUndo()}
}
function renderSandbox(){
  $("#sandbox-enter").classList.toggle("hidden",sandboxActive||replayActive||setupActive);
  $("#setup-enter").classList.toggle("hidden",sandboxActive||replayActive||setupActive||state.variant==="jieqi");
  $("#sandbox-controls").classList.toggle("hidden",!sandboxActive);
  $("#setup-controls").classList.toggle("hidden",!setupActive);
  $("#sandbox-prev").disabled=!sandboxActive||sandboxIndex===0;
  $("#sandbox-next").disabled=!sandboxActive||sandboxIndex>=sandboxHistory.length-1;
  $("#restart").disabled=sandboxActive||replayActive||setupActive;
  window.ChuheAppEvents.emit('renderSandbox');
}
function enterSetup(){if(movePending||myColor==="spectator")return;stopAi();setupBase=cloneState(state);setupActive=true;selected=null;lastMove=null;state=cloneState(state);state.winner=null;delete state.result;state.lastAction=null;renderSandbox();render();renderUndo()}
function clearSetup(){state.board=Array.from({length:10},()=>Array(9).fill(null));state.lastAction=null;render()}
function standardSetup(){const fresh=initialState();state.board=fresh.board;state.turn=$("#setup-turn").value;state.lastAction=null;render()}
function cancelSetup(){setupActive=false;state=cloneState(setupBase||state);setupBase=null;selected=null;renderSandbox();render();renderUndo();scheduleAiMove()}
function saveSetup(){
  const kings={red:0,black:0};state.board.flat().forEach(p=>{if(p?.t==="K")kings[p.c]++});
  if(kings.red!==1||kings.black!==1){toast("紅帥與黑將都必須各有一枚");return}
  const turn=$("#setup-turn").value;
  const outsidePalace=state.board.some((row,y)=>row.some((p,x)=>
    p?.t==="K"&&(x<3||x>5||(p.c==="red"?y<7:y>2))));
  if(outsidePalace||inCheck(turn==="red"?"black":"red",state.board)){
    toast("將帥須在九宮內，且後行方不能正被將軍");return;
  }
  if(!hasAnyLegalMove(turn)){toast("開局必須有合法著法");return}
  const setup={board:state.board,turn,variant:state.variant};
  state=localMode?{...setup,winner:null,history:[],lastAction:null,captures:{red:[],black:[]}}:setupBase;
  setupActive=false;setupBase=null;selected=null;renderSandbox();render();renderUndo();
  if(localMode)scheduleAiMove();else socket.emit("custom-setup",{state:setup});
}
function enterSandbox(){
  return window.ChuheSandbox.enter();
}
function stepSandbox(delta){
  return window.ChuheSandbox.step(delta);
}
function exitSandbox(){
  return window.ChuheSandbox.exit();
}
function officialState(){return (sandboxActive||replayActive)?liveState:state}
function renderReplay(){
  const official=officialState(),history=official?.history||[],available=Boolean(!sandboxActive&&history.length>1&&(official?.winner||official?.result?.finished||replayActive||recordLoaded));
  $("#replay-panel").classList.toggle("hidden",!available);
  if(!available)return;
  const safeIndex=Math.max(0,Math.min(Number.isFinite(Number(replayIndex))?Math.trunc(Number(replayIndex)):0,history.length-1));
  $("#replay-label").textContent=replayActive?`${safeIndex===0?"開局":history[safeIndex]?.label||"—"}（${safeIndex}/${history.length-1}）`:`共 ${history.length-1} 手，對局已可回放`;
  $("#replay-start").classList.toggle("hidden",replayActive);
  ["#replay-prev","#replay-next","#replay-sandbox","#replay-exit"].forEach(id=>$(id).classList.toggle("hidden",!replayActive));
  $("#replay-prev").disabled=!replayActive||safeIndex===0;
  $("#replay-next").disabled=!replayActive||safeIndex>=history.length-1;
  window.ChuheAppEvents.emit('renderReplay');
}
function startReplay(){
  const history=state?.history||[];
  if(replayActive||sandboxActive||history.length<2)return false;
  liveState=cloneState(state);replayActive=true;replayIndex=0;selected=null;state={...cloneState(liveState.history[0].position),history:cloneState(liveState.history)};render();renderUndo();renderSandbox();return true;
}
function stepReplay(delta){
  jumpToReplay(replayIndex+delta);
}
function jumpToReplay(index){
  const history=liveState?.history||[];
  if(!history.length)return false;
  const numeric=Number(index);
  if(!Number.isFinite(numeric))return false;
  const next=Math.max(0,Math.min(Math.trunc(numeric),history.length-1));
  if(!history[next]?.position)return false;
  replayIndex=next;state={...cloneState(history[next].position),history:cloneState(history)};selected=null;lastMove=null;render();return true;
}
function exitReplay(){replayActive=false;state=cloneState(liveState||state);liveState=null;replayIndex=0;selected=null;lastMove=null;render();renderUndo();renderSandbox();scheduleAiMove()}
function escapeHtml(v){const d=document.createElement("div");d.textContent=v;return d.innerHTML}
let toastTimer;
function toast(msg){
  const notice=$("#toast");
  clearTimeout(toastTimer);
  notice.textContent=msg;
  notice.classList.add("show");
  toastTimer=setTimeout(()=>notice.classList.remove("show"),2200);
}

socket.on("connect",()=>{$("#connection").classList.add("online");$("#connection").innerHTML="<i></i> 已連線"});
socket.on("disconnect",()=>{$("#connection").classList.remove("online");$("#connection").innerHTML="<i></i> 重新連線中"});
socket.on("players",p=>{players=p;renderPlayers()});
socket.on("moved",data=>{
  const priorRequest=undoRequestedBy;
  undoRequestedBy=data.undoRequestedBy||null;
  if(sandboxActive||replayActive){
    liveState=cloneState(data.state);
    renderUndo();renderReplay();return;
  }
  if(setupActive){
    setupActive=false;setupBase=null;renderSandbox();
    toast("棋局已更新，已退出擺棋");
  }
  const before=state.history?.length||0, after=data.state.history?.length||0;
  const undone=!movePending&&after>0&&after<before;
  const from=undone?state.history[after].position.lastAction?.from:null;
  const remoteMove=after>before?(detectMove(state,data.state)||data.state.lastAction):null;
  lastMove=remoteMove;
  state=data.state;
  selected=null;
  renderSideChoice();
  if(remoteMove)playMoveSound(remoteMove.capture);
  const givesCheck=Boolean(remoteMove&&!state.winner&&inCheck(state.turn,state.board));
  render();
  if(remoteMove)showMoveEffects(remoteMove.capture,state.winner,remoteMove.to,givesCheck);
  if(undone){
    renderSideChoice();
    if(myColor!=="spectator")focusRestoredMove(from);
    toast("已撤回上一手，輪到"+(state.turn==="red"?"紅方":"黑方")+"行棋");
  }else if(priorRequest&&!undoRequestedBy){
    toast(after!==before||state.winner||state.drawRequestBy?"悔棋請求已取消":
      priorRequest===myColor?"對方拒絕悔棋":"已拒絕悔棋");
  }
});
socket.on("restarted",()=>{undoRequestedBy=null;sandboxActive=false;replayActive=false;recordLoaded=false;liveState=null;sandboxReplaySnapshot=null;lastMove=null;state=initialState();selected=null;render();renderSandbox()});
function updateEntryMode(){
  const mode=document.querySelector('input[name="game-mode"]:checked')?.value||"online",roomField=$("#room"),roomEntry=document.querySelector(".room-entry"),submit=$("#join-submit"),help=$("#room-help");
  roomEntry.classList.toggle("hidden",mode==="solo");roomField.required=mode==="watch";
  if(mode==="solo"){submit.innerHTML="開始練習 <span>→</span>"}
  else if(mode==="watch"){help.textContent="請輸入棋友分享的房間代碼";submit.innerHTML="進入觀戰 <span>→</span>"}
  else{help.textContent="留空建立新房，輸入代碼即可加入";submit.innerHTML="建立或加入房間 <span>→</span>"}
}
$("#join-form").onsubmit=e=>{
  e.preventDefault();ensureAudio();const roomCode=$("#room").value.trim().toUpperCase();
  const preferredColor=document.querySelector('input[name="preferred-color"]:checked')?.value||"red";
  const mode=document.querySelector('input[name="game-mode"]:checked')?.value||"online";
  const gameVariant=document.querySelector('input[name="game-variant"]:checked')?.value||"standard";
  if(mode==="solo"){startLocal(preferredColor,$("#name").value,gameVariant);return}
  if(mode==="watch"){if(window.ChuhePlatform?.watch?.enter)window.ChuhePlatform.watch.enter(roomCode);else toast("觀戰功能載入中，請稍後再試");return}
  const id=roomCode||Math.random().toString(36).slice(2,8).toUpperCase();
  socket.emit("join-room",{roomId:id,name:$("#name").value,preferredColor,gameVariant},result=>result.error?toast(result.error):showGame(result));
};
$("#copy-link").onclick=async()=>{await navigator.clipboard.writeText(location.href);toast("邀請連結已複製")};
function confirmAction(title,detail,label,accept){
  const dialog=$("#confirm-action");
  if(dialog.open||myColor==="spectator"||movePending)return;
  const revision=stateRevision, position=state, side=myColor;
  $("#confirm-title").textContent=title;
  $("#confirm-detail").textContent=detail;
  $("#confirm-accept").textContent=label;
  $("#confirm-cancel").onclick=()=>dialog.close();
  $("#confirm-accept").onclick=()=>{
    dialog.close();
    if(revision!==stateRevision||position!==state||side!==myColor)return;
    return accept();
  };
  dialog.showModal();
}
$("#restart").onclick=()=>confirmAction("確定重新開局？","目前的棋盤與棋步將會重設。","重新開局",()=>{
  if(!localMode)return socket.emit("restart");
  stopAi();
  state=initialState(state.variant||"standard");
  selected=null;lastMove=null;render();renderSideChoice();scheduleAiMove();
});
$("#undo-request").onclick=()=>{
  if(undoBusy||undoBlockReason()||undoRequestedBy)return;
  confirmAction(localMode?"確定悔棋？":"送出悔棋請求？",$("#undo-help").textContent,localMode?"悔棋":"送出請求",()=>handleUndo());
};
$("#undo-accept").onclick=()=>handleUndo(true);
$("#undo-reject").onclick=()=>handleUndo(false);
$("#undo-panel").oncancel=event=>{
  event.preventDefault();
  handleUndo(false);
};
$("#choose-red").onclick=()=>changeSide("red");
$("#choose-black").onclick=()=>changeSide("black");
$("#sandbox-enter").onclick=enterSandbox;
$("#setup-enter").onclick=enterSetup;
$("#setup-clear").onclick=clearSetup;
$("#setup-standard").onclick=standardSetup;
$("#setup-save").onclick=saveSetup;
$("#setup-cancel").onclick=cancelSetup;
$("#sandbox-prev").onclick=()=>stepSandbox(-1);
$("#sandbox-next").onclick=()=>stepSandbox(1);
$("#sandbox-exit").onclick=exitSandbox;
$("#replay-start").onclick=startReplay;
$("#replay-prev").onclick=()=>stepReplay(-1);
$("#replay-next").onclick=()=>stepReplay(1);
$("#replay-exit").onclick=exitReplay;
$("#replay-sandbox").onclick=enterSandbox;
$("#sound-toggle").onclick=()=>{soundEnabled=!soundEnabled;localStorage.setItem("xiangqi-sound",soundEnabled?"on":"off");updateSoundToggle();if(soundEnabled)playMoveSound(false)};
updateSoundToggle();
renderSandbox();
document.querySelectorAll('input[name="game-mode"]').forEach(input=>input.addEventListener("change",updateEntryMode));updateEntryMode();
const queryRoom=new URLSearchParams(location.search).get("room");if(queryRoom)$("#room").value=queryRoom;
render();
