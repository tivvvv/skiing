import test from 'node:test'
import assert from 'node:assert/strict'
import {MeshBasicMaterial,PerspectiveCamera,Scene} from 'three'
import {cameraRig} from '../src/camera.js'
import {lamplight} from '../src/lamplight.js'
import {createRider} from '../src/rider.js'
import {createRun} from '../src/world.js'

function snapshot(root){
  const joints={}
  root.traverse(part=>{
    if(part!==root)joints[part.name]={
      position:part.position.clone(),rotation:part.quaternion.clone(),
      scale:part.scale.clone(),visible:part.visible
    }
  })
  const {position,normal}=root.getObjectByName('jacket').geometry.attributes
  return {joints,cloth:position.array.slice(),normals:normal.array.slice()}
}

test('photo playback interpolates local joints on the shortest arc and leaves the world pose alone',()=>{
  const {root,update,record,seek,clearHistory}=createRider()
  const p={speed:26,board:true,carve:.96,steer:1,tuck:1}
  assert.equal(seek(p,21),false)
  update(p,1/60,21)
  record(21)
  const a=snapshot(root)
  update({...p,carve:-.9,steer:-1},.05,21.05)
  // Equivalent rotations can be stored with opposite quaternion signs.
  const q=root.getObjectByName('helmet').quaternion
  q.set(-q.x,-q.y,-q.z,-q.w)
  record(21.05)
  const b=snapshot(root)
  root.position.set(8,513,-820)
  root.rotation.set(.25,-.9,.12,'YXZ')
  const position=root.position.clone(),rotation=root.quaternion.clone()
  for(const u of [.91,.23,.5]){
    assert.equal(seek(p,21+.05*u),true)
    const {joints}=snapshot(root)
    for(const [name,part] of Object.entries(joints)){
      const x=a.joints[name],y=b.joints[name]
      assert.ok(part.position.distanceTo(x.position.clone().lerp(y.position,u))<1e-12)
      assert.ok(part.scale.distanceTo(x.scale.clone().lerp(y.scale,u))<1e-12)
      assert.ok(part.rotation.angleTo(x.rotation.clone().slerp(y.rotation,u))<1e-6)
    }
    assert.ok(root.position.equals(position)&&root.quaternion.equals(rotation))
  }
  seek(p,20)
  assert.deepEqual(snapshot(root),a)
  seek(p,22)
  assert.deepEqual(snapshot(root),b)
  clearHistory()
  assert.equal(seek(p,21),false)
  assert.deepEqual(snapshot(root),b)
})

test('arbitrary seeks across eight seconds restore folds and leave the next live frame untouched',()=>{
  const rider=createRider(),control=createRider()
  for(const board of [false,true]){
    rider.clearHistory()
    const {p,step}=createRun({height:(x,s)=>-.21*s,center:()=>0,width:()=>95,gates:[],length:500})
    Object.assign(p,{speed:19,idle:false,board})
    const frames=[]
    for(let i=0;i<=1080;i++){
      const t=80+i/120
      if(i)step(1/120,{turn:Math.sin(i*.03),tuck:i<700,jump:i===320,brake:i>1030})
      rider.update(p,1/120,t)
      control.update(p,1/120,t)
      rider.record(t)
      if([120,255,351,408,789,1080].includes(i))frames.push({t,p:{...p},pose:snapshot(rider.root)})
    }
    for(const i of [4,0,2,1,3,0,5]){
      const frame=frames[i]
      rider.seek(frame.p,frame.t)
      assert.deepEqual(snapshot(rider.root),frame.pose)
    }
    step(1/120,{turn:1})
    for(const item of [rider,control])item.update(p,1/120,89+1/120)
    assert.deepEqual(snapshot(rider.root),snapshot(control.root))
  }
})

test('a saved snowboard extension cannot shift the bindings on the next live edge',()=>{
  const rider=createRider(),control=createRider()
  const deck=rider.root.getObjectByName('snowboard')
  const run={speed:30,board:true,carve:.61,steer:.74,air:0,flight:0,load:1}
  const grab={...run,air:2.5,flight:.63,load:0,fold:1,grab:1,tweak:1}
  for(let i=0;i<=30;i++){
    const pose=i===0?grab:run
    for(const actor of [rider,control])actor.update(pose,1/60,i/60)
    rider.record(i/60)
  }
  rider.seek(grab,0)
  assert.ok(deck.position.x>.14&&deck.position.z>.06)
  for(const actor of [rider,control])actor.update(run,1/60,31/60)
  assert.equal(deck.position.x,0)
  assert.equal(deck.position.z,0)
  assert.deepEqual(snapshot(rider.root),snapshot(control.root))
})

test('a helmet shot recovers the original gloves and recomputes window light at the cursor',()=>{
  const scene=new Scene(),owner=new MeshBasicMaterial()
  const world={height:()=>0,length:140}
  lamplight(scene,world,owner)(3,20,6,6,.4)
  const {root,update,record,seek}=createRider(scene.userData.lamplight)
  const rig=cameraRig(new PerspectiveCamera(),world,root)
  const {p}=createRun({...world,center:()=>0,width:()=>25,gates:[]})
  Object.assign(p,{idle:false,weather:3,x:2,s:18,speed:16})
  const jacket=root.getObjectByName('jacket'),shader={fragmentShader:'',uniforms:{}}
  jacket.material.onBeforeCompile(shader)
  const {spill,moonlit}=shader.uniforms
  rig.reset(p)
  update(p,1/60,3)
  record(3)
  const before=snapshot(root)
  rig.update(p,2,1,3,1/60,1440,860)
  assert.ok(!root.getObjectByName('glove-left').position.equals(before.joints['glove-left'].position))
  rig.reveal()
  seek({...p,x:4,s:22},3)
  assert.ok(moonlit.value&&spill.value.x<0&&spill.value.z>0)
  seek({...p,weather:0},3)
  assert.ok(!moonlit.value)
  seek(p,3)
  assert.ok(moonlit.value&&spill.value.x>0&&spill.value.z<0)
  assert.deepEqual(snapshot(root),before)
  owner.dispose()
})
