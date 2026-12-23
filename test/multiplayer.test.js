import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { io } from 'socket.io-client';

let port;
let child;
const clients=[];

function event(socket,name) {
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(new Error(`Timed out waiting for ${name}`)),5000);
    socket.once(name,(detail)=>{
      clearTimeout(timer);
      resolve(detail);
    });
  });
}

function eventUntil(socket,name,predicate) {
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{
      socket.off(name,listener);
      reject(new Error(`Timed out waiting for matching ${name}`));
    },5000);
    const listener=(detail)=>{
      if (!predicate(detail)) return;
      clearTimeout(timer);
      socket.off(name,listener);
      resolve(detail);
    };
    socket.on(name,listener);
  });
}

before(async()=>{
  port=42000+Math.floor(Math.random()*10000);
  child=spawn(process.execPath,['server/server.js'],{
    env:{...process.env,PORT:String(port),NODE_ENV:'production',CLIENT_ORIGIN:'https://dead-quota.example'},
    stdio:'ignore'
  });
  let healthy=false;
  for(let i=0;i<60&&!healthy;i++){
    try {
      const response=await fetch(`http://127.0.0.1:${port}/health`);
      healthy=response.ok;
    } catch { await new Promise((resolve)=>setTimeout(resolve,100)); }
  }
  assert.equal(healthy,true,'Socket.IO test server should start');
});

after(async()=>{
  for(const client of clients) client.disconnect();
  if(child?.exitCode===null) {
    child.kill('SIGTERM');
    await once(child,'exit');
  }
});

test('production CORS rejects an unlisted browser origin',async()=>{
  const socket=io(`http://127.0.0.1:${port}`,{
    autoConnect:false,transports:['websocket'],reconnection:false,
    extraHeaders:{Origin:'https://unlisted.example'}
  });
  clients.push(socket);
  const failed=event(socket,'connect_error');
  socket.connect();
  const error=await failed;
  assert.ok(error.message);
});

test('private lobby joins, resumes, launches, synchronizes scrap and extracts',async()=>{
  const url=`http://127.0.0.1:${port}`;
  const connect=async(token)=>{
    const socket=io(url,{
      autoConnect:false,transports:['websocket'],auth:{resumeToken:token},reconnection:false,
      extraHeaders:{Origin:'https://dead-quota.example'}
    });
    clients.push(socket);
    const connected=event(socket,'connect');
    socket.connect();
    await connected;
    return socket;
  };
  const host=await connect('host-test-session');
  const hostJoined=event(host,'lobby:joined');
  host.emit('lobby:create',{name:'Host'});
  const lobby=await hostJoined;
  assert.match(lobby.code,/^[A-Z2-9]{5}$/);

  let guest=await connect('guest-test-session');
  const guestJoined=event(guest,'lobby:joined');
  guest.emit('lobby:join',{code:lobby.code,name:'Guest'});
  const guestLobby=await guestJoined;
  assert.equal(guestLobby.players.length,2);
  assert.equal(guestLobby.hostId,lobby.hostId);

  const readyUpdate=eventUntil(host,'lobby:update',(update)=>update.players.every((player)=>player.ready));
  guest.emit('lobby:ready',true);
  const readyLobby=await readyUpdate;

  const oldGuestId=guest.id;
  const disconnectedUpdate=eventUntil(host,'lobby:update',(update)=>update.players.some((player)=>player.id===oldGuestId&&!player.connected));
  guest.disconnect();
  await disconnectedUpdate;
  const resumed=io(url,{
    autoConnect:false,transports:['websocket'],auth:{resumeToken:'guest-test-session'},reconnection:false,
    extraHeaders:{Origin:'https://dead-quota.example'}
  });
  clients.push(resumed);
  const resumedLobby=event(resumed,'lobby:joined');
  const resumedConnected=event(resumed,'connect');
  const hostResumed=eventUntil(host,'lobby:update',(update)=>update.players.some((player)=>player.name==='Guest'&&player.connected));
  resumed.connect();
  await resumedConnected;
  guest=resumed;
  const restored=await resumedLobby;
  await hostResumed;
  assert.equal(restored.players.length,2);
  assert.notEqual(guest.id,oldGuestId);

  const hostMission=event(host,'mission:started');
  const guestMission=event(guest,'mission:started');
  host.emit('mission:start',{
    mapIndex:0,seed:1234,spawn:{x:0,y:1.7,z:0},exit:{x:0,y:0,z:0},
    grid:Array.from({length:13},()=>Array(13).fill(false)),
    hazards:[{x:0,z:0,radius:1,damage:10}],
    items:[{id:'scrap-test',name:'POWER CELL',value:75,weight:2,position:{x:0,y:.5,z:0}}]
  });
  assert.equal((await hostMission).seed,1234);
  assert.equal((await guestMission).mapIndex,0);

  const remoteState=event(guest,'player:state');
  host.emit('player:state',{position:{x:0,y:1.7,z:0},yaw:0,pitch:0,health:100,alive:true});
  await remoteState;
  const hostCollected=event(host,'scrap:collected');
  const guestCollected=event(guest,'scrap:collected');
  host.emit('scrap:collect',{itemId:'scrap-test'});
  assert.equal((await hostCollected).quotaProgress,75);
  assert.equal((await guestCollected).itemId,'scrap-test');

  const hostDropped=event(host,'scrap:dropped');
  const guestDropped=event(guest,'scrap:dropped');
  host.emit('scrap:drop',{item:{id:'scrap-test',position:{x:0,y:.5,z:0}}});
  assert.equal((await hostDropped).quotaProgress,0);
  assert.equal((await guestDropped).item.id,'scrap-test');
  const hostGuestState=event(host,'player:state');
  guest.emit('player:state',{position:{x:0,y:1.7,z:0},yaw:0,pitch:0,health:100,alive:true});
  await hostGuestState;
  const hostRecollected=event(host,'scrap:collected');
  const guestRecollected=event(guest,'scrap:collected');
  guest.emit('scrap:collect',{itemId:'scrap-test'});
  assert.equal((await hostRecollected).quotaProgress,75);
  assert.equal((await guestRecollected).playerId,guest.id);

  const hostHealth=event(host,'player:health');
  const guestHealth=event(guest,'player:health');
  host.emit('world:monsters',[{id:'monster-0',position:{x:0,y:.8,z:0},yaw:0}]);
  host.emit('player:damage',{playerId:host.id,monsterId:'monster-0',amount:18});
  assert.equal((await hostHealth).health,82);
  assert.equal((await guestHealth).health,82);
  const hostHazard=event(host,'player:health');
  const guestHazard=event(guest,'player:health');
  host.emit('player:hazard',{hazardIndex:0});
  assert.equal((await hostHazard).health,72);
  assert.equal((await guestHazard).health,72);

  const hostFinished=event(host,'mission:finished');
  const guestFinished=event(guest,'mission:finished');
  host.emit('mission:finish');
  assert.equal((await hostFinished).quotaProgress,75);
  assert.deepEqual((await guestFinished).survivors.length,2);
});
