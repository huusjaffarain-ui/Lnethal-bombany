import './styles/main.css';
import { Game } from './game/Game.js';
import { LEVELS } from './game/ProceduralGenerator.js';
import { detectDevice } from './device.js';

document.documentElement.dataset.device = detectDevice();
const app = document.getElementById('app');
app.innerHTML = `
  <div id="menu" class="screen">
    <div class="menu-panel">
      <p class="tagline">COMPANY RECOVERY DIRECTIVE</p>
      <h1 class="brand">DEAD QUOTA</h1>
      <div class="menu-actions">
        <button id="play">SOLO</button>
        <button id="multiplayer">MULTIPLAYER</button>
        <button id="continue">CONTINUE</button>
        <button id="how">HOW TO PLAY</button>
        <button id="settings">SETTINGS</button>
      </div>
    </div>
  </div>
  <div id="hud">
    <div class="hud-top">
      <div class="stat">
        HEALTH <span id="health">100</span>
        <div class="bars"><div class="bar health"><i id="healthbar"></i></div><div class="bar"><i id="staminabar"></i></div></div>
      </div>
      <div class="objective">
        QUOTA <span id="quota">0</span>/<span id="quotaTarget">150</span><br>
        DAYS <span id="days">4</span> · VALUE <span id="value">0</span>
      </div>
    </div>
    <div class="crosshair"></div>
    <div id="prompt" class="prompt"></div>
    <button id="pauseButton" style="position:absolute;right:calc(12px + var(--safe-right));top:calc(84px + var(--safe-top));pointer-events:auto;min-height:38px;padding:0 12px">PAUSE</button>
  </div>
  <div id="touch">
    <div class="dpad">
      <button id="d-up" data-move="forward">UP</button>
      <button id="d-left" data-move="left">LEFT</button>
      <button id="d-right" data-move="right">RIGHT</button>
      <button id="d-down" data-move="back">DOWN</button>
    </div>
    <div class="actions">
      <button id="act-jump">JUMP</button><button id="act-crouch">CROUCH</button>
      <button id="act-sprint">SPRINT</button><button id="act-interact">USE</button>
      <button id="act-light">LIGHT</button><button id="act-drop">DROP</button>
      <button id="act-use">KIT</button><button id="act-inventory">BAG</button>
    </div>
  </div>
  <div id="missionModal" class="modal"><div class="modal-card"><h2>SELECT PLANET</h2><div id="missionGrid" class="mission-grid"></div><button id="closeMissions" style="margin-top:12px;width:100%">CLOSE</button></div></div>
  <div id="lobbyModal" class="modal"><div class="modal-card">
    <h2>MULTIPLAYER · 1–4 WORKERS</h2>
    <div id="lobbyEntry">
      <label>Callsign <input id="playerName" maxlength="16" value="Worker"></label>
      <button id="createLobby" style="width:100%;margin-top:10px">CREATE PRIVATE LOBBY</button>
      <div class="settings-row"><input id="joinCode" maxlength="5" placeholder="ROOM CODE" autocomplete="off"><button id="joinLobby">JOIN LOBBY</button></div>
    </div>
    <div id="lobbyRoom" hidden>
      <p>ROOM CODE: <strong id="roomCode"></strong></p>
      <button id="shareCode" style="width:100%;min-height:38px">COPY / SHARE CODE</button>
      <p id="connectionStatus">Connecting…</p>
      <div id="lobbyPlayers"></div>
      <div class="settings-row"><label for="lobbyMap">Mission map</label><select id="lobbyMap"></select></div>
      <button id="readyButton" style="width:100%;margin-top:10px">READY</button>
      <button id="launchMission" style="width:100%;margin-top:8px">LAUNCH MISSION</button>
    </div>
    <p id="lobbyError" role="status" style="color:#e8a39c"></p>
    <button id="leaveLobby" style="width:100%;margin-top:10px">BACK</button>
  </div></div>
  <div id="inventoryModal" class="modal"><div class="modal-card"><h2>BACKPACK</h2><div id="inventoryRows"></div><button id="closeInventory" style="margin-top:12px;width:100%">CLOSE</button></div></div>
  <div id="settingsModal" class="modal"><div class="modal-card">
    <h2>SETTINGS</h2>
    <div class="settings-row"><label>Camera sensitivity</label><input id="sensitivity" type="range" min="10" max="100" value="42"></div>
    <div class="settings-row"><label>Button size</label><input id="buttonSize" type="range" min="44" max="78" value="58"></div>
    <div class="settings-row"><label>Transparency</label><input id="transparency" type="range" min="20" max="90" value="55"></div>
    <div class="settings-row"><label>Graphics</label><select id="quality"><option value="high">High</option><option value="low">Low</option></select></div>
    <button id="closeSettings" style="margin-top:12px;width:100%">SAVE</button>
  </div></div>
  <div id="howModal" class="modal"><div class="modal-card">
    <h2>HOW TO PLAY</h2><p>Use the left D-pad to move and drag anywhere else to look. Hold sprint while moving. Use the round action buttons to jump, crouch, collect scrap, drop items, and toggle the flashlight.</p>
    <p>Return to the marked exit with scrap, then sell it through the blue ship terminal. Meet the company quota before your days run out.</p>
    <button id="closeHow" style="margin-top:12px;width:100%">CLOSE</button>
  </div></div>
  <div id="resultModal" class="modal"><div class="modal-card"><h2 id="resultTitle">MISSION RESULTS</h2><div id="resultText"></div><button id="retryMission" style="margin-top:12px;width:100%" hidden>RETRY MISSION</button><button id="closeResult" style="margin-top:12px;width:100%">RETURN TO SHIP</button></div></div>
  <div id="pauseModal" class="modal"><div class="modal-card"><h2>PAUSED</h2>
    <button id="resumeGame" style="width:100%">RESUME</button>
    <button id="pauseSettings" style="width:100%;margin-top:8px">SETTINGS</button>
    <button id="returnMenu" style="width:100%;margin-top:8px">RETURN TO MAIN MENU</button>
  </div></div>
  <div id="deathModal" class="modal"><div class="modal-card"><h2>WORKER DOWN</h2>
    <p>You are spectating. A teammate nearby can tap KIT to revive you.</p>
    <button id="spectateButton" style="width:100%">CONTINUE SPECTATING</button>
  </div></div>
  <div id="rotateNotice">ROTATE DEVICE TO LANDSCAPE</div>
`;

const game = new Game(app);

const menu = document.getElementById('menu');
const hud = document.getElementById('hud');
const touch = document.getElementById('touch');
const missionModal = document.getElementById('missionModal');
const inventoryModal = document.getElementById('inventoryModal');
const settingsModal = document.getElementById('settingsModal');
const howModal = document.getElementById('howModal');
const resultModal = document.getElementById('resultModal');
const lobbyModal = document.getElementById('lobbyModal');
const pauseModal = document.getElementById('pauseModal');
const deathModal = document.getElementById('deathModal');
const lobbyEntry = document.getElementById('lobbyEntry');
const lobbyRoom = document.getElementById('lobbyRoom');

LEVELS.forEach((level, index) => {
  const option = document.createElement('option');
  option.value = String(index);
  option.textContent = `${index + 1}. ${level.name}`;
  document.getElementById('lobbyMap').appendChild(option);
});

function enterHub() {
  menu.classList.add('hidden');
  hud.classList.add('active');
  touch.classList.add('active');
  game.buildHub();
  updateHud();
}

document.getElementById('play').addEventListener('click', enterHub);
document.getElementById('continue').addEventListener('click', enterHub);
document.getElementById('multiplayer').addEventListener('click', () => {
  lobbyModal.classList.add('active');
  document.getElementById('lobbyError').textContent = '';
});
document.getElementById('how').addEventListener('click', () => howModal.classList.add('active'));
document.getElementById('closeHow').addEventListener('click', () => howModal.classList.remove('active'));
document.getElementById('settings').addEventListener('click', () => settingsModal.classList.add('active'));
document.getElementById('closeSettings').addEventListener('click', () => {
  settingsModal.classList.remove('active');
  const settings = game.save.data.settings;
  settings.sensitivity = Number(document.getElementById('sensitivity').value) / 100;
  settings.buttonSize = Number(document.getElementById('buttonSize').value);
  settings.transparency = Number(document.getElementById('transparency').value);
  settings.quality = document.getElementById('quality').value;
  game.save.save();
  applySettings();
  game.renderer.shadowMap.enabled = settings.quality !== 'low';
  if (game.paused) pauseModal.classList.add('active');
});

function applySettings() {
  const settings = game.save.data.settings;
  document.documentElement.style.setProperty('--button-alpha', settings.transparency / 100);
  document.documentElement.style.setProperty('--border-alpha', Math.min(.5, settings.transparency / 100));
  document.documentElement.style.setProperty('--button-size', `${settings.buttonSize}px`);
  document.querySelectorAll('.dpad button,.actions button').forEach((button) => {
    button.style.width = `${settings.buttonSize}px`;
    button.style.height = `${settings.buttonSize}px`;
  });
  document.getElementById('sensitivity').value = Math.round(settings.sensitivity * 100);
  document.getElementById('buttonSize').value = settings.buttonSize;
  document.getElementById('transparency').value = settings.transparency;
  document.getElementById('quality').value = settings.quality;
}
applySettings();

const missionGrid = document.getElementById('missionGrid');
function renderMissionGrid() {
  missionGrid.innerHTML = '';
  LEVELS.forEach((level,index)=>{
    if (index + 1 <= game.save.data.unlocked) {
      const button=document.createElement('button');
      button.innerHTML=`${level.name}<small>${level.difficulty} · ${level.monster}</small>`;
      button.addEventListener('click',()=>{
        missionModal.classList.remove('active');
        game.startMission(index);
      });
      missionGrid.appendChild(button);
    }
  });
}

app.addEventListener('open-missions', () => {
  renderMissionGrid();
  missionModal.classList.add('active');
});
document.getElementById('closeMissions').addEventListener('click',()=>missionModal.classList.remove('active'));
app.addEventListener('open-inventory', ()=> {
  const rows=document.getElementById('inventoryRows');
  rows.innerHTML='';
  if (!game.player.inventory.length) rows.innerHTML='<p>The backpack is empty.</p>';
  game.player.inventory.forEach((item,index)=>{
    const row=document.createElement('div'); row.className='inventory-row';
    row.innerHTML=`<span>${item.name}</span><span>${item.value} cr · ${item.weight.toFixed(1)} kg</span>`;
    rows.appendChild(row);
  });
  inventoryModal.classList.add('active');
});
document.getElementById('closeInventory').addEventListener('click',()=>inventoryModal.classList.remove('active'));

app.addEventListener('sell-scrap', ()=>{
  const message = game.sellPendingScrap();
  document.getElementById('prompt').textContent = message;
  document.getElementById('prompt').style.display = 'block';
  setTimeout(() => { document.getElementById('prompt').style.display = 'none'; }, 2600);
  updateHud();
});

document.getElementById('createLobby').addEventListener('click', () => {
  game.multiplayer.createLobby(document.getElementById('playerName').value);
  lobbyEntry.hidden = true;
  lobbyRoom.hidden = false;
  document.getElementById('connectionStatus').textContent = 'Connecting to co-op server…';
});
document.getElementById('joinLobby').addEventListener('click', () => {
  const code = document.getElementById('joinCode').value.toUpperCase().trim();
  if (code.length !== 5) {
    document.getElementById('lobbyError').textContent = 'Enter the five-character room code.';
    return;
  }
  game.multiplayer.joinLobby(code, document.getElementById('playerName').value);
  lobbyEntry.hidden = true;
  lobbyRoom.hidden = false;
  document.getElementById('connectionStatus').textContent = 'Joining room…';
});
document.getElementById('readyButton').addEventListener('click', () => {
  const player = game.multiplayer.lobby?.players.find((entry) => entry.id === game.multiplayer.socket.id);
  game.multiplayer.setReady(!player?.ready);
});
document.getElementById('lobbyMap').addEventListener('change', (event) => {
  game.multiplayer.setMap(Number(event.target.value));
});
document.getElementById('launchMission').addEventListener('click', () => {
  const lobby = game.multiplayer.lobby;
  if (!lobby || lobby.hostId !== game.multiplayer.socket.id) {
    document.getElementById('lobbyError').textContent = 'Only the lobby host can launch.';
    return;
  }
  if (lobby.players.some((player) => !player.ready)) {
    document.getElementById('lobbyError').textContent = 'Wait until every worker is ready.';
    return;
  }
  const index = Number(document.getElementById('lobbyMap').value);
  game.startMission(index, { multiplayer: true });
  game.multiplayer.startMission({
    mapIndex: index,
    seed: game.missionSeed,
    exit: { x: game.exitPosition.x, y: game.exitPosition.y, z: game.exitPosition.z },
    spawn: { x: game.entrancePosition.x, y: 1.7, z: game.entrancePosition.z },
    grid: game.generator.grid,
    hazards: game.generator.hazards,
    items: game.scraps.items.map((item) => game.serializeItem(item))
  });
  lobbyModal.classList.remove('active');
});
document.getElementById('leaveLobby').addEventListener('click', () => {
  game.multiplayer.leave();
  lobbyModal.classList.remove('active');
  lobbyEntry.hidden = false;
  lobbyRoom.hidden = true;
  document.getElementById('lobbyError').textContent = '';
});

game.multiplayer.addEventListener('lobby', (event) => {
  const lobby = event.detail;
  document.getElementById('roomCode').textContent = lobby.code;
  document.getElementById('connectionStatus').textContent = `${lobby.players.length}/4 WORKERS · ${lobby.phase.toUpperCase()}`;
  document.getElementById('lobbyPlayers').innerHTML = lobby.players.map((player) =>
    `<div class="inventory-row"><span>${player.name}${player.id === lobby.hostId ? ' · HOST' : ''}</span><span>${player.connected === false ? 'RECONNECTING' : player.ready ? 'READY' : 'NOT READY'}</span></div>`
  ).join('');
  document.getElementById('lobbyMap').value = String(lobby.mapIndex);
  document.getElementById('lobbyMap').disabled = lobby.hostId !== game.multiplayer.socket.id;
  document.getElementById('launchMission').hidden = lobby.hostId !== game.multiplayer.socket.id;
  const self = lobby.players.find((player) => player.id === game.multiplayer.socket.id);
  document.getElementById('readyButton').textContent = self?.ready ? 'CANCEL READY' : 'READY';
});
game.multiplayer.addEventListener('error', (event) => {
  document.getElementById('lobbyError').textContent = event.detail;
});
game.multiplayer.addEventListener('connection', (event) => {
  document.getElementById('connectionStatus').textContent = event.detail.connected
    ? 'Connected to the co-op server.'
    : 'Disconnected. Reconnecting automatically…';
});
game.multiplayer.addEventListener('connection-error', (event) => {
  document.getElementById('connectionStatus').textContent = `Could not connect: ${event.detail}`;
});
game.multiplayer.addEventListener('lobby-expired', () => {
  document.getElementById('lobbyError').textContent = 'Lobby session expired. Create or join a new room.';
  lobbyEntry.hidden = false;
  lobbyRoom.hidden = true;
});
document.getElementById('lobbyMap').value = '0';
app.addEventListener('remote-mission-started', () => lobbyModal.classList.remove('active'));
app.addEventListener('player-downed', () => deathModal.classList.add('active'));
app.addEventListener('player-revived', () => deathModal.classList.remove('active'));
document.getElementById('shareCode').addEventListener('click', async () => {
  const code = game.multiplayer.lobby?.code;
  if (!code) return;
  try {
    if (navigator.share) await navigator.share({ title: 'DEAD QUOTA lobby', text: `Join my co-op lobby: ${code}` });
    else {
      await navigator.clipboard.writeText(code);
      document.getElementById('connectionStatus').textContent = 'Room code copied.';
    }
  } catch (error) {
    if (error.name !== 'AbortError') document.getElementById('lobbyError').textContent = 'Could not share. Copy the room code shown above.';
  }
});

document.getElementById('pauseButton').addEventListener('click', () => {
  game.paused = true;
  pauseModal.classList.add('active');
});
document.getElementById('resumeGame').addEventListener('click', () => {
  game.paused = false;
  pauseModal.classList.remove('active');
});
document.getElementById('pauseSettings').addEventListener('click', () => {
  pauseModal.classList.remove('active');
  settingsModal.classList.add('active');
});
document.getElementById('returnMenu').addEventListener('click', () => {
  pauseModal.classList.remove('active');
  game.paused = false;
  game.multiplayer.leave();
  game.multiplayerMode = false;
  game.buildHub();
  hud.classList.remove('active');
  touch.classList.remove('active');
  menu.classList.remove('hidden');
});

app.addEventListener('mission-started',(event)=>{
  menu.classList.add('hidden');
  hud.classList.add('active');
  touch.classList.add('active');
  document.getElementById('prompt').style.display='block';
  document.getElementById('prompt').textContent=`SEARCH · ${event.detail.name}`;
  setTimeout(()=>document.getElementById('prompt').style.display='none',3000);
  updateHud();
});
app.addEventListener('context-loss', () => {
  document.getElementById('prompt').textContent = 'GRAPHICS PAUSED · REFRESH SAFARI TO RESTORE THE GAME';
  document.getElementById('prompt').style.display = 'block';
});
addEventListener('save-error', () => {
  document.getElementById('prompt').textContent = 'SAVE UNAVAILABLE · PROGRESS MAY NOT PERSIST';
  document.getElementById('prompt').style.display = 'block';
});

app.addEventListener('mission-results',(event)=>{
  deathModal.classList.remove('active');
  const result=event.detail;
  document.getElementById('resultTitle').textContent=result.teamWipe?'TEAM LOST':result.survived?'MISSION COMPLETE':'YOU DIED';
  document.getElementById('resultText').innerHTML=`<p>Scrap carried: ${result.items}</p><p>Credits ready to sell: ${result.value}</p><p>Quota progress: ${game.save.data.quotaProgress}/${game.save.data.quota}</p>${game.save.data.days <= 0 ? '<p>Contract expired. Start a new run from the main menu.</p>' : ''}`;
  document.getElementById('retryMission').hidden = result.survived || game.multiplayerMode;
  resultModal.classList.add('active');
});
document.getElementById('retryMission').addEventListener('click',()=>{
  resultModal.classList.remove('active');
  game.startMission(game.lastLevelIndex ?? 0);
});
document.getElementById('closeResult').addEventListener('click',()=>{
  resultModal.classList.remove('active');
  enterHub();
});

let hudLoopStarted = false;
function updateHud() {
  document.getElementById('health').textContent=Math.ceil(game.player.health);
  document.getElementById('healthbar').style.width=`${game.player.health}%`;
  document.getElementById('staminabar').style.width=`${game.player.stamina}%`;
  document.getElementById('quota').textContent=game.save.data.quotaProgress;
  document.getElementById('quotaTarget').textContent=game.save.data.quota;
  document.getElementById('days').textContent=game.save.data.days;
  const value=game.multiplayerMode
    ? game.missionQuotaProgress
    : game.player.inventory.reduce((sum,item)=>sum+item.value,0);
  document.getElementById('value').textContent=value;
  if (!hudLoopStarted) {
    hudLoopStarted = true;
    const hudFrame = () => { updateHudValues(); requestAnimationFrame(hudFrame); };
    requestAnimationFrame(hudFrame);
  }
}

function updateHudValues() {
  document.getElementById('health').textContent=Math.ceil(game.player.health);
  document.getElementById('healthbar').style.width=`${game.player.health}%`;
  document.getElementById('staminabar').style.width=`${game.player.stamina}%`;
  document.getElementById('quota').textContent=game.save.data.quotaProgress;
  document.getElementById('quotaTarget').textContent=game.save.data.quota;
  document.getElementById('days').textContent=game.save.data.days;
  document.getElementById('value').textContent=game.multiplayerMode
    ? game.missionQuotaProgress
    : game.player.inventory.reduce((sum,item)=>sum+item.value,0);
  document.getElementById('quota').textContent=game.multiplayerMode
    ? game.missionQuotaProgress
    : game.save.data.quotaProgress;
}
