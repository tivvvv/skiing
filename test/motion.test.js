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
    const run=createRun(course(0)),clock=motionClock(run)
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

test('assisted keys retain full pivot, emergency braking and sustained steering',()=>{
  const run=createRun(course(0)),clock=motionClock(run),keys=controls()
  let turn
  run.step=(dt,input)=>{turn=input.turn}
  function sample(ticks=1){
    const input=Object.freeze(keys.sample(true,{turn:0}))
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

test('holding B relieves pressure on a powder bank without turning or releasing the brake',()=>{
  const world=course(1),run=createRun(world),clock=motionClock(run),keys=controls(),{p}=run
  const x=world.width(0)+5
  Object.assign(p,{idle:false,x,y:world.height(x,0),yaw:-.95,boardYaw:-.95})
  function glide(seconds){
    for(let i=0;i<Math.round(seconds*60);i++)clock.advance(1/60,keys.sample(true,{turn:0}))
  }
  keys.down('KeyS');glide(2)
  const {s,sink,yaw}=p
  assert.ok(p.speed===0&&sink>.45)
  keys.down('KeyB');glide(1.5)
  assert.ok(p.sink<sink*.71)
  assert.equal(p.yaw,yaw)
  assert.equal(p.s,s)
  assert.equal(p.carveMetres,0)
  keys.up('KeyB');glide(2)
  assert.ok(Math.abs(p.sink-sink)<.001)
  keys.up('KeyS');keys.down('KeyW');glide(4)
  assert.ok(p.s>s+5&&p.speed>4)
  assert.equal(p.recoveries,0)
})

test('assisted keys link opposite edges without washing out the tail',()=>{
  // Isolate the edge changes from the winding centre line and natural jumps.
  const world={center:()=>0,height:(x,s)=>-.27*s,width:()=>22,gates:[],length:1500}
  const ticks=Math.round(1.36*120)
  for(const board of [false,true]){
    const run=createRun(world),clock=motionClock(run),keys=controls(),{p}=run
    Object.assign(p,{board,idle:false,speed:18,x:-7})
    keys.down('KeyW')
    const read=()=>keys.sample(true,{turn:0})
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
    assert.ok(offset<world.width(0)&&p.recoveries===0)
  }
})

test('assisted key response follows physical ticks across display rates',()=>{
  function ride(hz){
    const run=createRun(course(0)),clock=motionClock(run)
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

function steeringSamples(){
  const run=createRun(course(0)),clock=motionClock(run),keys=controls(),samples=[]
  Object.assign(run.p,{idle:false,speed:32})
  run.step=(dt,input)=>samples.push(input.turn)
  const advance=seconds=>clock.advance(seconds,Object.freeze(keys.sample(true,{turn:0})))
  return {clock,keys,samples,advance}
}

test('a short press between frames retains its duration and only touches queued simulation ticks',()=>{
  const {keys,samples,advance}=steeringSamples()
  keys.down('KeyD',1000)
  keys.up('KeyD',1025)
  advance(1/20)
  assert.equal(samples.length,6)
  assert.ok(samples[0]>.3&&samples[0]<.5)
  assert.ok(samples[0]>samples[1]&&samples[1]>samples[2]&&samples[2]>0)
  assert.deepEqual(samples.slice(3),[0,0,0])
  keys.press(7,'steer',-.7,1060)
  keys.lift(7,1076)
  keys.lift(7,1077,true)
  advance(1/20)
  assert.deepEqual(samples.slice(6),[-.7,-.7,0,0,0,0])
  keys.press(8,'steer',1,1110)
  keys.lift(8,1130,true)
  advance(1/20)
  assert.ok(samples.slice(12).every(v=>v===0))
})

test('a reversal held for less than one tick survives every intervening render exactly once',()=>{
  for(const hz of [240,360,480]){
    const {keys,samples,advance}=steeringSamples()
    keys.down('ArrowLeft')
    advance(1/120)
    keys.up('ArrowLeft')
    keys.down('ArrowRight')
    for(let i=1;i<hz/120;i++)advance(1/hz)
    keys.up('ArrowRight')
    advance(1/120)
    advance(1/120)
    assert.equal(samples.length,3)
    assert.ok(samples[0]<0&&samples[1]>0&&samples[2]===0)
  }
})

test('a cancelled touch, opposing keys, pause and restart clear a pending edge',()=>{
  for(const cancel of ['touch','opposite','pause','reset']){
    const {clock,keys,samples,advance}=steeringSamples()
    if(cancel==='touch')keys.press(3,'steer',1)
    else keys.down('KeyD')
    advance(1/240)
    if(cancel==='opposite')keys.down('KeyA')
    else if(cancel==='touch')keys.lift(3,21,true)
    else{keys.up('KeyD');clock[cancel]()}
    advance(1/60)
    assert.deepEqual(samples,[0,0])
  }
})

test('a fast carve changes edges promptly without exceeding the lateral grip limit',()=>{
  for(const board of [false,true])for(const side of [-1,1]){
    const run=createRun({center:()=>0,height:(x,s)=>-.27*s,width:()=>22,gates:[],length:1500})
    const clock=motionClock(run),{p}=run
    Object.assign(p,{board,idle:false,speed:38})
    for(let i=0;i<60;i++){
      const yaw=p.yaw
      clock.advance(1/120,{turn:i<30?side:-side,progressiveTurn:true,assist:true,tuck:true})
      assert.ok(120*Math.abs(p.yaw-yaw)*p.speed<(board?17:19)*1.1)
      if(i===6)assert.ok(p.turn*side>.1)
      if(i===29)assert.ok(p.x*side>.24&&p.x*side<.36)
      if(i===41)assert.ok(p.turn*side<0)
      if(i===52)assert.ok(p.carve*side<-.15)
    }
  }
})

test('sprint pressure is interpolated between the previous and current physics ticks',()=>{
  const run=createRun(course()),clock=motionClock(run)
  Object.assign(run.p,{speed:10,idle:false})
  const frame=clock.advance(1.5/120,{sprint:true})
  assert.ok(run.p.sprint>0)
  assert.ok(Math.abs(frame.sprint-run.p.sprint*.5)<1e-10)
})
