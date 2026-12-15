import test from 'node:test'
import assert from 'node:assert/strict'
import {Group,Vector3} from 'three'
import {aimBeam,beamHaze,createBeam} from '../src/headlamp.js'
import {createRider} from '../src/rider.js'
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

test('replaying the same pose restores the beam without accumulating drift',()=>{
  const w=course(3),run=createRun(w),p=run.p,beam=createBeam()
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
