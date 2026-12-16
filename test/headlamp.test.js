import test from 'node:test'
import assert from 'node:assert/strict'
import {Group,Scene,Vector3} from 'three'
import {aimBeam,beamHaze,createBeam} from '../src/headlamp.js'
import {createRider,placeRider} from '../src/rider.js'
import {createRival} from '../src/rival.js'
import {motionClock} from '../src/motion.js'
import {course,createRun} from '../src/world.js'
import {createReplay} from '../src/replay.js'

const slope={height:(x,s)=>-.31*s}
function pose(){
  return {x:0,y:0,s:0,air:0,speed:10,yaw:0,carve:0,turn:0,sink:0,weather:3}
}

test('the same helmet and beam switch on and off when a new run changes the sky',()=>{
  const rider=createRider(),lamp=rider.root.getObjectByName('headlamp')
  const beam=createBeam(),haze=beamHaze(beam)
  assert.equal(haze.visible,false)
  for(const weather of [0,3,2,3,1,0]){
    const p={...pose(),weather}
    rider.clearHistory()
    rider.update(p,0,0)
    aimBeam(beam,lamp,slope,p)
    assert.equal(lamp.visible,weather===3)
    assert.equal(haze.visible,weather===3)
    assert.equal(beam.lampAxis.value.w>0,weather===3)
  }
})

test('the beam leaves the moving fixture and meets a more distant patch at speed',()=>{
  const beam=createBeam(),p=pose()
  const helmet=new Group(),lamp=new Group()
  helmet.position.set(0,1.6,0)
  helmet.add(lamp)
  lamp.position.set(0,.18,-.205)
  const origin=beam.lampOrigin.value,axis=beam.lampAxis.value
  let previous=0
  for(const speed of [0,10,20,30,35]){
    p.speed=speed
    helmet.position.y=1.6-.009*speed
    aimBeam(beam,lamp,slope,p)
    assert.deepEqual(origin,lamp.getWorldPosition(new Vector3()))
    assert.ok(Math.abs(Math.hypot(axis.x,axis.y,axis.z)-1)<1e-9)
    const t=(.31*origin.z-origin.y)/(axis.y-.31*axis.z)
    const distance=-t*axis.z
    assert.ok(distance>6&&distance<16&&distance>previous)
    previous=distance
  }
  for(const weather of [1,0,2]){
    aimBeam(beam,lamp,slope,{...p,weather})
    assert.equal(axis.w,0)
  }
})

test('the beam leads an edged turn and aims down to the snow on a jump',()=>{
  const beam=createBeam(),axis=beam.lampAxis.value,p=pose()
  const lamp=new Group()
  lamp.position.y=1.5
  for(const side of [-1,1]){
    p.carve=side
    p.turn=side
    aimBeam(beam,lamp,slope,p)
    assert.ok(side*axis.x>.05&&side*axis.x<.25)
  }
  const ground=axis.y
  p.y=p.air=3
  lamp.position.y+=p.air
  aimBeam(beam,lamp,slope,p)
  assert.ok(axis.y<ground-.09)
})

test('the reflector follows both rotations on a bank, including the gaze of a tucked skier',()=>{
  const w=course(1),rider=createRider(),{root}=rider,lamp=root.getObjectByName('headlamp')
  const beam=createBeam(),p={...pose(),s:134,boardYaw:.22,yaw:.17,turn:.45,carve:.42,
    speed:23,air:2,jump:1.2,flight:.5}
  p.y=w.height(p.x,p.s)+p.air
  const facing=new Vector3(0,0,-1),direction=new Vector3()
  for(const board of [true,false]){
    for(const spin of [0,-Math.PI/2,Math.PI]){
      for(const flip of [0,.5*Math.PI,Math.PI,1.5*Math.PI,2*Math.PI]){
        Object.assign(p,{board,spin,flip,fold:1,grab:.9})
        placeRider(root,w.height,p)
        rider.clearHistory()
        rider.update(p,0,0)
        aimBeam(beam,lamp,w,p,root)
        const axis=beam.lampAxis.value
        direction.set(axis.x,axis.y,axis.z)
        facing.set(0,0,-1).transformDirection(lamp.matrixWorld)
        assert.ok(Math.abs(direction.length()-1)<1e-8)
        assert.ok(direction.dot(facing)>.75)
        assert.deepEqual(beam.lampOrigin.value,lamp.getWorldPosition(new Vector3()))
      }
    }
  }
})

test('a combined trick sweeps the beam about the same tilted axis as the skis',()=>{
  const world=course(1),root=new Group(),lamp=new Group(),beam=createBeam()
  const p={...pose(),boardYaw:.38,yaw:.41,turn:.49,carve:.32,s:618,air:3,speed:32}
  p.y=world.height(p.x,p.s)+p.air
  lamp.position.set(p.x,p.y+1.3,-p.s)
  const axis=()=>new Vector3().copy(beam.lampAxis.value)
  placeRider(root,world.height,p)
  aimBeam(beam,lamp,world,p,root)
  const local=axis().applyQuaternion(root.quaternion.clone().invert())
  for(const sign of [-1,1])for(const flip of [.9,2.67,4.91]){
    const trick={...p,flip,spin:sign*3.9,cork:sign,fold:1}
    placeRider(root,world.height,trick)
    lamp.quaternion.copy(root.quaternion)
    aimBeam(beam,lamp,world,trick,root)
    const glass=new Vector3(0,0,-1).transformDirection(lamp.matrixWorld)
    const expected=local.clone().applyQuaternion(root.quaternion).lerp(glass,.58).normalize()
    assert.ok(axis().distanceTo(expected)<1e-8)
  }
})

test('the two skiers light each other, with an independent beam on a seek, leave and restart',()=>{
  const scene=new Scene(),world=course(0),player=createRun(world)
  const beam=scene.userData.beam=createBeam()
  const rider=createRider(null,null,null,{beam})
  const rival=createRival(scene,world),clock=motionClock(player,rival.race)
  const opponent=scene.getObjectByName('rival'),lamp=opponent.getObjectByName('headlamp')
  function jacket(root){
    const shader={uniforms:{},vertexShader:'',fragmentShader:'#include <opaque_fragment>'}
    root.getObjectByName('jacket').material.onBeforeCompile(shader)
    return shader.uniforms
  }
  assert.equal(jacket(rider.root).lampAxis,beam.rivalAxis)
  assert.equal(jacket(opponent).lampAxis,beam.lampAxis)
  const haze=scene.getObjectByName('Light in the snow')
  assert.ok(!haze.visible)
  Object.assign(player.p,{speed:4,idle:false,weather:3})
  const shots=new Map()
  let checked=0,look
  const sample=()=>[...beam.rivalOrigin.value.toArray(),...beam.rivalAxis.value.toArray()]
  for(let i=1;i<=360;i++){
    const p=clock.advance(1/30,{tuck:true,assist:true})
    rival.update(p,1/30,i/30)
    assert.ok(haze.visible)
    assert.equal(beam.lampAxis.value.w,0)
    assert.deepEqual(beam.rivalOrigin.value,lamp.getWorldPosition(new Vector3()))
    if(Math.abs(rival.pose.glance)>.82){
      const glass=new Vector3(0,0,-1).transformDirection(lamp.matrixWorld)
      assert.ok(glass.dot(beam.rivalAxis.value)>.99)
      checked++
      if(i>120)look=i
    }
    if(i===look||(i%30===0&&i>=120))shots.set(i,{pose:{...p},expected:sample()})
  }
  assert.ok(checked>8&&look)
  for(const i of [300,120,look,330,270,150]){
    const {pose,expected}=shots.get(i)
    rival.seek(pose,i/30)
    assert.deepEqual(sample(),expected)
  }
  rival.update(player.p,0,12)
  assert.deepEqual(sample(),shots.get(360).expected)
  rival.seek({...player.p,s:player.p.s+500},12)
  assert.ok(!haze.visible)
  rival.seek(player.p,12)
  assert.ok(haze.visible)
  rival.reset()
  assert.ok(!haze.visible)
  rival.update({...player.p,s:0,weather:0},1/30,13)
  assert.ok(!haze.visible)
  rival.dispose()
  assert.equal(scene.children.length,0)
})

test('replaying the same pose restores the beam without accumulating drift',()=>{
  const w=course(1),run=createRun(w),p=run.p,beam=createBeam()
  const replay=createReplay(),lamp=new Group()
  function sample(p){
    lamp.position.set(p.x,p.y-p.sink+1.5,-p.s)
    aimBeam(beam,lamp,w,p)
    return [...beam.lampOrigin.value.toArray(),...beam.lampAxis.value.toArray()]
  }
  Object.assign(p,{idle:false,speed:16,weather:3})
  const recorded=[]
  for(let i=0;i<240;i++){
    for(let j=0;j<4;j++)run.step(1/120,{turn:Math.sin(p.time*2),tuck:true,jump:i===73})
    replay.record(p.time,p,1,0)
    recorded.push([p.time,sample(p)])
  }
  for(const [time,expected] of recorded.reverse()){
    assert.deepEqual(sample(replay.sample(time)),expected)
  }
})
