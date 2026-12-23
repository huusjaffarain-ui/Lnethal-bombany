import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { LEVELS, ProceduralGenerator } from '../src/game/ProceduralGenerator.js';
import { Player } from '../src/game/Player.js';
import { ScrapSystem } from '../src/game/ScrapSystem.js';
import { MonsterAI } from '../src/game/MonsterAI.js';

function reachableCells(grid) {
  const visited = new Set(['1,1']);
  const queue = [[1, 1]];
  for (let index = 0; index < queue.length; index++) {
    const [x, z] = queue[index];
    for (const [dx, dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const nx=x+dx,nz=z+dz,key=`${nx},${nz}`;
      if (grid[nz]?.[nx] === false && !visited.has(key)) {
        visited.add(key);
        queue.push([nx,nz]);
      }
    }
  }
  return visited;
}

test('all five generated layouts connect the entrance, every floor tile, and exit', () => {
  for (const level of LEVELS) {
    const scene = new THREE.Scene();
    const generator = new ProceduralGenerator(scene);
    const { grid } = generator.generate(level, 13579);
    const reachable = reachableCells(grid);
    assert.ok(reachable.has('11,11'), `${level.name} exit should be reachable`);
    for (let z=0;z<grid.length;z++) for (let x=0;x<grid[z].length;x++) {
      if (grid[z][x] === false) assert.ok(reachable.has(`${x},${z}`), `${level.name} has disconnected floor at ${x},${z}`);
    }
    assert.equal(generator.isBlocked(generator.worldFromCell(0,0)), true);
    generator.clear();
  }
});

test('seeded levels place the same scrap and player movement respects wall collision', () => {
  const level=LEVELS[0];
  const scene=new THREE.Scene();
  const generator=new ProceduralGenerator(scene);
  generator.generate(level,2468);
  const first=new ScrapSystem(scene);
  first.spawn(generator,8,2468);
  const expected=first.items.map(({id,name,value,position})=>({id,name,value,x:position.x,z:position.z}));
  first.clear();
  const second=new ScrapSystem(scene);
  second.spawn(generator,8,2468);
  assert.deepEqual(second.items.map(({id,name,value,position})=>({id,name,value,x:position.x,z:position.z})),expected);

  const camera=new THREE.PerspectiveCamera();
  camera.position.copy(generator.worldFromCell(1,1));
  camera.position.y=1.7;
  const player=new Player(camera,generator);
  const controls={move:{forward:true,back:false,left:false,right:false},actions:{jump:false,crouch:false,sprint:false}};
  player.update(.1,controls,{position:new THREE.Vector3()});
  assert.ok(camera.position.z < generator.worldFromCell(1,1).z);
  const shipCamera=new THREE.PerspectiveCamera();
  shipCamera.position.set(0,1.7,8);
  const shipPlayer=new Player(shipCamera,generator);
  const shipControls={move:{forward:false,back:false,left:false,right:true},actions:{jump:false,crouch:false,sprint:false}};
  const hubCollision=(position)=>Math.abs(position.x)>14.4||Math.abs(position.z)>11.4;
  for(let i=0;i<20;i++) shipPlayer.update(.05,shipControls,{position:new THREE.Vector3()},hubCollision);
  assert.ok(shipCamera.position.x>0&&shipCamera.position.x<14.4);
  second.clear();
  generator.clear();
});

test('monster navigation follows reachable corridors without crossing generated walls', () => {
  const scene=new THREE.Scene();
  const generator=new ProceduralGenerator(scene);
  generator.generate(LEVELS[1],97531);
  const camera=new THREE.PerspectiveCamera();
  camera.position.copy(generator.worldFromCell(1,1));
  camera.position.y=1.7;
  const player=new Player(camera,generator);
  const ai=new MonsterAI(scene,generator,player,'Hunter',1,97531);
  const monster=ai.monsters[0];
  const start=monster.mesh.position.clone();
  camera.position.copy(generator.worldFromCell(11,8));
  camera.position.y=1.7;
  player.velocity.set(6,0,0);
  for(let i=0;i<800;i++) ai.update(.05,{enabled:false});
  assert.equal(generator.isBlocked(monster.mesh.position),false);
  assert.ok(monster.mesh.position.distanceTo(camera.position)<start.distanceTo(camera.position));
  ai.clear();
  generator.clear();
});
