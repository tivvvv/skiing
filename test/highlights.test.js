import test from 'node:test'
import assert from 'node:assert/strict'
import {trickHighlights} from '../src/highlights.js'
import {createReplay} from '../src/replay.js'
import {motionClock} from '../src/motion.js'
import {course,createRun} from '../src/world.js'
import {BACKFLIP,FRONTFLIP,LEFT_SPIN,RIGHT_SPIN,GRAB} from '../src/stunts.js'

const flat={center:()=>0,height:()=>0,width:()=>20,length:800,gates:[]}
function film(hz=60,world=flat,board=false){
  const run=createRun(world),replay=createReplay(),clock=motionClock(run)
  Object.assign(run.p,{speed:world===flat?18:4,board,idle:false})
  let frame=0
  // The photo clock can start long before this run's physics clock.
  function show(input={}){
    const pose=clock.advance(1/hz,input)
    replay.record(70+(++frame)/hz,pose,1,0)
    return pose
  }
  return {run,replay,show}
}

function recorded(replay,shot){
  const {start,at,end}=shot
  assert.ok(replay.start<=start&&start<=at&&at<=end&&end<=replay.end)
  assert.equal(replay.frames.time(replay.frames.find(at)),at)
  const p=replay.sample(at)
  assert.ok(p.trickName&&p.flight)
  return p
}

test('each jump selects a recorded inversion, spin profile or extended grab at any display rate',()=>{
  for(const hz of [24,60,144])for(const board of [false,true]){
    const {show,replay}=film(hz,flat,board)
    for(let i=0;i<4*hz;i++){
      const tricks=i===0?FRONTFLIP:i===hz*1.25?LEFT_SPIN:i===2.5*hz||i===2.75*hz?GRAB:0
      show({tricks})
    }
    const shots=trickHighlights(replay)
    assert.equal(shots.length,3)
    const [flip,spin,grab]=shots.map(shot=>recorded(replay,shot))
    assert.ok(Math.abs(flip.flip+Math.PI)<.3)
    assert.ok(Math.abs(Math.sin(spin.spin))>.96&&spin.air>.9)
    assert.ok(grab.tweak>.98&&grab.grab===1)
    assert.equal(shots[2].name,board?'伸腿抓板':'剪刀抓板')
    assert.equal(shots[0].score,600)
    for(const [i,shot] of shots.entries()){
      if(i)assert.ok(shot.start>shots[i-1].end)
      assert.equal(shot.score,replay.sample(shot.end).lastTrick)
      assert.ok(!shot.failed)
    }
  }
})

test('links on the first lip stay in one jump and favor the second rotation',()=>{
  const line={assist:true,tuck:true}
  const combo=BACKFLIP|RIGHT_SPIN
  const plans=[[0,combo],[1,BACKFLIP],[1,LEFT_SPIN]]
  for(const hz of [24,60,144])for(const board of [false,true])for(const [index,turns] of plans){
    const {show,run,replay}=film(hz,course(index),board)
    while(run.p.s<165&&run.p.time<12)show(line)
    const taps=turns===combo?[[0,turns],[.2,GRAB],[.5,turns|GRAB]]:[[0,turns],[.67,turns]]
    const keys=new Map(taps.map(([t,key])=>[Math.round(t*hz),key]))
    for(let i=0;i<2*hz;i++)show({...line,tricks:keys.get(i)})
    const shots=trickHighlights(replay)
    assert.equal(shots.length,1)
    const shot=shots[0],pose=recorded(replay,shot)
    assert.equal(shot.score,run.p.lastTrick)
    if(turns===LEFT_SPIN){
      assert.equal(shot.name,'左转720°')
      assert.ok(pose.spin>2*Math.PI&&Math.abs(Math.sin(pose.spin))>.96)
    }else{
      assert.ok(Math.abs(pose.flip-3*Math.PI)<.33)
      assert.match(shot.name,/后空翻 × 2/)
    }
    if(turns===combo){
      assert.match(shot.name,/右转720° .*抓板/)
      assert.equal(shot.score,2860)
      assert.ok(pose.grab===1&&pose.tweak>.95)
    }
  }
})

test('the best pose can precede the final combo name, and a failed attempt never inherits a score',()=>{
  const {show,run,replay}=film()
  show({tricks:BACKFLIP})
  const [early]=trickHighlights(replay)
  assert.deepEqual(early,{start:replay.start,at:replay.end,end:replay.end,
    name:'后空翻',score:null,failed:false})
  for(let i=1;i<64;i++)show({tricks:i===34?GRAB:0})
  const [first]=trickHighlights(replay)
  assert.equal(recorded(replay,first).trickName,'后空翻')
  assert.equal(first.name,'后空翻 + 抓板')
  assert.equal(first.score,run.p.lastTrick)
  assert.ok(first.score>600)
  show({tricks:FRONTFLIP})
  for(let i=0;i<33;i++)show({brake:true})
  const [previous,during]=trickHighlights(replay)
  assert.deepEqual(previous,first)
  assert.equal(during.score,null)
  assert.equal(during.failed,false)
  assert.equal(during.end,replay.end)
  for(let i=0;i<50;i++)show({brake:true})
  const shots=trickHighlights(replay)
  assert.equal(shots.length,2)
  assert.ok(shots[1].failed&&shots[1].score===0)
  assert.ok(Math.abs(recorded(replay,shots[1]).flip+Math.PI)<.3)
  assert.equal(run.p.trickScore,first.score)
})

test('a partially visible jump gets a new frame inside the window without a stale landing marker',()=>{
  const {show,run,replay}=film()
  show({tricks:BACKFLIP})
  for(let i=0;i<60;i++)show()
  const [whole]=trickHighlights(replay)
  replay.record(whole.at+8.091,run.p,1,0)
  const [tail]=trickHighlights(replay)
  assert.equal(tail.start,replay.start)
  assert.ok(tail.at>whole.at&&tail.at<whole.end)
  assert.equal(tail.end,whole.end)
  assert.equal(tail.score,whole.score)
  recorded(replay,tail)
  replay.record(whole.end+8,run.p,1,0)
  assert.ok(run.p.trickResult)
  assert.deepEqual(trickHighlights(replay),[])
})

test('two jumps remain separate when no frame was drawn between landing and takeoff',()=>{
  const run=createRun(flat),replay=createReplay(),{p}=run
  Object.assign(p,{speed:18,idle:false})
  for(const tricks of [LEFT_SPIN,BACKFLIP]){
    run.step(1/120,{tricks})
    while(p.flight&&p.time<3){
      replay.record(10+p.time,p,1,0)
      run.step(1/120,{})
    }
  }
  for(let i=0;i<replay.frames.length;i++)Object.freeze(replay.frames.at(i))
  const [first,second]=trickHighlights(replay)
  assert.equal(first.score,420)
  assert.ok(first.end<second.start)
  assert.equal(second.score,null)
  assert.equal(recorded(replay,second).trickName,'后空翻')
  assert.deepEqual(trickHighlights(replay),[first,second])
})

test('ordinary airtime, rejected tricks and manual recovery cannot leave markers',()=>{
  const {show,run,replay}=film()
  assert.deepEqual(trickHighlights(replay),[])
  show({jump:true})
  for(let i=1;i<64;i++)show({tricks:i===45?FRONTFLIP:0})
  assert.ok(run.p.maxAir>.5)
  assert.deepEqual(trickHighlights(replay),[])
  show({tricks:RIGHT_SPIN})
  for(let i=0;i<68;i++)show()
  show({tricks:GRAB})
  assert.equal(trickHighlights(replay).length,2)
  run.recover()
  show()
  assert.deepEqual(trickHighlights(replay),[])
  replay.clear()
  assert.deepEqual(trickHighlights(replay),[])
})
