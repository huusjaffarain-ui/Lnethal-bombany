import test from 'node:test';
import assert from 'node:assert/strict';
import { TouchControls } from '../src/game/TouchControls.js';

class FakeElement {
  constructor(id, dataset = {}) {
    this.id=id;
    this.dataset=dataset;
    this.listeners=new Map();
    this.isButton=id.startsWith('d-')||id.startsWith('act-');
  }

  addEventListener(name,callback) {
    const callbacks=this.listeners.get(name)||[];
    callbacks.push(callback);
    this.listeners.set(name,callbacks);
  }

  setPointerCapture() {}
  closest(selector) { return selector==='button'&&this.isButton?this:null; }
  emit(name,properties={}) {
    const event={
      target:this,
      pointerId:properties.pointerId??1,
      clientX:properties.clientX??0,
      clientY:properties.clientY??0,
      preventDefault() {},
      stopPropagation() {},
      ...properties
    };
    for(const callback of this.listeners.get(name)||[]) callback(event);
  }
}

test('touch controls preserve multitouch movement, camera drag, and all button actions',()=>{
  const previous={document:globalThis.document,window:globalThis.window,innerWidth:globalThis.innerWidth};
  const movement=['forward','back','left','right'].map((direction)=>new FakeElement(`d-${direction}`,{move:direction}));
  const actions=['jump','crouch','sprint','interact','light','drop','use','inventory']
    .map((action)=>new FakeElement(`act-${action}`));
  const view=new FakeElement('view-capture');
  const elements=new Map([...movement,...actions,view].map((element)=>[element.id,element]));
  globalThis.document={
    getElementById:(id)=>elements.get(id),
    addEventListener() {}
  };
  globalThis.window={addEventListener() {}};
  globalThis.innerWidth=1024;
  const rotations=[];
  const handled=[];
  const controls=new TouchControls({
    rotateCamera:(dx,dy)=>rotations.push([dx,dy]),
    handleAction:(action)=>handled.push(action)
  });
  controls.bind({querySelectorAll:()=>movement});

  movement[0].emit('pointerdown',{pointerId:1});
  movement[3].emit('pointerdown',{pointerId:2});
  actions[2].emit('pointerdown',{pointerId:3});
  actions[0].emit('pointerdown',{pointerId:4});
  view.emit('pointerdown',{pointerId:5,clientX:700,clientY:300});
  view.emit('pointermove',{pointerId:5,clientX:730,clientY:280});
  assert.equal(controls.move.forward,true);
  assert.equal(controls.move.right,true);
  assert.equal(controls.actions.sprint,true);
  assert.equal(controls.actions.jump,true);
  assert.deepEqual(rotations,[[30,-20]]);

  for(const action of actions.slice(3)) action.emit('pointerdown',{pointerId:10});
  assert.deepEqual(handled,['interact','light','drop','use','inventory']);
  actions[2].emit('pointerup',{pointerId:3});
  actions[0].emit('pointerup',{pointerId:4});
  movement[0].emit('pointercancel',{pointerId:1});
  assert.equal(controls.actions.sprint,false);
  assert.equal(controls.actions.jump,false);
  assert.equal(controls.move.forward,false);
  assert.equal(controls.move.right,true);
  controls.releaseAll();
  assert.equal(Object.values(controls.move).some(Boolean),false);
  assert.equal(controls.lookPointers.size,0);

  if(previous.document===undefined) delete globalThis.document; else globalThis.document=previous.document;
  if(previous.window===undefined) delete globalThis.window; else globalThis.window=previous.window;
  if(previous.innerWidth===undefined) delete globalThis.innerWidth; else globalThis.innerWidth=previous.innerWidth;
});
