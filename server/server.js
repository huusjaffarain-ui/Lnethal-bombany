import { createServer } from 'node:http';
import { randomInt } from 'node:crypto';
import { Server } from 'socket.io';

const port = Number(process.env.PORT || 3001);
const production = process.env.NODE_ENV === 'production';
const origins = (process.env.CLIENT_ORIGIN || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

if (production && origins.length === 0) {
  throw new Error('CLIENT_ORIGIN must contain the deployed frontend origin in production.');
}

const httpServer = createServer((request, response) => {
  if (request.url === '/health' || request.url === '/') {
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ status: 'ok', service: 'dead-quota-realtime' }));
    return;
  }
  response.writeHead(404);
  response.end('Not found');
});

const io = new Server(httpServer, {
  cors: {
    origin: origins.length ? origins : true,
    methods: ['GET', 'POST'],
    credentials: false
  },
  allowRequest: (request, callback) => {
    const origin = request.headers.origin;
    if (!production || (origin && origins.includes(origin))) callback(null, true);
    else callback('Origin is not allowed by CLIENT_ORIGIN.', false);
  },
  transports: ['websocket', 'polling'],
  pingInterval: 10000,
  pingTimeout: 20000
});

const lobbies = new Map();
const playerLobby = new Map();
const resumeTimers = new Map();
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_PLAYERS = 4;

function makeCode() {
  let code;
  do {
    code = Array.from({ length: 5 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join('');
  } while (lobbies.has(code));
  return code;
}

function cleanName(value) {
  const name = String(value || 'Worker').replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 16);
  return name || 'Worker';
}

function publicLobby(lobby) {
  return {
    code: lobby.code,
    hostId: lobby.hostId,
    mapIndex: lobby.mapIndex,
    phase: lobby.phase,
    players: [...lobby.players.values()].map(({ id, name, ready, state, connected }) => ({ id, name, ready, state, connected }))
  };
}

function publishLobby(lobby) {
  io.to(lobby.code).emit('lobby:update', publicLobby(lobby));
}

function leaveLobby(socket) {
  const code = playerLobby.get(socket.id);
  if (!code) return;
  const lobby = lobbies.get(code);
  playerLobby.delete(socket.id);
  socket.leave(code);
  if (!lobby) return;
  lobby.players.delete(socket.id);
  if (lobby.players.size === 0) {
    lobbies.delete(code);
    return;
  }
  if (lobby.hostId === socket.id) {
    lobby.hostId = lobby.players.keys().next().value;
    if (lobby.phase === 'lobby') {
      for (const player of lobby.players.values()) player.ready = false;
    }
  }
  if (lobby.mission) {
    const position = lobby.mission.players.get(socket.id)?.position;
    const inventory = lobby.mission.inventories.get(socket.id);
    if (position && inventory) {
      for (const item of inventory.values()) {
        const dropped = { ...item, position: { x: position.x, y: .5, z: position.z } };
        lobby.mission.items.set(dropped.id, dropped);
        lobby.mission.collectedValue = Math.max(0, lobby.mission.collectedValue - dropped.value);
        io.to(code).emit('scrap:dropped', { item: dropped, quotaProgress: lobby.mission.collectedValue });
      }
    }
    lobby.mission.players.delete(socket.id);
    lobby.mission.inventories.delete(socket.id);
    io.to(code).emit('mission:player-left', { playerId: socket.id });
  }
  publishLobby(lobby);
}

function joinLobby(socket, lobby, name) {
  if (lobby.phase !== 'lobby') return socket.emit('lobby:error', 'Mission already in progress.');
  if (lobby.players.size >= MAX_PLAYERS) return socket.emit('lobby:error', 'Lobby is full (maximum 4 players).');
  leaveLobby(socket);
  socket.join(lobby.code);
  playerLobby.set(socket.id, lobby.code);
  lobby.players.set(socket.id, {
    id: socket.id,
    name: cleanName(name),
    ready: socket.id === lobby.hostId,
    state: null,
    connected: true,
    resumeToken: socket.data.resumeToken
  });
  socket.emit('lobby:joined', publicLobby(lobby));
  publishLobby(lobby);
}

function tryResume(socket) {
  const token = socket.data.resumeToken;
  if (!token) return false;
  for (const lobby of lobbies.values()) {
    const found = [...lobby.players.entries()].find(([, player]) => player.resumeToken === token);
    if (!found) continue;
    const [oldId, player] = found;
    clearTimeout(resumeTimers.get(token));
    resumeTimers.delete(token);
    lobby.players.delete(oldId);
    playerLobby.delete(oldId);
    player.id = socket.id;
    player.connected = true;
    lobby.players.set(socket.id, player);
    playerLobby.set(socket.id, lobby.code);
    if (lobby.hostId === oldId) lobby.hostId = socket.id;
    const state = lobby.mission?.players.get(oldId);
    if (state) {
      lobby.mission.players.delete(oldId);
      lobby.mission.players.set(socket.id, state);
    }
    const inventory = lobby.mission?.inventories.get(oldId);
    if (inventory) {
      lobby.mission.inventories.delete(oldId);
      lobby.mission.inventories.set(socket.id, inventory);
    }
    if (lobby.mission) socket.to(lobby.code).emit('mission:player-left', { playerId: oldId });
    socket.join(lobby.code);
    socket.emit('lobby:joined', publicLobby(lobby));
    publishLobby(lobby);
    return true;
  }
  return false;
}

function disconnectPlayer(socket) {
  const code = playerLobby.get(socket.id);
  const lobby = lobbies.get(code);
  const player = lobby?.players.get(socket.id);
  if (!lobby || !player) return;
  player.connected = false;
  publishLobby(lobby);
  const token = player.resumeToken;
  const timer = setTimeout(() => {
    const currentLobby = lobbies.get(code);
    const currentPlayer = currentLobby?.players.get(socket.id);
    if (!currentPlayer || currentPlayer.connected) return;
    currentLobby.players.delete(socket.id);
    playerLobby.delete(socket.id);
    const position = currentLobby.mission?.players.get(socket.id)?.position;
    const inventory = currentLobby.mission?.inventories.get(socket.id);
    if (position && inventory) {
      for (const item of inventory.values()) {
        const dropped = { ...item, position: { x: position.x, y: .5, z: position.z } };
        currentLobby.mission.items.set(dropped.id, dropped);
        currentLobby.mission.collectedValue = Math.max(0, currentLobby.mission.collectedValue - dropped.value);
        io.to(code).emit('scrap:dropped', { item: dropped, quotaProgress: currentLobby.mission.collectedValue });
      }
    }
    currentLobby.mission?.players.delete(socket.id);
    currentLobby.mission?.inventories.delete(socket.id);
    if (currentLobby.players.size === 0) lobbies.delete(code);
    else {
      if (currentLobby.hostId === socket.id) {
        currentLobby.hostId = currentLobby.players.keys().next().value;
        if (currentLobby.phase === 'lobby') {
          for (const remaining of currentLobby.players.values()) remaining.ready = false;
        }
      }
      publishLobby(currentLobby);
    }
    io.to(code).emit('mission:player-left', { playerId: socket.id });
    resumeTimers.delete(token);
  }, 20000);
  resumeTimers.set(token, timer);
}

function validPosition(value) {
  return value && Number.isFinite(value.x) && Number.isFinite(value.y) && Number.isFinite(value.z)
    && Math.abs(value.x) < 1000 && Math.abs(value.y) < 30 && Math.abs(value.z) < 1000;
}

function validGrid(grid) {
  return Array.isArray(grid) && grid.length === 13
    && grid.every((row) => Array.isArray(row) && row.length === 13 && row.every((cell) => typeof cell === 'boolean'));
}

function walkable(grid, position) {
  if (!validPosition(position)) return false;
  const x = Math.floor(position.x / 6 + 13 / 2 + .5);
  const z = Math.floor(position.z / 6 + 13 / 2 + .5);
  return grid[z]?.[x] === false;
}

io.on('connection', (socket) => {
  socket.data.resumeToken = String(socket.handshake.auth?.resumeToken || '').slice(0, 80);
  const resumed = tryResume(socket);
  socket.emit('server:ready', { status: 'ok', resumed });

  socket.on('lobby:create', ({ name } = {}) => {
    leaveLobby(socket);
    const code = makeCode();
    const lobby = { code, hostId: socket.id, mapIndex: 0, phase: 'lobby', players: new Map(), mission: null };
    lobbies.set(code, lobby);
    joinLobby(socket, lobby, name);
  });

  socket.on('lobby:join', ({ code, name } = {}) => {
    const lobby = lobbies.get(String(code || '').toUpperCase().trim());
    if (!lobby) return socket.emit('lobby:error', 'Lobby code not found.');
    joinLobby(socket, lobby, name);
  });

  socket.on('lobby:leave', (ack) => {
    leaveLobby(socket);
    if (typeof ack === 'function') ack();
  });

  socket.on('lobby:ready', (ready) => {
    const lobby = lobbies.get(playerLobby.get(socket.id));
    const player = lobby?.players.get(socket.id);
    if (!player || lobby.phase !== 'lobby') return;
    player.ready = Boolean(ready);
    publishLobby(lobby);
  });

  socket.on('lobby:map', (mapIndex) => {
    const lobby = lobbies.get(playerLobby.get(socket.id));
    if (!lobby || socket.id !== lobby.hostId || lobby.phase !== 'lobby') return;
    if (!Number.isInteger(mapIndex) || mapIndex < 0 || mapIndex > 4) return;
    lobby.mapIndex = mapIndex;
    publishLobby(lobby);
  });

  socket.on('mission:start', (payload = {}) => {
    const lobby = lobbies.get(playerLobby.get(socket.id));
    if (!lobby || socket.id !== lobby.hostId || lobby.phase !== 'lobby') return;
    if ([...lobby.players.values()].some((player) => !player.ready)) {
      socket.emit('lobby:error', 'Every player must be ready before launch.');
      return;
    }
    if ([...lobby.players.values()].some((player) => !player.connected)) {
      socket.emit('lobby:error', 'Wait for every worker to reconnect before launch.');
      return;
    }
    if (!validPosition(payload.spawn) || !validPosition(payload.exit) || !validGrid(payload.grid)
      || !walkable(payload.grid,payload.spawn) || !walkable(payload.grid,payload.exit)) {
      socket.emit('lobby:error', 'Mission spawn or exit data was invalid.');
      return;
    }
    const grid=payload.grid.map((row)=>row.slice());
    const hazards=Array.isArray(payload.hazards)?payload.hazards.slice(0,10).filter((hazard)=>
      walkable(grid,{x:hazard.x,y:0,z:hazard.z})&&Number.isFinite(hazard.radius)&&Number.isFinite(hazard.damage)
    ).map((hazard)=>({
      x:hazard.x,z:hazard.z,radius:Math.max(.3,Math.min(2,hazard.radius)),
      damage:Math.max(1,Math.min(20,hazard.damage))
    })):[];
    const mapIndex = Number.isInteger(payload.mapIndex) && payload.mapIndex >= 0 && payload.mapIndex < 5
      ? payload.mapIndex : lobby.mapIndex;
    const items = Array.isArray(payload.items) ? payload.items.slice(0, 32).filter((item) =>
      typeof item.id === 'string' && walkable(grid,item.position)
      && Number.isFinite(item.value) && Number.isFinite(item.weight)
    ).map((item) => ({
      id: item.id.slice(0, 40),
      position: { x: item.position.x, y: item.position.y, z: item.position.z },
      value: Math.max(0, Math.min(10000, item.value)),
      weight: Math.max(0, Math.min(100, item.weight)),
      name: cleanName(item.name)
    })) : [];
    lobby.phase = 'mission';
    lobby.mission = {
      items: new Map(items.map((item) => [item.id, item])),
      players: new Map(),
      inventories: new Map([...lobby.players.keys()].map((id) => [id, new Map()])),
      monsters: new Map(),
      attacks: new Map(),
      hazards,
      hazardCooldowns: new Map(),
      seed: Number.isSafeInteger(payload.seed) ? payload.seed : randomInt(1, 2 ** 31 - 1),
      collectedValue: 0,
      exit: validPosition(payload.exit) ? payload.exit : null,
      spawn: validPosition(payload.spawn) ? payload.spawn : null,
      grid
    };
    if (lobby.mission.spawn) {
      for (const id of lobby.players.keys()) {
        lobby.mission.players.set(id, {
          position: { ...lobby.mission.spawn },
          yaw: 0,
          pitch: 0,
          health: 100,
          alive: true,
          updatedAt: Date.now()
        });
      }
    }
    io.to(lobby.code).emit('mission:started', {
      mapIndex, seed: lobby.mission.seed, items, quota: 150 + lobby.mission.collectedValue
    });
    publishLobby(lobby);
  });

  socket.on('player:state', (state) => {
    const lobby = lobbies.get(playerLobby.get(socket.id));
    const player = lobby?.players.get(socket.id);
    const mission = lobby?.mission;
    if (!player || !mission || !validPosition(state?.position)) return;
    const now = Date.now();
    const previous = mission.players.get(socket.id);
    const safeState = {
      position: { x: state.position.x, y: Math.max(0, Math.min(5, state.position.y)), z: state.position.z },
      yaw: Number.isFinite(state.yaw) ? state.yaw : 0,
      pitch: Number.isFinite(state.pitch) ? Math.max(-1.3, Math.min(1.3, state.pitch)) : 0,
      alive: previous?.alive ?? true,
      health: previous?.health ?? 100,
      flashlight: Boolean(state.flashlight),
      noisy: Boolean(state.noisy)
    };
    if (previous) {
      const seconds = Math.max(.02, Math.min(1, (now - previous.updatedAt) / 1000));
      const dx = safeState.position.x - previous.position.x;
      const dz = safeState.position.z - previous.position.z;
      const maxDistance = 9 * seconds + .8;
      if (Math.hypot(dx, dz) > maxDistance) {
        safeState.position = previous.position;
      }
      const distance=Math.hypot(safeState.position.x-previous.position.x,safeState.position.z-previous.position.z);
      const steps=Math.max(1,Math.ceil(distance/.35));
      let collision=false;
      for(let i=1;i<=steps;i++) {
        const t=i/steps;
        if(!walkable(mission.grid,{
          x:previous.position.x+(safeState.position.x-previous.position.x)*t,
          y:safeState.position.y,
          z:previous.position.z+(safeState.position.z-previous.position.z)*t
        })) { collision=true;break; }
      }
      if(collision) safeState.position=previous.position;
    } else if (!walkable(mission.grid,safeState.position)) {
      return;
    }
    const record = { ...safeState, updatedAt: now };
    mission.players.set(socket.id, record);
    player.state = safeState;
    socket.to(lobby.code).volatile.emit('player:state', { playerId: socket.id, name: player.name, ...safeState });
    const activePlayers = [...lobby.players.keys()].filter((id) => lobby.players.get(id)?.connected !== false);
    if (activePlayers.length > 0 && activePlayers.every((id) => mission.players.get(id)?.alive === false)) {
      lobby.phase = 'lobby';
      lobby.mission = null;
      io.to(lobby.code).emit('mission:wipe');
      publishLobby(lobby);
    }
  });

  socket.on('player:revive', ({ playerId } = {}) => {
    const lobby = lobbies.get(playerLobby.get(socket.id));
    const mission = lobby?.mission;
    const reviver = mission?.players.get(socket.id);
    const target = mission?.players.get(playerId);
    if (!reviver || !target || !reviver.alive || target.alive || Math.hypot(
      reviver.position.x - target.position.x,
      reviver.position.z - target.position.z
    ) > 2.5) return;
    target.alive = true;
    target.health = 35;
    io.to(lobby.code).emit('player:revived', { playerId, health: 35 });
    io.to(lobby.code).emit('player:health', { playerId, health: 35, alive: true });
  });

  socket.on('player:damage', ({ playerId, monsterId, amount } = {}) => {
    const lobby = lobbies.get(playerLobby.get(socket.id));
    const mission = lobby?.mission;
    const target = mission?.players.get(playerId);
    const monster = mission?.monsters.get(monsterId);
    if (!mission || socket.id !== lobby.hostId || !target?.alive || !monster) return;
    const distance = Math.hypot(target.position.x-monster.position.x,target.position.z-monster.position.z);
    if (distance > 3.5) return;
    const attackKey=`${monsterId}:${playerId}`;
    const now=Date.now();
    if (now-(mission.attacks.get(attackKey)||0)<650) return;
    mission.attacks.set(attackKey,now);
    target.health=Math.max(0,target.health-Math.max(1,Math.min(25,Number(amount)||18)));
    target.alive=target.health>0;
    io.to(lobby.code).emit('player:health',{playerId,health:target.health,alive:target.alive});
  });

  socket.on('player:hazard', ({ hazardIndex } = {}) => {
    const lobby=lobbies.get(playerLobby.get(socket.id));
    const mission=lobby?.mission;
    const player=mission?.players.get(socket.id);
    const hazard=Number.isInteger(hazardIndex)?mission?.hazards[hazardIndex]:null;
    if(!mission||!player?.alive||!hazard||Math.hypot(player.position.x-hazard.x,player.position.z-hazard.z)>hazard.radius+.2) return;
    const now=Date.now();
    if(now-(mission.hazardCooldowns.get(socket.id)||0)<900) return;
    mission.hazardCooldowns.set(socket.id,now);
    player.health=Math.max(0,player.health-hazard.damage);
    player.alive=player.health>0;
    io.to(lobby.code).emit('player:health',{playerId:socket.id,health:player.health,alive:player.alive});
  });

  socket.on('world:monsters', (monsters) => {
    const lobby = lobbies.get(playerLobby.get(socket.id));
    if (!lobby?.mission || socket.id !== lobby.hostId || !Array.isArray(monsters)) return;
    const safeMonsters = monsters.slice(0, 12).filter((monster) => walkable(lobby.mission.grid,monster.position))
      .map((monster) => ({
        id: String(monster.id).slice(0, 24),
        position: { x: monster.position.x, y: Math.max(0, Math.min(5, monster.position.y)), z: monster.position.z },
        yaw: Number.isFinite(monster.yaw) ? monster.yaw : 0
      }));
    lobby.mission.monsters = new Map(safeMonsters.map((monster) => [monster.id, monster]));
    socket.to(lobby.code).volatile.emit('world:monsters', safeMonsters);
  });

  socket.on('scrap:collect', ({ itemId } = {}) => {
    const lobby = lobbies.get(playerLobby.get(socket.id));
    const mission = lobby?.mission;
    const player = lobby?.players.get(socket.id);
    const state = mission?.players.get(socket.id);
    const item = mission?.items.get(itemId);
    if (!mission || !player || !state || !state.alive || !item) return;
    if ((mission.inventories.get(socket.id)?.size || 0) >= 10) return;
    const distance = Math.hypot(state.position.x - item.position.x, state.position.z - item.position.z);
    if (distance > 3.5) return socket.emit('lobby:error', 'Too far away to collect that item.');
    mission.items.delete(itemId);
    mission.inventories.get(socket.id)?.set(itemId, item);
    mission.collectedValue += item.value;
    io.to(lobby.code).emit('scrap:collected', {
      itemId, playerId: socket.id, playerName: player.name,
      value: item.value, quotaProgress: mission.collectedValue
    });
  });

  socket.on('scrap:drop', ({ item } = {}) => {
    const lobby = lobbies.get(playerLobby.get(socket.id));
    const mission = lobby?.mission;
    const state = mission?.players.get(socket.id);
    if (!mission || !state || !item || typeof item.id !== 'string' || !validPosition(item.position)) return;
    const carried = mission.inventories.get(socket.id)?.get(item.id);
    if (!carried) return;
    mission.inventories.get(socket.id).delete(item.id);
    const position = { x: state.position.x, y: 0.5, z: state.position.z };
    const dropped = { ...carried, position };
    mission.items.set(dropped.id, dropped);
    mission.collectedValue = Math.max(0, mission.collectedValue - carried.value);
    io.to(lobby.code).emit('scrap:dropped', { item: dropped, quotaProgress: mission.collectedValue });
  });

  socket.on('mission:finish', () => {
    const lobby = lobbies.get(playerLobby.get(socket.id));
    if (!lobby?.mission || !lobby.mission.players.has(socket.id)) return;
    const survivors = [...lobby.players.keys()].filter((id) =>
      lobby.players.get(id)?.connected && lobby.mission.players.get(id)?.alive
    );
    if (!survivors.includes(socket.id)) return;
    if (survivors.some((id) => Math.hypot(
      lobby.mission.players.get(id).position.x-lobby.mission.exit.x,
      lobby.mission.players.get(id).position.z-lobby.mission.exit.z
    )>4)) return;
    const playerState = lobby.mission.players.get(socket.id);
    if (lobby.mission.exit && Math.hypot(
      playerState.position.x - lobby.mission.exit.x,
      playerState.position.z - lobby.mission.exit.z
    ) > 4) return;
    lobby.phase = 'lobby';
    const result = { quotaProgress: lobby.mission.collectedValue, survivors };
    lobby.mission = null;
    io.to(lobby.code).emit('mission:finished', result);
    publishLobby(lobby);
  });

  socket.on('disconnect', () => disconnectPlayer(socket));
});

httpServer.listen(port, '0.0.0.0', () => {
  console.log(`DEAD QUOTA realtime server listening on ${port}`);
});
