import test from 'node:test'
import assert from 'node:assert/strict'
import {course,createRun} from '../src/world.js'
import {controls} from '../src/controls.js'
import {motionClock} from '../src/motion.js'
import {turnLine} from '../src/turnline.js'
import {BACKFLIP} from '../src/stunts.js'
import {firstJump,gateGuide} from '../src/guide.js'

const dt=1/120
const lane={center:()=>0,width:()=>22,height:(x,s)=>-.18*s,length:140,
  gates:[{x:5,s:34,r:2}]}
function start(world,board=false,speed=20){
  const run=createRun(world)
  Object.assign(run.p,{speed,board,idle:false})
  return run
}

test('the map predicts releasing a loaded edge without steering the live rider',()=>{
  for(const board of [false,true])for(const assist of [false,true]){
    const run=start(lane,board),{p}=run,forecast=gateGuide(lane)
    const right=Object.freeze({turn:1,tuck:true,assist})
    const release={...right,turn:0}
    assert.equal(forecast(p,release).crossing,0)
    for(let i=0;i<36;i++)run.step(dt,right)
    const snapshot={...p}
    const {gate,crossing,line}=forecast(p,right)
    assert.deepEqual(p,snapshot)
    assert.ok(Math.abs(crossing-gate.x)<gate.r)
    assert.deepEqual(line.at(-1),{s:gate.s,x:crossing})
    assert.ok(line.every((point,i)=>point.s>(i?line[i-1].s:p.s)))
    // Let go at the indicated instant. The crossing occurs between ticks.
    let x,s
    for(let i=0;!p.passed&&i<260;i++){
      x=p.x;s=p.s
      run.step(dt,release)
    }
    assert.equal(p.hits,1)
    assert.equal(crossing,x+(p.x-x)*(gate.s-s)/(p.s-s))
    assert.equal(forecast(p,release),undefined)
  }
})

test('coasting reuses the line, while braking, leaving the piste or jumping invalidates it',()=>{
  const run=start(lane),{p}=run,forecast=gateGuide(lane)
  const input={turn:0,tuck:true,assist:true}
  const initial=forecast(p,input)
  run.step(dt,input)
  assert.equal(forecast(p,input),initial)
  const braking=forecast(p,{...input,brake:true})
  assert.equal(braking.crossing,null)
  assert.ok(braking.line.at(-1).s<lane.gates[0].s)
  assert.equal(forecast({...p,x:23},input),undefined)
  assert.equal(forecast({...p,hit:1},input),undefined)
  assert.equal(forecast({...p,speed:0},input),undefined)
  assert.equal(forecast(p,input).crossing,0)
  run.step(dt,{...input,jump:true})
  assert.ok(p.flight>0)
  assert.equal(forecast(p,input),undefined)
})

test('the projection stops before roadside scenery and resets after a recovery',()=>{
  const run=start(lane,false,38),{p}=run,forecast=gateGuide(lane)
  p.yaw=1.2
  const input={assist:false,turn:1}
  const drift=forecast(p,input)
  assert.equal(drift.crossing,null)
  assert.ok(drift.line.length>0)
  assert.ok(drift.line.every(q=>Math.abs(q.x)<=lane.width(q.s)))
  run.recover()
  const reset=forecast(p,input)
  assert.notEqual(reset,drift)
  assert.ok(reset.line.every(q=>q.x===0))
})

test('a predicted crest on Icefall keeps its crossing while the skier is in flight',()=>{
  const world=course(1),run=start(world,false,4),forecast=gateGuide(world)
  const {p}=run,input={assist:true,tuck:true,turn:0}
  const gate=world.gates[1]
  let estimate,x,s
  for(let i=0;p.s<gate.s&&i<1500;i++){
    if(i%4===0&&p.passed===1){
      const guide=forecast(p,input)
      if(p.flight>.1)estimate=guide
    }
    x=p.x;s=p.s
    run.step(dt,input)
  }
  assert.ok(p.flight>.1&&p.s>=gate.s)
  assert.equal(estimate.crossing,x+(p.x-x)*(gate.s-s)/(p.s-s))
})

test('Icefall warns before the two flights into gate 11 and marks only the airborne segments',()=>{
  const world=course(1),gate=world.gates[10],input={assist:true,tuck:true,turn:0}
  for(const board of [false,true]){
    const run=start(world,board,4),{p}=run,forecast=gateGuide(world)
    let first,x,s
    const takeoffs=[],touchdowns=[]
    for(let tick=0;p.s<gate.s&&tick<6000;tick++){
      if(tick%2===0&&p.passed===10&&!first){
        const guide=forecast(p,input)
        if(guide?.crossing!=null)first=guide
      }
      const airborne=p.flight>0
      x=p.x;s=p.s
      run.step(dt,input)
      if(!first)continue
      if(!airborne&&p.flight)takeoffs.push(s)
      if(airborne&&!p.flight)touchdowns.push(p.s)
    }
    const {line,crossing,time}=first
    assert.ok(p.gateAt-time>2.75&&p.gateAt-time<=3.01)
    assert.ok(crossing<gate.x-gate.r)
    assert.equal(crossing,x+(p.x-x)*(gate.s-s)/(p.s-s))
    assert.equal(takeoffs.length,2)
    assert.equal(touchdowns.length,1)
    assert.ok(line.every((point,i)=>i===0||point.s>line[i-1].s))
    assert.deepEqual(line.filter((a,i)=>!a.air&&line[i+1]?.air).map(a=>a.s),takeoffs)
    assert.deepEqual(line.filter((a,i)=>a.air&&line[i+1]&&!line[i+1].air).map(a=>a.s),touchdowns)
    assert.equal(line.at(-1).air,true)
  }
})

test('crossing a gate in the air keeps a preview and changing controls forecasts the actual landing',()=>{
  const world=course(1),run=start(world,false,4),{p}=run,forecast=gateGuide(world)
  const cruise={assist:true,tuck:true,turn:0}
  while(p.passed<2&&p.time<20){
    forecast(p,cruise)
    for(let j=0;j<4;j++)run.step(dt,cruise)
  }
  assert.ok(p.flight>0)
  assert.equal(forecast(p,cruise).line[0].air,true)
  const edge={...cruise,turn:-1,tuck:false,back:true}
  for(let j=0;j<4;j++)run.step(dt,edge)
  const state={...p},guide=forecast(p,edge)
  assert.deepEqual(p,state)
  assert.equal(guide.gate,world.gates[2])
  assert.equal(guide.line[0].air,true)
  const landing=guide.line.find((a,i)=>a.air&&guide.line[i+1]&&!guide.line[i+1].air)
  assert.ok(landing)
  while(p.flight&&p.time<22)run.step(dt,{...edge,turn:0})
  assert.equal(p.x,landing.x)
  assert.equal(p.s,landing.s)
})

test('a guide switched on in mid-air waits for a real ground sample',()=>{
  const world=course(1),run=start(world,false,4),{p}=run,forecast=gateGuide(world)
  const input={assist:true,tuck:true,turn:0}
  while(!p.flight&&p.time<20)run.step(dt,input)
  assert.ok(p.flight>0)
  assert.equal(forecast(p,input),undefined)
  while(p.flight&&p.time<22)run.step(dt,input)
  assert.ok(forecast(p,input).line.length)
})

test('a progressive steering key held through the first crest preserves the preview across both flights',()=>{
  const world=course(1),gate=world.gates[10],line=turnLine(world,gate)
  for(const board of [false,true])for(const hz of [30,60,144]){
    const run=start(world,board,4),{p}=run,forecast=gateGuide(world)
    const motion=motionClock(run),keys=controls()
    keys.down('KeyW')
    let steering=false,released=false,first=false,second=false,expected
    while(p.s<gate.s&&p.time<50){
      if(!steering&&p.s>=gate.s-line.lead){
        steering=true
        keys.down('KeyD')
      }
      if(steering&&!released&&p.flight>.16){
        released=true
        keys.up('KeyD')
      }
      const input=keys.sample(true,{turn:0})
      motion.advance(1/hz,input)
      if(p.s<gate.s-105||p.s>=gate.s)continue
      const guide=forecast(p,input)
      if(!p.flight)continue
      assert.ok(guide?.crossing!=null)
      assert.ok(Math.abs(guide.crossing-gate.x)<gate.r)
      if(!released)first=true
      else{
        expected??=guide.crossing
        assert.ok(Math.abs(guide.crossing-expected)<1e-7)
        if(p.s>gate.s-9)second=true
      }
    }
    assert.ok(first&&second&&p.passed===11)
    assert.equal(p.miss,0)
  }
})

test('an early correction can turn a miss into a hit and an airborne reversal updates the release point',()=>{
  const world=course(1),gate=world.gates[10],run=start(world,false,4),{p}=run
  const forecast=gateGuide(world),cruise={assist:true,tuck:true,turn:0}
  for(let i=0;i<37*120;i++)run.step(dt,cruise)
  function advance(seconds,turn){
    const input={...cruise,turn}
    let guide
    for(let j=0;j<Math.round(seconds*60);j++){
      run.step(dt,input);run.step(dt,input)
      guide=forecast(p,input)
    }
    return guide
  }
  const miss=advance(.97,0)
  assert.ok(miss.crossing<gate.x-gate.r)
  const aimed=advance(.22,1)
  assert.ok(Math.abs(aimed.crossing-gate.x)<gate.r)
  const flying=advance(.77,0)
  assert.ok(p.flight>0)
  assert.equal(flying.crossing,aimed.crossing)
  const reversed=advance(.20,-1)
  assert.ok(p.flight>0&&reversed.line[0].air)
  assert.notEqual(reversed.crossing,flying.crossing)
  let x,s
  while(p.s<gate.s&&p.time<43){
    x=p.x;s=p.s
    run.step(dt,cruise)
  }
  assert.equal(reversed.crossing,x+(p.x-x)*(gate.s-s)/(p.s-s))
  assert.equal(p.miss,0)
})

test('the first jump cue gives time to respond and stops on takeoff or braking',()=>{
  const glide={tuck:true,assist:true}
  for(const index of [0,1])for(const board of [false,true]){
    const world=course(index),run=start(world,board,4),{p}=run
    let approach=0,launch=0,last=1
    const meter={}
    while(p.s<world.takeoff.first&&p.time<14){
      const cue=firstJump(world,p,meter)
      if(cue){
        assert.ok(meter.target>0&&meter.target<1)
        assert.ok(meter.left<=last&&meter.left>=0)
        assert.equal(meter.left<=meter.target,cue==='launch')
        last=meter.left
      }
      if(cue==='approach')approach++
      if(cue==='launch'){
        launch++
        for(const key of ['flight','brake','steer','tricksLanded'])
          assert.equal(firstJump(world,{...p,[key]:1}),undefined)
      }
      run.step(dt,glide)
    }
    assert.ok(approach*dt>.65&&approach*dt<1.1)
    assert.ok(launch*dt>.4&&launch*dt<.65)
    assert.equal(firstJump(world,p),undefined)
  }
})

test('two thumbs can follow the first takeoff and landing windows without lifting',()=>{
  const pad={turn:0},hz=60
  for(const index of [0,1])for(const board of [false,true]){
    const world=course(index),run=start(world,board,4),{p}=run
    const input=controls(),clock=motionClock(run)
    input.press(1,'steer',0)
    input.press(2,'KeyW')
    let jumped=false,braced=false
    while(!p.tricksLanded&&p.time<15){
      if(firstJump(world,p)==='launch'&&!jumped)jumped=input.slide(2,'KeyX')
      if(p.absorbCue==='press'&&!braced)braced=input.slide(2,'KeyW')
      clock.advance(1/hz,input.sample(true,pad))
    }
    assert.ok(jumped&&braced&&input.held('KeyW'))
    assert.equal(input.turn,0)
    assert.equal(p.tricksLanded,1)
    assert.equal(p.lastTrick,700)
  }
})

test('the map updates on both loading and cancelling a takeoff within one tick',()=>{
  const glide={tuck:true,assist:true}
  for(const index of [0,1])for(const cancel of [false,true]){
    const world=course(index),run=start(world,false,4),{p}=run,forecast=gateGuide(world)
    while(p.s<152&&p.time<15)run.step(dt,glide)
    const gate=world.gates[p.passed],before=forecast(p,glide)
    run.step(dt,{...glide,tricks:BACKFLIP})
    const loaded=forecast(p,glide)
    assert.ok(p.pendingTricks&&loaded.launch<before.launch)
    if(cancel)run.clearJumpBuffer()
    const estimate=forecast(p,glide)
    assert.equal(estimate.crossing,cancel?before.crossing:loaded.crossing)
    let x,s
    while(p.s<gate.s&&p.time<15){
      x=p.x;s=p.s
      run.step(dt,glide)
    }
    assert.equal(estimate.crossing,x+(p.x-x)*(gate.s-s)/(p.s-s))
  }
})

test('a tap between samples revises the projected line even with the axis back at zero',()=>{
  const run=start(lane),{p}=run,forecast=gateGuide(lane)
  const coast={turn:0,tuck:true,assist:true}
  assert.equal(forecast(p,coast).crossing,0)
  run.step(dt,{...coast,turn:.41})
  run.step(dt,coast)
  const updated=forecast(p,{...coast,turnTap:{axis:1,duration:dt,progressive:true}})
  assert.ok(updated.crossing>.05)
  assert.equal(updated.crossing,gateGuide(lane)(p,coast).crossing)
})

test('sprint pressure invalidates the coasting projection before the next tick',()=>{
  const run=start(lane),{p}=run,forecast=gateGuide(lane)
  const input={turn:0,tuck:true},fast={...input,sprint:true}
  const line=forecast(p,input),sprinting=forecast(p,fast)
  assert.ok(sprinting.line[0].s>line.line[0].s)
  assert.equal(forecast(p,fast),sprinting)
  assert.deepEqual(forecast(p,input).line,line.line)
  for(let i=0;i<12;i++)run.step(dt,fast)
  assert.equal(sprinting.line[0].s,p.s)
})
