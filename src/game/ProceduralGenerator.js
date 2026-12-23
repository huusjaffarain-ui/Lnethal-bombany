import * as THREE from 'three';

export const LEVELS = [
  { name: 'ABANDONED FACTORY', difficulty: 'Easy', seed: 1, fog: 0x171d1b, monster: 'Crawler', scrap: 12, monsterCount: 2 },
  { name: 'UNDERGROUND LABORATORY', difficulty: 'Medium', seed: 2, fog: 0x11191a, monster: 'Watcher', scrap: 14, monsterCount: 3 },
  { name: 'HAUNTED HOSPITAL', difficulty: 'Medium', seed: 3, fog: 0x181515, monster: 'Mimic', scrap: 15, monsterCount: 3 },
  { name: 'FROZEN RESEARCH STATION', difficulty: 'Hard', seed: 4, fog: 0x9aa8a7, monster: 'Hunter', scrap: 16, monsterCount: 4 },
  { name: 'ABANDONED SPACE COLONY', difficulty: 'Very Hard', seed: 5, fog: 0x171922, monster: 'Shadow', scrap: 18, monsterCount: 5 }
];

const THEMES = {
  1: { wall: 0x343c39, floor: 0x282e2c, accent: 0x9f6946 },
  2: { wall: 0x293b3d, floor: 0x202c30, accent: 0x79c3b8 },
  3: { wall: 0x443a39, floor: 0x38302f, accent: 0xb47880 },
  4: { wall: 0x7d8e8a, floor: 0x697976, accent: 0xc8e7ea },
  5: { wall: 0x35394c, floor: 0x222636, accent: 0x8983cb }
};

export class ProceduralGenerator {
  constructor(scene) {
    this.scene = scene;
    this.cellSize = 6;
    this.size = 13;
    this.persistentObjects = new Set(scene.children);
  }

  seeded(seed) {
    let value = seed >>> 0;
    return () => {
      value += 0x6D2B79F5;
      let t = value;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  generate(level, seed = level.seed) {
    const rand = this.seeded(seed);
    const grid = Array.from({ length: this.size }, () => Array(this.size).fill(true));
    const stack = [[1, 1]];
    grid[1][1] = false;
    while (stack.length) {
      const [cx, cz] = stack[stack.length - 1];
      const dirs = [[2,0],[-2,0],[0,2],[0,-2]];
      for (let i = dirs.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [dirs[i], dirs[j]] = [dirs[j], dirs[i]];
      }
      let carved = false;
      for (const [dx, dz] of dirs) {
        const nx = cx + dx, nz = cz + dz;
        if (nx > 0 && nx < this.size - 1 && nz > 0 && nz < this.size - 1 && grid[nz][nx]) {
          grid[nz][nx] = false;
          grid[cz + dz / 2][cx + dx / 2] = false;
          stack.push([nx, nz]);
          carved = true;
          break;
        }
      }
      if (!carved) stack.pop();
    }
    for (let i = 0; i < 15; i++) {
      const x = 1 + Math.floor(rand() * (this.size - 2));
      const z = 1 + Math.floor(rand() * (this.size - 2));
      if (grid[z][x] && ((grid[z]?.[x - 1] === false && grid[z]?.[x + 1] === false)
        || (grid[z - 1]?.[x] === false && grid[z + 1]?.[x] === false))) {
        grid[z][x] = false;
      }
    }
    this.grid = grid;
    this.build(level, rand);
    return { grid, entrance: this.worldFromCell(1, 1), exit: this.worldFromCell(this.size - 2, this.size - 2) };
  }

  worldFromCell(x, z) {
    return new THREE.Vector3((x - this.size / 2) * this.cellSize, 0, (z - this.size / 2) * this.cellSize);
  }

  cellFromWorld(position) {
    return {
      x: Math.floor(position.x / this.cellSize + this.size / 2 + .5),
      z: Math.floor(position.z / this.cellSize + this.size / 2 + .5)
    };
  }

  isBlocked(position) {
    const { x, z } = this.cellFromWorld(position);
    return this.grid[z]?.[x] !== false || this.obstacles.some((obstacle) =>
      Math.hypot(position.x - obstacle.x, position.z - obstacle.z) < obstacle.radius
    );
  }

  build(level, rand) {
    const theme = THEMES[level.seed];
    this.obstacles = [];
    this.hazards = [];
    const wallMat = new THREE.MeshStandardMaterial({ color: theme.wall, roughness: .88 });
    const floorMat = new THREE.MeshStandardMaterial({ color: theme.floor, roughness: 1 });
    const wallGeo = new THREE.BoxGeometry(this.cellSize, 3.5, .35);
    const floorGeo = new THREE.BoxGeometry(this.cellSize, .12, this.cellSize);

    for (let z = 0; z < this.size; z++) {
      for (let x = 0; x < this.size; x++) {
        const pos = this.worldFromCell(x, z);
        if (!this.grid[z][x]) {
          const floor = new THREE.Mesh(floorGeo, floorMat);
          floor.position.set(pos.x, -.06, pos.z);
          floor.receiveShadow = true;
          this.scene.add(floor);
          if (rand() > .84 && !(x < 3 && z < 3) && !(x > 9 && z > 9)) this.addProp(pos, level.seed, rand);
        } else {
          const wall = new THREE.Mesh(wallGeo, wallMat);
          wall.position.set(pos.x, 1.7, pos.z);
          wall.castShadow = true;
          wall.receiveShadow = true;
          this.scene.add(wall);
        }
      }
    }

    for (let z = 0; z < this.size; z++) {
      for (let x = 0; x < this.size; x++) {
        if (this.grid[z][x]) continue;
        const pos = this.worldFromCell(x, z);
        if (z > 0 && this.grid[z - 1]?.[x]) this.addWallSegment(pos.x, pos.z - this.cellSize / 2, false, wallMat);
        if (z < this.size - 1 && this.grid[z + 1]?.[x]) this.addWallSegment(pos.x, pos.z + this.cellSize / 2, false, wallMat);
        if (x > 0 && this.grid[z]?.[x - 1]) this.addWallSegment(pos.x - this.cellSize / 2, pos.z, true, wallMat);
        if (x < this.size - 1 && this.grid[z]?.[x + 1]) this.addWallSegment(pos.x + this.cellSize / 2, pos.z, true, wallMat);
      }
    }
    this.addHazards(level, rand, theme.accent);
    this.addLighting(level, rand);
  }

  addWallSegment(x, z, rotate, mat) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(this.cellSize, 3.5, .35), mat);
    wall.position.set(x, 1.7, z);
    if (rotate) wall.rotation.y = Math.PI / 2;
    wall.castShadow = true;
    wall.receiveShadow = true;
    this.scene.add(wall);
  }

  addProp(pos, seed, rand) {
    const group = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: seed === 3 ? 0x65706c : 0x565f5b, metalness: .35, roughness: .7 });
    let radius = .9;
    if (seed === 2) {
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(.55,.55,1.9,10),mat);
      tank.position.y=.95; group.add(tank);
      const band = new THREE.Mesh(new THREE.TorusGeometry(.56,.07,6,12),new THREE.MeshStandardMaterial({color:0x79c3b8,emissive:0x163b35}));
      band.position.y=1.35; group.add(band); radius=.7;
    } else if (seed === 3) {
      const bed = new THREE.Mesh(new THREE.BoxGeometry(1.8,.22,.8),mat);
      bed.position.y=.65; group.add(bed);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(.06,.06,.65,6),mat);
      for(const x of [-.72,.72]) for(const z of [-.28,.28]) { const part=leg.clone();part.position.set(x,.32,z);group.add(part); }
      radius=1;
    } else if (seed === 4) {
      const crystal = new THREE.Mesh(new THREE.ConeGeometry(.7,2,6),new THREE.MeshStandardMaterial({color:0x9bbbbb,roughness:.3,metalness:.2}));
      crystal.position.y=1;group.add(crystal);radius=.8;
    } else if (seed === 5) {
      const core = new THREE.Mesh(new THREE.CylinderGeometry(.48,.48,1.7,8),mat);
      core.position.y=.85;group.add(core);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(.75,.09,6,14),new THREE.MeshStandardMaterial({color:0x8983cb,emissive:0x29234b}));
      ring.position.y=1.2;group.add(ring);radius=.8;
    } else {
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.5,1.2,1),mat);
      base.position.y=.6;group.add(base);
      const wheel = new THREE.Mesh(new THREE.TorusGeometry(.43,.09,6,12),new THREE.MeshStandardMaterial({color:0x9f6946,metalness:.7}));
      wheel.position.set(.46,.75,.18);group.add(wheel);radius=.9;
    }
    const px=pos.x+(rand()-.5), pz=pos.z+(rand()-.5);
    group.position.set(px, 0, pz);
    group.rotation.y = rand() * Math.PI;
    this.scene.add(group);
    this.obstacles.push({x:px,z:pz,radius});
  }

  addHazards(level, rand, accent) {
    const count = level.seed === 4 ? 5 : level.seed === 2 || level.seed === 5 ? 3 : 2;
    for (let i=0;i<count;i++) {
      let x,z,tries=0;
      do {
        x=1+Math.floor(rand()*(this.size-2));
        z=1+Math.floor(rand()*(this.size-2));
        tries++;
      } while ((this.grid[z]?.[x] !== false || (x<3&&z<3) || (x>9&&z>9)) && tries<50);
      if (this.grid[z]?.[x] !== false) continue;
      const position=this.worldFromCell(x,z);
      if (level.seed === 4) {
        const crystal = new THREE.Mesh(new THREE.ConeGeometry(.48,1.3,5),new THREE.MeshStandardMaterial({color:accent,emissive:0x243238,roughness:.25}));
        crystal.position.set(position.x,.65,position.z);
        this.scene.add(crystal);
        this.obstacles.push({x:position.x,z:position.z,radius:.75});
      } else {
        const pool = new THREE.Mesh(new THREE.CircleGeometry(.95,16),new THREE.MeshBasicMaterial({color:accent,transparent:true,opacity:.42,side:THREE.DoubleSide}));
        pool.rotation.x=-Math.PI/2;
        pool.position.set(position.x,.015,position.z);
        this.scene.add(pool);
        this.hazards.push({x:position.x,z:position.z,radius:.9,damage:level.seed===5?14:level.seed===2?9:6});
      }
    }
  }

  addLighting(level, rand) {
    const count = level.seed === 5 ? 12 : 9;
    for (let i = 0; i < count; i++) {
      const x = (rand() - .5) * (this.size - 2) * this.cellSize;
      const z = (rand() - .5) * (this.size - 2) * this.cellSize;
      const light = new THREE.PointLight(i % 4 === 0 ? 0xaed1c7 : 0xc3a978, 1.4, 10);
      light.position.set(x, 3.1, z);
      this.scene.add(light);
    }
  }

  clear() {
    const geometries = new Set();
    const materials = new Set();
    for (const object of [...this.scene.children]) {
      if (this.persistentObjects.has(object)) continue;
      this.scene.remove(object);
      object.traverse((child) => {
        if (child.geometry) geometries.add(child.geometry);
        if (Array.isArray(child.material)) child.material.forEach((material) => materials.add(material));
        else if (child.material) materials.add(child.material);
      });
    }
    geometries.forEach((geometry) => geometry.dispose());
    materials.forEach((material) => material.dispose());
  }
}
