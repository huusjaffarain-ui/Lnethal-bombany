import { io } from 'socket.io-client';

export class MultiplayerClient extends EventTarget {
  constructor() {
    super();
    let serverUrl = import.meta.env.VITE_SERVER_URL || (!import.meta.env.PROD ? 'http://localhost:3001' : '');
    if (serverUrl && location.protocol === 'https:' && serverUrl.startsWith('http://')) {
      serverUrl = `https://${serverUrl.slice('http://'.length)}`;
    }
    this.serverUrl = serverUrl;
    let resumeToken;
    try {
      resumeToken = sessionStorage.getItem('deadQuotaResumeToken');
    } catch {
      resumeToken = '';
    }
    if (!resumeToken) {
      resumeToken = crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, '0')).join('');
      try { sessionStorage.setItem('deadQuotaResumeToken', resumeToken); } catch { /* Resume is unavailable when storage is disabled. */ }
    }
    this.socket = io(serverUrl || location.origin, {
      autoConnect: false,
      auth: { resumeToken },
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 800,
      reconnectionDelayMax: 5000,
      timeout: 10000
    });
    this.lobby = null;
    this.connected = false;
    this.installHandlers();
  }

  installHandlers() {
    this.socket.on('server:ready', ({ resumed }) => {
      if (this.lobby && !resumed) {
        this.lobby = null;
        this.dispatchEvent(new CustomEvent('lobby-expired'));
      }
    });
    this.socket.on('connect', () => {
      this.connected = true;
      this.dispatchEvent(new CustomEvent('connection', { detail: { connected: true } }));
    });
    this.socket.on('disconnect', (reason) => {
      this.connected = false;
      this.dispatchEvent(new CustomEvent('connection', { detail: { connected: false, reason } }));
    });
    this.socket.on('connect_error', (error) => {
      this.dispatchEvent(new CustomEvent('connection-error', { detail: error.message }));
    });
    this.socket.on('lobby:joined', (lobby) => this.receiveLobby(lobby));
    this.socket.on('lobby:update', (lobby) => this.receiveLobby(lobby));
    this.socket.on('lobby:error', (message) => this.dispatchEvent(new CustomEvent('error', { detail: message })));
    for (const eventName of [
      'mission:started', 'player:state', 'mission:player-left', 'scrap:collected',
      'scrap:dropped', 'mission:finished', 'mission:wipe', 'player:revived', 'player:health', 'world:monsters'
    ]) {
      this.socket.on(eventName, (detail) => this.dispatchEvent(new CustomEvent(eventName, { detail })));
    }
  }

  receiveLobby(lobby) {
    this.lobby = lobby;
    this.dispatchEvent(new CustomEvent('lobby', { detail: lobby }));
  }

  connect() {
    if (!this.serverUrl) {
      this.dispatchEvent(new CustomEvent('connection-error', {
        detail: 'Set VITE_SERVER_URL to the deployed Render HTTPS URL, then rebuild the frontend.'
      }));
      return;
    }
    if (!this.socket.connected) this.socket.connect();
  }

  createLobby(name) {
    this.connect();
    this.socket.emit('lobby:create', { name });
  }

  joinLobby(code, name) {
    this.connect();
    this.socket.emit('lobby:join', { code, name });
  }

  setReady(ready) { this.socket.emit('lobby:ready', ready); }
  setMap(index) { this.socket.emit('lobby:map', index); }
  startMission(payload) { this.socket.emit('mission:start', payload); }
  sendState(state) { this.socket.volatile.emit('player:state', state); }
  collect(itemId) { this.socket.emit('scrap:collect', { itemId }); }
  drop(item) { this.socket.emit('scrap:drop', { item }); }
  finishMission() { this.socket.emit('mission:finish'); }
  revive(playerId) { this.socket.emit('player:revive', { playerId }); }
  damage(playerId, monsterId, amount) { this.socket.emit('player:damage', { playerId, monsterId, amount }); }
  hazard(hazardIndex) { this.socket.emit('player:hazard', { hazardIndex }); }
  leave() {
    if (this.socket.connected) this.socket.emit('lobby:leave', () => this.socket.disconnect());
    else this.socket.disconnect();
    this.lobby = null;
  }
}
