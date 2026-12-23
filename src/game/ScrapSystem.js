import * as THREE from 'three';

const SCRAP_NAMES = [
  'OLD ENGINE','POWER CELL','BROKEN COMPUTER','GOLD CIRCUIT','INDUSTRIAL GEAR',
  'BATTERY PACK','MEDICAL MODULE','STRANGE CRYSTAL','DAMAGED ROBOT','ALIEN ARTIFACT',
  'RADIO ARRAY','COPPER COIL','PRESSURE VALVE','OPTICAL DRIVE','DATA CORE',
  'WATER PUMP','STEEL CABINET','VOID SHARD','AEROSPACE CHIP','QUANTUM CLOCK'
];

export class ScrapSystem {
  constructor(scene) {
    this.scene = scene;
    this.items = [];
  }

  spawn(generator, count, seed = count * 83) {
    const rand = generator.seeded(seed + count * 83);
    for (let i = 0; i < count; i++) {
      let x, z, attempts=0;
      do {
        x = Math.floor(rand() * generator.size);
        z = Math.floor(rand() * generator.size);
        attempts++;
      } while ((generator.grid[z]?.[x] !== false || (x < 3 && z < 3) || generator.isBlocked(generator.worldFromCell(x,z))) && attempts<200);
      if (generator.grid[z]?.[x] !== false || generator.isBlocked(generator.worldFromCell(x,z))) continue;
      const pos = generator.worldFromCell(x, z);
      pos.y = .5;
      const index = Math.floor(rand() * SCRAP_NAMES.length);
      const value = 18 + index * 7 + Math.floor(rand() * 45);
      const weight = 1 + (index % 5) * 1.2;
      const item = {
        id: `scrap-${i}`, name: SCRAP_NAMES[index], value, weight, position: pos,
        mesh: this.makeMesh(index)
      };
      item.mesh.position.copy(pos);
      item.mesh.userData.scrap = item;
      this.scene.add(item.mesh);
      this.items.push(item);
    }
  }

  applySharedItems(sharedItems) {
    if (!Array.isArray(sharedItems)) return;
    const byId = new Map(this.items.map((item) => [item.id, item]));
    for (const shared of sharedItems) {
      const item = byId.get(shared.id);
      if (!item || !shared.position) continue;
      item.name = shared.name;
      item.value = shared.value;
      item.weight = shared.weight;
      item.position.set(shared.position.x, shared.position.y, shared.position.z);
      item.mesh.position.copy(item.position);
    }
  }

  makeMesh(index) {
    const group = new THREE.Group();
    const colors = [0x9b7b50,0x718b83,0x8c9a5d,0x9b8a4d,0x6d7472];
    const mat = new THREE.MeshStandardMaterial({ color: colors[index % colors.length], metalness:.55, roughness:.5 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(.7,.55,.5), mat);
    body.castShadow = true;
    group.add(body);
    if (index % 3 === 0) {
      const coil = new THREE.Mesh(new THREE.TorusGeometry(.32,.07,6,10), mat);
      coil.position.set(0,.32,.0); coil.rotation.x=Math.PI/2; group.add(coil);
    }
    group.rotation.y = index;
    return group;
  }

  drop(item) {
    item.mesh.position.copy(item.position);
    this.scene.add(item.mesh);
    if (!this.items.some((entry) => entry.id === item.id)) this.items.push(item);
  }

  clear() {
    for (const item of this.items) this.scene.remove(item.mesh);
    this.items = [];
  }
}
