import * as THREE from 'three';
import { Player } from './Player.js';
import { TouchControls } from './TouchControls.js';
import { ProceduralGenerator, LEVELS } from './ProceduralGenerator.js';
import { ScrapSystem } from './ScrapSystem.js';
import { MonsterAI } from './MonsterAI.js';
import { SaveSystem } from './SaveSystem.js';
import { MultiplayerClient } from './MultiplayerClient.js';

export class Game {
  constructor(app) {
    this.app = app;
    this.save = new SaveSystem();
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x090b0b);
    this.scene.fog = new THREE.FogExp2(0x090b0b, .026);
    this.camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, .05, 180);
    this.camera.rotation.order = 'YXZ';
    this.lookDirection = new THREE.Vector3();
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.shadowMap.enabled = this.save.data.settings.quality !== 'low';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    app.appendChild(this.renderer.domElement);
    this.renderer.domElement.id = 'view-capture';

    this.hemisphere = new THREE.HemisphereLight(0x91a69e, 0x17110d, .28);
    this.scene.add(this.hemisphere);
    this.flashlight = new THREE.SpotLight(0xe6efc9, 4.5, 18, .42, .48, 1.25);
    this.flashlight.position.copy(this.camera.position);
    this.flashlight.target = new THREE.Object3D();
    this.scene.add(this.flashlight, this.flashlight.target);
    this.flashlight.enabled = true;

    this.generator = new ProceduralGenerator(this.scene);
    this.hubCollision = (position) =>
      Math.abs(position.x) > 14.4 || Math.abs(position.z) > 11.4
      || Math.hypot(position.x + 8, position.z) < 1.2
      || Math.hypot(position.x - 8, position.z) < 1.2;
    this.scraps = new ScrapSystem(this.scene);
    this.controls = new TouchControls(this);
    this.controls.bind(app);
    this.multiplayer = new MultiplayerClient();
    this.player = new Player(this.camera, this.generator);
    this.monsters = null;
    this.teammates = new Map();
    this.extraMonsterTargets = [];
    this.paused = false;
    this.mode = 'menu';
    this.multiplayerMode = false;
    this.pitch = 0;
    this.yaw = 0;
    this.currentLevel = null;
    this.interactPrompt = null;
    this.elapsed = 0;
    this.audio = null;
    this.setupAudio();
    this.buildHub();
    this.installMultiplayerHandlers();
    addEventListener('resize', () => this.resize());
    this.renderer.domElement.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      window.dispatchEvent(new CustomEvent('context-loss'));
    });
    requestAnimationFrame((t) => this.loop(t));
  }

  installMultiplayerHandlers() {
    this.multiplayer.addEventListener('player:state', (event) => this.updateTeammate(event.detail));
    this.multiplayer.addEventListener('mission:started', (event) => {
      if (this.mode === 'mission') return;
      const { mapIndex, seed, items } = event.detail;
      this.startMission(mapIndex, { seed, sharedItems: items, multiplayer: true });
      this.app.dispatchEvent(new CustomEvent('remote-mission-started', { detail: event.detail }));
    });
    this.multiplayer.addEventListener('scrap:collected', (event) => this.collectSharedScrap(event.detail));
    this.multiplayer.addEventListener('scrap:dropped', (event) => this.spawnSharedDrop(event.detail));
    this.multiplayer.addEventListener('mission:finished', (event) => {
      const detail = event.detail;
      this.multiplayerMode = false;
      this.save.data.pendingSale = Number(this.save.data.pendingSale || 0) + detail.quotaProgress;
      this.save.save();
      this.player.inventory = [];
      this.buildHub();
      this.app.dispatchEvent(new CustomEvent('mission-results', {
        detail: { survived: true, value: detail.quotaProgress, items: 0, quotaProgress: detail.quotaProgress }
      }));
    });
    this.multiplayer.addEventListener('mission:player-left', (event) => this.removeTeammate(event.detail.playerId));
    this.multiplayer.addEventListener('world:monsters', (event) => this.applyMonsterSnapshot(event.detail));
    this.multiplayer.addEventListener('player:revived', (event) => {
      if (event.detail.playerId === this.multiplayer.socket.id) {
        this.player.health = event.detail.health;
        this.deathHandled = false;
        this.app.dispatchEvent(new CustomEvent('player-revived'));
      } else if (this.teammates.has(event.detail.playerId)) this.teammates.get(event.detail.playerId).health = event.detail.health;
    });
    this.multiplayer.addEventListener('player:health', (event) => {
      const { playerId, health } = event.detail;
      if (playerId === this.multiplayer.socket.id) {
        this.player.health = health;
        if (health <= 0 && !this.deathHandled) {
          this.deathHandled = true;
          this.app.dispatchEvent(new CustomEvent('player-downed'));
        }
      } else {
        const teammate = this.teammates.get(playerId);
        if (teammate) teammate.health = health;
      }
    });
    this.multiplayer.addEventListener('mission:wipe', () => {
      this.multiplayerMode = false;
      this.player.inventory = [];
      this.buildHub();
      this.app.dispatchEvent(new CustomEvent('mission-results', {
        detail: { survived: false, value: 0, items: 0, teamWipe: true }
      }));
    });
  }

  setupAudio() {
    try {
      this.audio = new (window.AudioContext || window.webkitAudioContext)();
      window.addEventListener('footstep', () => this.beep(55, .025, .025));
      window.addEventListener('monster-hit', () => this.beep(38, .2, .14));
    } catch { /* Audio remains optional */ }
  }

  beep(frequency, duration, gainValue) {
    if (!this.audio) return;
    if (this.audio.state === 'suspended') this.audio.resume();
    const oscillator = this.audio.createOscillator();
    const gain = this.audio.createGain();
    oscillator.frequency.value = frequency;
    oscillator.type = 'sawtooth';
    gain.gain.setValueAtTime(gainValue, this.audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(.001, this.audio.currentTime + duration);
    oscillator.connect(gain).connect(this.audio.destination);
    oscillator.start(); oscillator.stop(this.audio.currentTime + duration);
  }

  clearWorld() {
    this.generator.clear();
    if (!this.scene.children.includes(this.flashlight.target)) this.scene.add(this.flashlight.target);
  }

  buildHub() {
    this.clearWorld();
    this.mode = 'hub';
    this.scene.background = new THREE.Color(0x090b0b);
    this.scene.fog = new THREE.FogExp2(0x090b0b, .018);
    const floorMat = new THREE.MeshStandardMaterial({color:0x252d2b,roughness:.9});
    const wallMat = new THREE.MeshStandardMaterial({color:0x303936,roughness:.85});
    const floor = new THREE.Mesh(new THREE.BoxGeometry(30,.12,24),floorMat);
    floor.receiveShadow=true; this.scene.add(floor);
    for (const [x,z,w,d] of [[0,-12,30,1],[0,12,30,1],[-15,0,1,24],[15,0,1,24]]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(w,4,d),wallMat);
      wall.position.set(x,2,z); wall.receiveShadow=true; this.scene.add(wall);
    }
    this.addTerminal(-8, 0, 'MISSION', 0xe8c46a);
    this.addTerminal(8, 0, 'SELL', 0x91c7c2);
    this.camera.position.set(0,1.7,8);
    this.yaw = 0; this.pitch=0;
  }

  addTerminal(x,z,label,color) {
    const base = new THREE.Mesh(new THREE.BoxGeometry(3,1.5,.8),new THREE.MeshStandardMaterial({color:0x252b29,metalness:.3,roughness:.6}));
    base.position.set(x,.75,z); this.scene.add(base);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(2.2,1),new THREE.MeshBasicMaterial({color}));
    screen.position.set(x,1,z+.411); this.scene.add(screen);
  }

  startMission(levelIndex, { seed, sharedItems, multiplayer = false } = {}) {
    this.clearWorld();
    this.scraps.clear();
    if (this.monsters) this.monsters.clear();
    this.currentLevel = LEVELS[levelIndex];
    this.mode = 'mission';
    this.multiplayerMode = multiplayer;
    this.missionQuotaProgress = 0;
    this.teammates.clear();
    this.extraMonsterTargets = [];
    this.deathHandled = false;
    this.paused = false;
    this.lastLevelIndex = levelIndex;
    this.scene.background = new THREE.Color(this.currentLevel.fog);
    this.scene.fog = new THREE.FogExp2(this.currentLevel.fog, levelIndex === 3 ? .035 : .022);
    this.missionSeed = seed ?? (Date.now() % 2 ** 30) + 1;
    const layout = this.generator.generate(this.currentLevel, this.missionSeed);
    this.scraps.spawn(this.generator, this.currentLevel.scrap, this.missionSeed);
    this.scraps.applySharedItems(sharedItems);
    this.player = new Player(this.camera, this.generator);
    this.player.inventory = [];
    this.camera.position.copy(layout.entrance);
    this.camera.position.y = 1.7;
    this.yaw = 0; this.pitch = 0;
    this.monsters = new MonsterAI(this.scene, this.generator, this.player, this.currentLevel.monster, this.currentLevel.monsterCount, this.missionSeed);
    this.exitPosition = layout.exit;
    this.entrancePosition = layout.entrance;
    this.addEntranceMarker(layout.entrance);
    this.addExitMarker(layout.exit);
    this.app.dispatchEvent(new CustomEvent('mission-started',{detail:this.currentLevel}));
  }

  addExitMarker(position) {
    const exit = new THREE.Mesh(new THREE.TorusGeometry(1.25,.12,8,24),new THREE.MeshBasicMaterial({color:0xaed9c4}));
    exit.position.copy(position); exit.position.y=1.5; exit.rotation.y=Math.PI/2;
    exit.name='exit';
    this.scene.add(exit);
  }

  addEntranceMarker(position) {
    const frameMaterial=new THREE.MeshStandardMaterial({color:0x6a766e,metalness:.45,roughness:.55,emissive:0x151c18});
    const glowMaterial=new THREE.MeshBasicMaterial({color:0xe8c46a});
    const frame=new THREE.Group();
    const postGeometry=new THREE.BoxGeometry(.22,2.8,.25);
    for(const x of [-1.15,1.15]) {
      const post=new THREE.Mesh(postGeometry,frameMaterial);
      post.position.set(x,1.4,0);
      frame.add(post);
    }
    const top=new THREE.Mesh(new THREE.BoxGeometry(2.5,.25,.3),frameMaterial);
    top.position.y=2.8;frame.add(top);
    const lamp=new THREE.Mesh(new THREE.BoxGeometry(.8,.12,.12),glowMaterial);
    lamp.position.set(0,2.35,.18);frame.add(lamp);
    frame.position.copy(position);
    this.scene.add(frame);
    const ring=new THREE.Mesh(new THREE.TorusGeometry(1.6,.07,6,24),glowMaterial);
    ring.rotation.x=Math.PI/2;
    ring.position.set(position.x,.03,position.z);
    this.scene.add(ring);
  }

  rotateCamera(dx, dy) {
    const sensitivity = this.save.data.settings.sensitivity * .004;
    this.yaw -= dx * sensitivity;
    this.pitch -= dy * sensitivity;
    this.pitch = THREE.MathUtils.clamp(this.pitch, -1.25, 1.25);
  }

  handleAction(action) {
    if (action === 'light') {
      this.flashlight.enabled = !this.flashlight.enabled;
      this.app.dispatchEvent(new CustomEvent('flashlight',{detail:this.flashlight.enabled}));
      return;
    }
    if (action === 'inventory') { this.app.dispatchEvent(new CustomEvent('open-inventory')); return; }
    if (action === 'drop') {
      const item = this.player.inventory.pop();
      if (item) {
        item.position.copy(this.camera.position).add(new THREE.Vector3(0,-.2,-1).applyEuler(this.camera.rotation));
        this.scraps.drop(item);
        if (this.multiplayerMode) {
          this.missionQuotaProgress = Math.max(0, this.missionQuotaProgress - item.value);
          this.multiplayer.drop(this.serializeItem(item));
        }
      }
      return;
    }
    if (action === 'use') {
      if (this.multiplayerMode) {
        const nearestDowned = [...this.teammates.entries()]
          .filter(([, teammate]) => teammate.health <= 0)
          .sort((a, b) => this.teammateDistance(a[1]) - this.teammateDistance(b[1]))[0];
        if (this.player.health > 0 && nearestDowned && this.teammateDistance(nearestDowned[1]) < 2.5) {
          this.multiplayer.revive(nearestDowned[0]);
          return;
        }
        if (this.player.health <= 0) return;
      }
      const index = this.player.inventory.findIndex((item) => item.name.includes('MEDICAL'));
      if (index >= 0) { this.player.inventory.splice(index,1); this.player.health=Math.min(100,this.player.health+45); }
      return;
    }
    if (action === 'interact') this.interact();
  }

  interact() {
    if (this.mode === 'mission') {
      let nearest = null, nearestDistance = 2.2;
      for (const item of this.scraps.items) {
        const distance = item.mesh.position.distanceTo(this.camera.position);
        if (distance < nearestDistance) { nearest=item; nearestDistance=distance; }
      }
      if (nearest && this.multiplayerMode) {
        this.multiplayer.collect(nearest.id);
      } else if (nearest && this.player.addItem(nearest)) {
        this.removeScrap(nearest.id);
        this.beep(220,.08,.04);
      } else if (this.exitPosition && this.camera.position.distanceTo(this.exitPosition) < 3) {
        if (this.multiplayerMode) this.multiplayer.finishMission();
        else this.finishMission(true);
      }
    } else if (this.mode === 'hub') {
      if (Math.abs(this.camera.position.x - 8) < 4) this.app.dispatchEvent(new CustomEvent('sell-scrap'));
      if (Math.abs(this.camera.position.x + 8) < 4) this.app.dispatchEvent(new CustomEvent('open-missions'));
    }
  }

  finishMission(survived) {
    const value = this.player.inventory.reduce((sum,item)=>sum+item.value,0);
    const itemCount = this.player.inventory.length;
    this.save.data.pendingSale = Number(this.save.data.pendingSale || 0) + (survived ? value : 0);
    this.save.data.completed += survived ? 1 : 0;
    if (!survived) this.save.data.days = Math.max(0, this.save.data.days - 1);
    this.save.save();
    this.player.inventory = [];
    this.app.dispatchEvent(new CustomEvent('mission-results',{
      detail:{survived,value:survived ? value : 0,items:itemCount}
    }));
    this.buildHub();
  }

  sellPendingScrap() {
    const value = Number(this.save.data.pendingSale || 0);
    if (value <= 0) return 'NO SCRAP READY TO SELL';
    this.save.data.money += value;
    this.save.data.quotaProgress += value;
    this.save.data.pendingSale = 0;
    if (this.save.data.quotaProgress >= this.save.data.quota) {
      this.save.data.quotaProgress -= this.save.data.quota;
      this.save.data.quota = Math.round(this.save.data.quota * 1.65);
      this.save.data.unlocked = Math.min(5, this.save.data.unlocked + 1);
    }
    this.save.save();
    return `SOLD FOR ${value} CREDITS`;
  }

  teammateDistance(teammate) {
    return teammate.mesh.position.distanceTo(this.camera.position);
  }

  removeScrap(itemId) {
    const index = this.scraps.items.findIndex((item) => item.id === itemId);
    if (index < 0) return;
    this.scene.remove(this.scraps.items[index].mesh);
    this.scraps.items.splice(index, 1);
  }

  collectSharedScrap({ itemId, playerId, quotaProgress }) {
    const item = this.scraps.items.find((scrap) => scrap.id === itemId);
    if (item && playerId === this.multiplayer.socket.id) this.player.addItem(item);
    this.missionQuotaProgress = quotaProgress;
    this.removeScrap(itemId);
    this.app.dispatchEvent(new CustomEvent('quota-update', { detail: quotaProgress }));
  }

  serializeItem(item) {
    return { id: item.id, name: item.name, value: item.value, weight: item.weight, position: item.position };
  }

  spawnSharedDrop(detail) {
    const { item: shared, quotaProgress } = detail;
    if (!shared || this.scraps.items.some((item) => item.id === shared.id)) return;
    const item = { ...shared, position: new THREE.Vector3(shared.position.x, shared.position.y, shared.position.z) };
    item.mesh = this.scraps.makeMesh(shared.value);
    item.mesh.position.copy(item.position);
    item.mesh.userData.scrap = item;
    this.scene.add(item.mesh);
    this.scraps.items.push(item);
    if (Number.isFinite(quotaProgress)) this.missionQuotaProgress = quotaProgress;
  }

  updateTeammate(state) {
    if (!this.multiplayerMode || state.playerId === this.multiplayer.socket.id) return;
    let teammate = this.teammates.get(state.playerId);
    if (!teammate) {
      const mesh = new THREE.Group();
      const body = new THREE.Mesh(
        new THREE.CapsuleGeometry(.32, .85, 4, 7),
        new THREE.MeshStandardMaterial({ color: 0x72958d, roughness: .8 })
      );
      body.position.y = .58;
      mesh.add(body);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(.12, 8, 6), new THREE.MeshBasicMaterial({ color: 0xe8c46a }));
      lamp.position.set(0, 1.28, -.22);
      mesh.add(lamp);
      this.scene.add(mesh);
      const target = {
        id: state.playerId,
        position: mesh.position,
        yaw: state.yaw,
        health: state.health,
        flashlight: state.flashlight,
        noisy: state.noisy,
        damage: (amount, monsterId) => this.multiplayer.damage(state.playerId, monsterId, amount)
      };
      teammate = { mesh, target, name: state.name, health: state.health };
      this.teammates.set(state.playerId, teammate);
      this.extraMonsterTargets.push(target);
    }
    teammate.health = state.health;
    teammate.yaw = state.yaw;
    teammate.flashlight = state.flashlight;
    teammate.noisy = state.noisy;
    teammate.target.health = state.health;
    teammate.target.yaw = state.yaw;
    teammate.target.flashlight = state.flashlight;
    teammate.target.noisy = state.noisy;
    teammate.mesh.position.set(state.position.x, 0, state.position.z);
    teammate.mesh.rotation.y = state.yaw;
  }

  removeTeammate(playerId) {
    const teammate = this.teammates.get(playerId);
    if (!teammate) return;
    this.scene.remove(teammate.mesh);
    this.teammates.delete(playerId);
    this.extraMonsterTargets = this.extraMonsterTargets.filter((target) => target.id !== playerId);
  }

  applyMonsterSnapshot(snapshot) {
    if (!this.monsters || !Array.isArray(snapshot)) return;
    for (const state of snapshot) {
      const monster = this.monsters.monsters.find((candidate) => candidate.id === state.id);
      if (!monster) continue;
      monster.mesh.position.set(state.position.x, state.position.y, state.position.z);
      monster.mesh.rotation.y = state.yaw;
    }
  }

  resize() {
    this.camera.aspect=innerWidth/innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(innerWidth,innerHeight);
  }

  loop(time) {
    const dt = Math.min((time - (this.elapsed || time)) / 1000, .05);
    this.elapsed = time;
    if (this.mode === 'hub' && !this.paused) {
      this.player.update(dt,this.controls,this.flashlight,this.hubCollision);
    }
    if (this.mode === 'mission' && !this.paused) {
      if (this.player.health > 0) this.player.update(dt,this.controls,this.flashlight);
      if (this.player.health > 0 && this.generator.hazards) {
        const hazardIndex=this.generator.hazards.findIndex((hazard) =>
          Math.hypot(this.camera.position.x-hazard.x,this.camera.position.z-hazard.z)<hazard.radius
        );
        if(hazardIndex<0) this.hazardTimer=0;
        else if(this.multiplayerMode) {
          this.hazardTimer=(this.hazardTimer||0)+dt;
          if(this.hazardTimer>=1) {
            this.hazardTimer=0;
            this.multiplayer.hazard(hazardIndex);
          }
        } else {
          const hazard=this.generator.hazards[hazardIndex];
          this.player.damage(hazard.damage*dt);
        }
      }
      const isHost = this.multiplayer.lobby?.hostId === this.multiplayer.socket.id;
      if (this.monsters && (!this.multiplayerMode || isHost)) {
        this.monsters.update(
          dt,
          this.flashlight,
          this.extraMonsterTargets,
          this.multiplayerMode
            ? (amount, monsterId) => this.multiplayer.damage(this.multiplayer.socket.id, monsterId, amount)
            : null
        );
      }
      if (this.multiplayerMode) {
        this.networkTimer = (this.networkTimer || 0) + dt;
        if (this.networkTimer >= .1) {
          this.networkTimer = 0;
          this.multiplayer.sendState({
            position: this.camera.position,
            yaw: this.yaw,
            pitch: this.pitch,
            health: this.player.health,
            alive: this.player.health > 0,
            flashlight: this.flashlight.enabled,
            noisy: this.controls.actions.sprint
          });
          if (isHost && this.monsters) {
            this.monsterTimer = (this.monsterTimer || 0) + dt;
            if (this.monsterTimer >= .2) {
              this.monsterTimer = 0;
              this.multiplayer.socket.volatile.emit('world:monsters', this.monsters.monsters.map((monster) => ({
                id: monster.id, position: monster.mesh.position, yaw: monster.mesh.rotation.y
              })));
            }
          }
        }
      }
      if (this.player.health <= 0 && !this.multiplayerMode && !this.deathHandled) {
        this.deathHandled = true;
        this.finishMission(false);
      }
      if (this.player.health <= 0 && this.multiplayerMode && !this.deathHandled) {
        this.deathHandled = true;
        this.app.dispatchEvent(new CustomEvent('player-downed'));
      }
    }
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = this.pitch;
    this.flashlight.position.copy(this.camera.position);
    this.camera.getWorldDirection(this.lookDirection);
    this.flashlight.target.position.copy(this.camera.position).add(this.lookDirection);
    this.renderer.render(this.scene,this.camera);
    requestAnimationFrame((t)=>this.loop(t));
  }
}
