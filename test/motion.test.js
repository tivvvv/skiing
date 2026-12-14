import test from 'node:test'
import assert from 'node:assert/strict'
import {controls} from '../src/controls.js'
import {motionClock} from '../src/motion.js'
import {course,createRun} from '../src/world.js'

test('uneven display intervals interpolate the last two poses without moving the simulation',()=>{
  for(const hz of [50,60,90,117,120,144]){
    const run=createRun(course(0)),p=run.p
    const clock=motionClock(run)
    let elapsed=0,ticks=0
    run.step=dt=>{p.s+=dt*30;ticks++}
    p.idle=false
    for(let i=0;i<120;i++){
      const dt=(1+.16*Math.sin(i*2.7))/hz
      elapsed+=dt
      const frame=clock.advance(dt,{})
      assert.ok(Math.abs(frame.s-30*Math.max(0,elapsed-1/120))<1e-8)
      assert.ok(Math.abs(p.s-ticks/4)<1e-8)
    }
  }
})

test('a short jump between physical steps survives once, and reset clears the latch',()=>{
  const run=createRun(course(0)),p=run.p
  const clock=motionClock(run)
  p.speed=10;p.idle=false
  clock.advance(1/240,{jump:true})
  assert.equal(p.time,0)
  clock.advance(1/240,{})
  assert.ok(p.air>0)
  for(let i=0;i<80;i++)clock.advance(1/60,{})
  assert.equal(p.air,0)
  clock.advance(1/500,{jump:true})
  clock.reset()
  clock.advance(1/120,{})
  assert.equal(p.air,0)
})

test('pause, input reset and recovery cancel taps already waiting for touchdown',()=>{
  for(const action of ['continue','pause','reset','recover']){
    const run=createRun({center:()=>0,width:()=>20,height:()=>0,gates:[],length:100})
    const clock=motionClock(run),{p}=run
    Object.assign(p,{idle:false,speed:12})
    clock.advance(1/120,{jump:true})
    for(let i=0;i<105;i++)clock.advance(1/120,{})
    clock.advance(1/240,{jump:true})
    clock.advance(1/240,{})
    assert.ok(p.flight>.85&&p.jump<0)
    if(action==='recover')run.recover()
    else if(action!=='continue')clock[action]()
    for(let i=0;i<12;i++)clock.advance(1/120,{})
    assert.equal(p.flight>0,action==='continue')
  }
})

test('pause preserves progressive steering and sub-tick interpolation, but drops a queued jump',()=>{
  function coast(pause){
    const run=createRun(course(3)),clock=motionClock(run)
    Object.assign(run.p,{idle:false,speed:22})
    const input={turn:1,progressiveTurn:true,assist:true,tuck:true}
    for(let i=0;i<175;i++)clock.advance(1/120,input)
    const frame=clock.advance(1/360,{...input,jump:pause})
    assert.equal(frame.flight,0)
    if(pause){
      clock.pause()
      clock.pause()
    }
    const next={...clock.advance(1/360,input)}
    for(let i=0;i<32;i++)clock.advance(1/120,input)
    return {next,p:run.p}
  }
  assert.deepEqual(coast(true),coast(false))
})

test('recovery, collision and finish skip interpolation across discontinuities',()=>{
  const run=createRun(course(0)),p=run.p
  const clock=motionClock(run)
  p.idle=false;p.speed=4;p.x=80
  const frame=clock.advance(1/120,{})
  assert.equal(frame.x,p.x)
  assert.equal(p.recoveries,1)
  run.step=()=>{p.yaw=-.85;p.hit=1}
  assert.equal(clock.advance(1/120,{}).yaw,-.85)
  run.step=()=>{p.s=2160;p.done=true}
  assert.equal(clock.advance(1/120,{}).s,2160)
})

test('powder keys retain full pivot, emergency braking and sustained steering',()=>{
  const run=createRun(course(3)),clock=motionClock(run),keys=controls()
  let turn
  run.step=(dt,input)=>{turn=input.turn}
  function sample(ticks=1){
    const input=Object.freeze(keys.sample(true,{turn:0},true))
    for(let i=0;i<ticks;i++)clock.advance(1/120,input)
    return turn
  }
  keys.down('KeyD')
  assert.equal(sample(),1)
  run.p.speed=24
  const first=sample()
  assert.ok(first>.25&&first<.6)
  assert.equal(sample(310),1)
  clock.reset()
  assert.equal(sample(),first)
  keys.down('KeyS')
  assert.equal(sample(140),1)
  keys.up('KeyS')
  assert.equal(sample(),first)
  sample(140)
  keys.up('KeyD');keys.down('KeyA')
  assert.equal(sample(),-first)
  keys.up('KeyA')
  assert.equal(sample(),0)
})

test('holding Shift frees the skis after an opening traverse, while a tap keeps the heading',()=>{
  const run=createRun(course(3)),clock=motionClock(run),keys=controls(),{p}=run
  Object.assign(p,{idle:false,speed:4})
  function glide(seconds){
    for(let i=0;i<Math.round(seconds*60);i++)clock.advance(1/60,keys.sample(true,{turn:0},true))
  }
  keys.down('KeyD');glide(1.7)
  keys.down('KeyS');glide(1.2)
  keys.up('KeyD');glide(.5)
  assert.ok(p.speed===0&&p.sink>.5&&p.yaw>1)
  const {s,yaw,carveMetres}=p
  keys.up('KeyS');keys.down('ShiftLeft');glide(.3)
  keys.up('ShiftLeft');glide(.7)
  assert.equal(p.yaw,yaw)
  assert.equal(p.s,s)
  keys.down('ShiftLeft');glide(6)
  assert.ok(p.s>s+5&&p.speed>4&&p.sink<.4)
  assert.equal(p.carveMetres,carveMetres)
  assert.equal(p.recoveries,0)
})

test('assisted powder keys link opposite edges without washing out the tail',()=>{
  const world=course(3),ticks=Math.round(1.36*120)
  for(const board of [false,true]){
    const run=createRun(world),clock=motionClock(run),keys=controls(),{p}=run
    Object.assign(p,{board,idle:false,speed:4})
    keys.down('KeyW')
    const read=()=>keys.sample(true,{turn:0},world.freeride)
    for(let i=0;i<1200;i++)clock.advance(1/120,read())
    let skids=0,offset=0
    for(let j=0;j<12;j++){
      const code=j%2?'KeyA':'KeyD'
      keys.down(code)
      const input=read()
      let onEdge=0
      for(let i=0;i<ticks;i++){
        clock.advance(1/120,input)
        if(p.carving===input.turn)onEdge++
        if(Math.abs(p.slip)>.31)skids++
        offset=Math.max(offset,Math.abs(p.x-world.center(p.s)))
      }
      keys.up(code)
      assert.ok(onEdge>ticks*.65)
    }
    assert.ok(skids<ticks*12*.15)
    assert.ok(offset<40&&p.recoveries===0)
  }
})

test('powder key response follows physical ticks across display rates',()=>{
  function ride(hz){
    const run=createRun(course(3)),clock=motionClock(run)
    Object.assign(run.p,{idle:false,speed:24})
    // Key changes fall midway between ticks, away from rounding at the boundary.
    clock.advance(1/240,{})
    for(const turn of [1,-1,1]){
      const input={turn,assist:true,progressiveTurn:true}
      for(let i=0;i<hz;i++)clock.advance(1/hz,input)
    }
    return run.p
  }
  const reference=ride(120)
  for(const hz of [20,30,50,60,90,117,144,240])assert.deepEqual(ride(hz),reference)
})
