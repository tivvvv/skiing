import test from 'node:test'
import assert from 'node:assert/strict'
import {controls} from '../src/controls.js'
import {motionClock} from '../src/motion.js'
import {createReplay} from '../src/replay.js'
import {BACKFLIP,GRAB,RIGHT_SPIN} from '../src/stunts.js'
import {course,createRun} from '../src/world.js'

const dt=1/120
const flat={height:()=>0,center:()=>0,width:()=>25,gates:[],length:800}
function jump(board=false,tricks=BACKFLIP){
  const run=createRun(flat)
  Object.assign(run.p,{idle:false,speed:20,board})
  run.step(dt,{tuck:true,tricks})
  return run
}
function coast(run,steps,tuck=false){
  for(let i=0;i<steps;i++)run.step(dt,{tuck})
}
function descend(run,input){
  for(let i=0;i<240&&run.p.flight;i++)run.step(dt,input)
  assert.equal(run.p.flight,0)
  return run.p
}

test('an active landing keeps the trajectory, reduces the strike and drives off both boards',()=>{
  for(const board of [true,false]){
    const timed=jump(board),held=jump(board)
    coast(timed,80)
    coast(held,80,true)
    assert.equal(timed.p.absorbCue,'press')
    assert.equal(held.p.absorbCue,'release')
    coast(timed,10,true)
    coast(held,10,true)
    assert.equal(timed.p.absorbCue,'set')
    assert.equal(timed.p.trickScore,0)
    assert.ok(timed.p.absorb>0&&timed.p.absorb<=.42)
    const p=descend(timed,{tuck:true}),q=descend(held,{tuck:true})
    for(const key of ['time','s','y','x','maxAir'])assert.equal(p[key],q[key])
    assert.equal(p.lastTrick,700)
    assert.equal(q.lastTrick,600)
    assert.match(p.trickResult,/缓冲稳落/)
    assert.equal(p.absorbCue,'')
    assert.ok(p.speed>q.speed&&p.load<q.load&&p.impact<q.impact)
    coast(timed,13,true)
    assert.ok(p.absorb>.99&&!p.rebound)
    coast(timed,30,true)
    assert.ok(!p.absorb&&p.rebound>.99)
    coast(timed,42,true)
    coast(held,85,true)
    assert.ok(!p.absorb&&!p.rebound&&!p.absorbed)
    assert.ok(p.speed>q.speed+.5)
  }
})

test('an early tuck, a chattering trigger or continuous acceleration never earns the bonus',()=>{
  for(const [on,off] of [[0,40],[82,4],[87,0]]){
    const run=jump()
    coast(run,on,true)
    coast(run,off)
    const p=descend(run,{tuck:true})
    assert.equal(p.absorbed,false)
    assert.equal(p.trickScore,600)
  }
})

test('braking, leaning back, steering out of line and recovery cancel a loaded landing',()=>{
  for(const input of [{brake:true},{back:true},{turn:1},{reset:true}]){
    const run=jump(),{p}=run
    coast(run,79)
    coast(run,3,true)
    assert.equal(p.absorbCue,'set')
    if(input.reset)run.recover()
    else descend(run,input)
    assert.equal(p.absorbCue,'')
    assert.ok(!p.absorb&&!p.absorbed&&!p.rebound)
    assert.ok(p.lastTrick<700)
  }
})

test('sub-frame accelerator taps survive once and never leak out of pause',()=>{
  for(const mode of ['keyboard','touch','trigger','pause']){
    const run=jump(),input=controls(),clock=motionClock(run)
    const pad={turn:0,back:false,brake:false,tuck:mode==='trigger'}
    coast(run,89)
    if(mode==='keyboard'||mode==='pause'){
      input.down('KeyW')
      input.up('KeyW')
    }else if(mode==='touch'){
      input.press(3,'KeyW')
      input.lift(3)
    }
    clock.advance(dt/2,input.sample(true,pad))
    if(mode==='pause')clock.pause()
    pad.tuck=false
    clock.advance(dt/2,input.sample(true,pad))
    assert.equal(run.p.absorbCue,mode==='pause'?'press':'set')
    assert.equal(input.sample(true,pad).pressTuck,undefined)
    assert.equal(descend(run,{}).lastTrick,mode==='pause'?600:700)
  }
})

test('the first crest allows two separate reactions even while extensions are on offer',()=>{
  for(const route of [0,1])for(const board of [false,true])for(const hz of [24,60,144]){
    const run=createRun(course(route)),clock=motionClock(run),{p}=run
    Object.assign(p,{idle:false,speed:4,board})
    let launch=false,off,on,tuck=true
    while(p.time<14&&!p.tricksLanded){
      const input={assist:true,tuck}
      if(!launch&&p.s>=(route?163.5:164.5)){
        launch=true
        input.tricks=BACKFLIP|RIGHT_SPIN|GRAB
      }
      if(p.absorbCue==='release')off??=p.time+.25
      if(p.absorbCue==='press')on??=p.time+.25
      if(p.time>=off)input.tuck=tuck=p.time>=on
      clock.advance(1/hz,input)
    }
    assert.equal(p.lastTrick,2020)
  }
})

test('a second takeoff clears the drive while recorded pressure remains seekable',()=>{
  const run=jump(),replay=createReplay(),{p}=run
  coast(run,90)
  descend(run,{tuck:true})
  for(let i=0;i<=45;i++){
    replay.record(p.time,p,1,p.time)
    coast(run,1,true)
  }
  run.step(dt,{tricks:GRAB})
  assert.ok(p.flight&&!p.absorbed&&!p.absorb&&!p.rebound)
  assert.ok(replay.sample(replay.start+.11).absorb>.99)
  assert.ok(replay.sample(replay.start+.36).rebound>.99)
})

test('the brace prompt waits for the edge and brake to settle, without blocking a physical preload',()=>{
  for(const [input,warning] of [[{turn:.65},'center'],[{turn:-.8},'center'],[{brake:true},'brake'],[{back:true},'forward']]){
    for(const board of [true,false]){
      const run=jump(board),{p}=run
      for(let i=0;i<74;i++)run.step(dt,input)
      assert.equal(p.absorbCue,warning)
      run.step(dt,{...input,tuck:true})
      assert.equal(p.absorbCue,warning)
      run.step(dt,{})
      assert.equal(p.absorbCue,input.back?'wait':'settle')
      for(let i=0;i<34&&['settle','wait'].includes(p.absorbCue);i++)run.step(dt,{})
      assert.equal(p.absorbCue,input.turn?'set':'press')
      assert.equal(descend(run,{tuck:true}).lastTrick,700)
    }
  }
})

test('a late stick release cannot flash the green cue while slip is still increasing',()=>{
  const run=jump(),{p}=run
  coast(run,80)
  Object.assign(p,{steer:.71,slip:.185})
  run.step(dt,{})
  assert.ok(p.slip<.19&&p.steer>.6)
  assert.equal(p.absorbCue,'settle')
  run.step(dt,{})
  assert.ok(p.slip>.19)
  assert.equal(p.absorbCue,'settle')
  coast(run,10)
  assert.equal(p.absorbCue,'press')
  assert.equal(descend(run,{tuck:true}).lastTrick,700)
})

test('a brief keyboard edge sampled after keyup keeps the progressive pressure of the tap',()=>{
  const run=jump(),clock=motionClock(run),keys=controls()
  coast(run,80)
  run.p.yaw=.32
  keys.down('KeyD',0)
  clock.advance(dt*.5,keys.sample(true,{turn:0}))
  keys.up('KeyD',4)
  clock.advance(dt*.5,keys.sample(true,{turn:0}))
  assert.ok(run.p.steer>0&&run.p.steer<.1)
  assert.equal(run.p.absorbCue,'press')
})

test('airborne Shift adds no speed and cannot stand in for the landing press',()=>{
  const held=jump(),timed=jump(),normal=jump()
  for(let i=0;i<80;i++){
    held.step(dt,{sprint:true})
    timed.step(dt,{sprint:true})
    normal.step(dt,{})
  }
  assert.equal(held.p.absorbCue,'press')
  assert.equal(held.p.sprint,0)
  const a=descend(held,{sprint:true}),b=descend(timed,{sprint:true,tuck:true}),c=descend(normal,{})
  assert.equal(a.speed,c.speed)
  assert.equal(a.s,c.s)
  assert.equal(b.s,c.s)
  assert.ok(!a.absorbed&&b.absorbed&&b.lastTrick>a.lastTrick)
})
