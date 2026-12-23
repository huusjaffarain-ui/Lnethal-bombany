import * as THREE from 'three';

export class MonsterAI {
  constructor(scene, generator, player, type, count, seed = 1) {
    this.scene = scene;
    this.generator = generator;
    this.player = player;
    this.type = type;
    this.monsters = [];
    this.random = generator.seeded(seed + 729);
    this.localDamage = null;
    this.localTarget = {
      id: null, position: player.position, yaw: 0, health: 100,
      flashlight: false,
      noisy: false,
      damage: (amount, monsterId) => this.localDamage
        ? this.localDamage(amount, monsterId)
        : player.damage(amount)
    };
    this.spawn(count);
  }

  spawn(count) {
    for (let i = 0; i < count; i++) {
      let cell;
      let attempts=0;
      do {
        cell = [2 + Math.floor(this.random() * 10), 2 + Math.floor(this.random() * 10)];
        attempts++;
      } while ((this.generator.grid[cell[1]]?.[cell[0]] !== false
        || this.generator.isBlocked(this.generator.worldFromCell(cell[0],cell[1]))) && attempts<200);
      if (this.generator.grid[cell[1]]?.[cell[0]] !== false
        || this.generator.isBlocked(this.generator.worldFromCell(cell[0],cell[1]))) continue;
      const pos = this.generator.worldFromCell(cell[0], cell[1]);
      const type = this.type === 'Crawler' && i === 1 ? 'Stalker' : this.type;
      pos.y = type === 'Crawler' ? .25 : .8;
      const monster = {
        id: `monster-${i}`, type, mesh: this.makeMonster(type), state: 'patrol',
        target: pos.clone(), speed: 1.1 + i * .12, chaseTime: 0, attackCooldown: 0,
        revealed: false, navTimer: 0, navFrom: '', navTo: '', waypoint: pos.clone(),
        direction: new THREE.Vector3(), nextPosition: new THREE.Vector3()
      };
      monster.mesh.position.copy(pos);
      monster.mesh.userData.monster = monster;
      this.scene.add(monster.mesh);
      this.monsters.push(monster);
    }
  }

  makeMonster(type) {
    const group = new THREE.Group();
    const colors={Crawler:0x231b19,Stalker:0x1d1718,Watcher:0x181515,Mimic:0x3b2e24,Hunter:0x2b1515,Shadow:0x080a12};
    const mat = new THREE.MeshStandardMaterial({ color: colors[type] || 0x181515, roughness:.7, metalness:.1 });
    const crawling=type==='Crawler';
    if (type === 'Mimic') {
      const crate=new THREE.Mesh(new THREE.BoxGeometry(.82,.6,.72),new THREE.MeshStandardMaterial({color:0x826d4d,metalness:.45,roughness:.55}));
      crate.position.y=.35;crate.castShadow=true;group.add(crate);
      const band=new THREE.Mesh(new THREE.BoxGeometry(.9,.12,.8),new THREE.MeshStandardMaterial({color:0x514535,metalness:.6}));
      band.position.y=.4;group.add(band);
      return group;
    }
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(crawling?.34:.42,crawling?.45:1.05,5,8),mat);
    body.position.y=crawling?.32:.65;
    if(crawling) body.rotation.z=Math.PI/2;
    body.castShadow=true; group.add(body);
    const eyeMat = new THREE.MeshBasicMaterial({color:type==='Hunter'?0xd14e45:0xb9cbbf});
    const eye = new THREE.Mesh(new THREE.SphereGeometry(.07,8,6),eyeMat);
    eye.position.set(0,crawling?.4:1.15,.38); group.add(eye);
    return group;
  }

  update(dt, flashlight, extraTargets = [], localDamage) {
    this.localDamage=localDamage;
    this.localTarget.position=this.player.position;
    this.localTarget.yaw=this.player.camera.rotation.y;
    this.localTarget.health=this.player.health;
    this.localTarget.flashlight=flashlight.enabled;
    this.localTarget.noisy=this.player.velocity.length()>5.5;
    for (const monster of this.monsters) {
      let target = this.localTarget.health>0?this.localTarget:null;
      let distance = target?Math.hypot(
        target.position.x-monster.mesh.position.x,
        target.position.z-monster.mesh.position.z
      ):Infinity;
      for (const candidate of extraTargets) {
        if(candidate.health<=0) continue;
        const candidateDistance = Math.hypot(
          candidate.position.x - monster.mesh.position.x,
          candidate.position.z - monster.mesh.position.z
        );
        if (candidateDistance < distance) {
          target = candidate;
          distance = candidateDistance;
        }
      }
      if (!target) continue;
      const inLight = target.flashlight && distance < 9;
      const heard = target.noisy;
      const monsterType=monster.type;
      const suppressedByLight=monsterType==='Shadow'&&inLight;

      if (monsterType === 'Mimic' && distance < 5) monster.revealed = true;

      if (distance < 1.35 && !suppressedByLight) {
        monster.attackCooldown -= dt;
        if (monster.attackCooldown <= 0) {
          target.damage(18, monster.id);
          monster.attackCooldown = 1.1;
          if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('monster-hit'));
        }
      }

      if (monsterType === 'Watcher') {
        const dx = monster.mesh.position.x - target.position.x;
        const dz = monster.mesh.position.z - target.position.z;
        const dot = (-Math.sin(target.yaw) * dx - Math.cos(target.yaw) * dz) / Math.max(distance,.001);
        monster.state = dot > .55 && distance < 16 ? 'freeze' : (distance < 12 ? 'chase' : 'search');
      } else if (monsterType === 'Shadow' && inLight) {
        monster.state = 'patrol';
        monster.mesh.visible=false;
      } else if (monsterType === 'Mimic' && !monster.revealed) {
        monster.state = 'patrol';
        continue;
      } else if (distance < (heard ? 16 : 8) || monster.state === 'chase') {
        monster.state = 'chase';
        if (distance > 19) monster.state = 'search';
      } else if (monster.mesh.position.distanceTo(monster.target) < .8) {
        monster.state = 'patrol';
        monster.target = this.randomReachablePoint();
      }

      if (monsterType === 'Shadow') monster.mesh.visible=!suppressedByLight;
      if (suppressedByLight) continue;
      if (monster.state === 'freeze') continue;
      const destination = monster.state === 'chase' ? target.position : monster.target;
      monster.navTimer=Math.max(0,monster.navTimer-dt);
      const movementTarget=this.navigationTarget(monster,destination);
      const direction=monster.direction.copy(movementTarget).sub(monster.mesh.position);
      direction.y=0;
      if (direction.lengthSq() > .01) {
        direction.normalize();
        monster.chaseTime = monster.state === 'chase' ? Math.min(6,monster.chaseTime+dt) : Math.max(0,monster.chaseTime-dt*2);
        const chaseMultiplier = monsterType === 'Hunter' ? 1.6+monster.chaseTime*.24 : 2.1;
        const speed = monster.state === 'chase' ? monster.speed * chaseMultiplier : monster.speed;
        const next=monster.nextPosition.copy(monster.mesh.position).addScaledVector(direction,speed*dt);
        if (!this.generator.isBlocked(next)) monster.mesh.position.copy(next);
        else if (monster.state !== 'chase') monster.target = this.randomReachablePoint();
        monster.mesh.rotation.y = Math.atan2(direction.x, direction.z);
      }
    }
  }

  navigationTarget(monster, destination) {
    const from=this.generator.cellFromWorld(monster.mesh.position);
    const to=this.generator.cellFromWorld(destination);
    const fromKey=`${from.x},${from.z}`;
    const toKey=`${to.x},${to.z}`;
    if (fromKey===toKey) return destination;
    if(monster.navTimer>0&&monster.navFrom===fromKey&&monster.navTo===toKey) return monster.waypoint;
    monster.navTimer=.22;
    monster.navFrom=fromKey;
    monster.navTo=toKey;

    const queue=[[from.x,from.z]];
    const parents=new Map([[fromKey,null]]);
    for(let index=0;index<queue.length&&!parents.has(toKey);index++) {
      const [x,z]=queue[index];
      for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
        const nx=x+dx,nz=z+dz,key=`${nx},${nz}`;
        if(parents.has(key)||this.generator.grid[nz]?.[nx]!==false) continue;
        parents.set(key,`${x},${z}`);
        queue.push([nx,nz]);
      }
    }
    if(!parents.has(toKey)) return destination;
    let key=toKey;
    let previous=parents.get(key);
    while(previous&&previous!==fromKey) {
      key=previous;
      previous=parents.get(key);
    }
    const [x,z]=key.split(',').map(Number);
    const center=this.generator.worldFromCell(x,z);
    if(this.generator.isBlocked(center)) {
      const offsets=[[1.3,0],[-1.3,0],[0,1.3],[0,-1.3],[1,1],[-1,1],[1,-1],[-1,-1]];
      const offset=offsets.find(([dx,dz])=>!this.generator.isBlocked({x:center.x+dx,z:center.z+dz}));
      monster.waypoint=offset
        ? new THREE.Vector3(center.x+offset[0],center.y,center.z+offset[1])
        : center;
    } else monster.waypoint=center;
    return monster.waypoint;
  }

  randomReachablePoint() {
    for (let i = 0; i < 30; i++) {
      const x = 1 + Math.floor(this.random() * 11);
      const z = 1 + Math.floor(this.random() * 11);
      if (this.generator.grid[z]?.[x] === false&&!this.generator.isBlocked(this.generator.worldFromCell(x,z))) {
        return this.generator.worldFromCell(x,z);
      }
    }
    return this.player.position.clone();
  }

  clear() {
    for (const monster of this.monsters) this.scene.remove(monster.mesh);
    this.monsters = [];
  }
}
