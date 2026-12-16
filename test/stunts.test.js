import test from 'node:test'
import assert from 'node:assert/strict'
import {BACKFLIP,FRONTFLIP,LEFT_SPIN,RIGHT_SPIN,GRAB} from '../src/stunts.js'
import {createRun,course} from '../src/world.js'
import {controls} from '../src/controls.js'
import {createGamepad} from '../src/gamepad.js'
import {motionClock} from '../src/motion.js'
import {createReplay} from '../src/replay.js'

const dt=1/120
const flat={center:()=>0,height:()=>0,width:()=>20,length:800,gates:[]}
function ski(world=flat,board=false,obstacles=[]){
  const run=createRun(world,obstacles)
  Object.assign(run.p,{idle:false,speed:18,board})
  return run
}
function tick(run,steps=1,input={}){
  for(let n=0;n<steps;n++)run.step(dt,input)
}
function land(run,input={}){
  const {p}=run
  assert.ok(p.flight>0)
  const t=p.time
  while(p.flight&&p.time<t+4)tick(run,1,input)
  assert.equal(p.flight,0)
  return p
}

test('a single key pops and completes exactly one turn before scoring on contact',()=>{
  for(const board of [false,true])for(const [tricks,sign,axis,points] of [
    [BACKFLIP,1,'flip',600],[FRONTFLIP,-1,'flip',600],
    [LEFT_SPIN,1,'spin',420],[RIGHT_SPIN,-1,'spin',420]
  ]){
    const run=ski(flat,board),{p}=run
    tick(run,1,{tricks})
    assert.ok(p.trickAt>=0&&p.trickName)
    let angle=0,fold=0
    while(p.flight){
      assert.equal(p.trickScore,0)
      assert.equal(p.cork,0)
      assert.ok(sign*p[axis]>=angle)
      angle=sign*p[axis]
      fold=Math.max(fold,p.fold)
      tick(run,1,{tricks})
    }
    assert.equal(angle,2*Math.PI)
    assert.equal(fold,1)
    assert.equal(p.trickLandedAt,p.time)
    assert.equal(p.trickScore,points)
    assert.equal(p[axis],0)
    assert.equal(p.fold,0)
    tick(run,200,{tricks})
    assert.equal(p.tricksLanded,1)
    assert.equal(p.flight,0)
  }
})

test('a paired flip and spin banks smoothly in the chosen direction and unwinds before landing',()=>{
  for(const board of [false,true])for(const pitch of [BACKFLIP,FRONTFLIP])
  for(const yaw of [LEFT_SPIN,RIGHT_SPIN]){
    const run=ski(flat,board),{p}=run
    const sign=(pitch===BACKFLIP?1:-1)*(yaw===LEFT_SPIN?1:-1)
    tick(run,12,{tricks:pitch})
    assert.equal(p.cork,0)
    tick(run,1,{tricks:yaw})
    assert.ok(Math.abs(p.cork)<.01)
    let peak=0
    while(p.flight){
      assert.ok(p.cork*sign>=0&&p.cork*sign<=1)
      const before=p.cork
      peak=Math.max(peak,Math.abs(before))
      tick(run)
      assert.ok(Math.abs(p.cork-before)<.08)
    }
    assert.ok(peak>.99)
    assert.equal(p.cork,0)
    assert.equal(p.lastTrick,1220)
  }
})

test('the live pose and a replay seek interpolate the same off-axis angle',()=>{
  const run=ski(),clock=motionClock(run),replay=createReplay(),{p}=run
  clock.advance(10*dt,{tricks:BACKFLIP|RIGHT_SPIN})
  const start=p.cork
  replay.record(p.time,p,1,0)
  const pose=clock.advance(dt*1.5,{})
  replay.record(p.time,p,1,0)
  assert.ok(p.cork<start&&start<0)
  assert.ok(Math.abs(pose.cork-(start+p.cork)/2)<1e-10)
  assert.ok(Math.abs(pose.cork-replay.sample(replay.end-.5*dt).cork)<1e-10)
})

test('combine a grab, flip and spin in one jump and earn a timed chain on the next',()=>{
  const run=ski(),{p}=run
  tick(run,1,{tricks:BACKFLIP|LEFT_SPIN})
  tick(run,23)
  tick(run,1,{tricks:GRAB})
  tick(run,30)
  assert.ok(p.grab>.98&&p.flip>0&&p.spin>0)
  assert.match(p.trickName,/后空翻 .*左转360° .*抓板/)
  land(run)
  assert.equal(p.lastTrick,1730)
  assert.equal(p.chain,1)
  const first=p.trickScore
  tick(run,120)
  tick(run,1,{tricks:FRONTFLIP})
  land(run)
  assert.equal(p.chain,2)
  assert.equal(p.lastTrick,660)
  assert.equal(p.trickScore,first+660)
  assert.equal(p.bestTrick,first)
  tick(run,601)
  assert.equal(p.chain,0)
  tick(run,1,{tricks:GRAB})
  land(run)
  assert.equal(p.lastTrick,220)
  assert.equal(p.chain,1)
  assert.equal(p.tricksLanded,3)
})

test('reject a late request without touching the flight or awarding a partial turn',()=>{
  const run=ski(),twin=ski()
  for(const r of [run,twin])tick(r,90,{jump:true})
  tick(run,1,{tricks:BACKFLIP})
  tick(twin)
  assert.equal(run.p.trickName,'')
  assert.match(run.p.notice,/滞空时间不足/)
  for(const r of [run,twin])land(r)
  for(const key of ['speed','x','s','time','maxAir','trickScore'])assert.equal(run.p[key],twin.p[key])
  run.reset()
  run.p.idle=false
  tick(run,1,{tricks:FRONTFLIP})
  assert.equal(run.p.flight,0)
  assert.match(run.p.notice,/先加速/)
})

test('an early second tap cannot skip a rotation, but a long drop allows a full double',()=>{
  const run=ski({...flat,height:(x,s)=>s<2?0:-20}),{p}=run
  tick(run,1,{tricks:BACKFLIP})
  tick(run,15)
  tick(run,1,{tricks:BACKFLIP})
  assert.equal(p.trickName,'后空翻')
  tick(run,100)
  tick(run,1,{tricks:BACKFLIP})
  assert.match(p.trickName,/× 2/)
  tick(run,84)
  assert.ok(p.flip>3*Math.PI&&p.trickScore===0)
  land(run)
  assert.equal(p.lastTrick,1000)
})

test('bad alignment, braking and a tree impact spoil a trick, break the chain and cost speed',()=>{
  for(const input of [{turn:1},{brake:true},{trunk:true}]){
    const run=ski(flat,false,[{x:22,s:25,r:.5}]),{p}=run
    tick(run,1,{tricks:GRAB})
    land(run)
    const score=p.trickScore
    if(input.trunk)p.x=22
    tick(run,1,{tricks:FRONTFLIP})
    land(run,input)
    assert.equal(p.lastTrick,0)
    assert.equal(p.chain,0)
    assert.equal(p.trickScore,score)
    assert.equal(p.trickResult,'落地失衡')
    assert.ok(p.speed<14)
    tick(run,12)
    assert.ok(p.stumble>.9)
    tick(run,92)
    assert.equal(p.stumble,0)
  }
})

test('a clean landing returns speed gradually, a recovery cancels the motion and keeps earned points',()=>{
  const run=ski(),twin=ski()
  tick(run,1,{tricks:BACKFLIP})
  tick(twin,1,{jump:true})
  land(run);land(twin)
  assert.equal(run.p.speed,twin.p.speed)
  tick(run,100);tick(twin,100)
  assert.ok(run.p.speed>twin.p.speed+1.9)
  tick(run,50,{tricks:LEFT_SPIN|GRAB})
  run.recover()
  const {p}=run
  assert.equal(p.trickScore,600)
  for(const key of ['chain','spin','flip','fold','grab','flight','stumble'])assert.equal(p[key],0)
  assert.equal(p.trickAt,-1)
  assert.equal(p.trickLandedAt,-1)
  run.reset()
  assert.equal(p.trickScore,0)
  assert.equal(p.tricksLanded,0)
  assert.equal(p.bestTrick,0)
})

test('keyboard taps, simultaneous touches and sub-tick requests are consumed only once',()=>{
  const input=controls()
  input.down('KeyX');input.up('KeyX')
  input.press(1,'KeyE');input.press(2,'KeyG')
  input.lift(1);input.lift(2)
  const run=ski(),clock=motionClock(run),pad={}
  const action=input.sample(false,pad)
  assert.equal(action.tricks,BACKFLIP|GRAB|RIGHT_SPIN)
  clock.advance(.002,action)
  assert.equal(run.p.flight,0)
  assert.equal(input.sample(false,pad).tricks,undefined)
  clock.advance(.04,input.sample(false,pad))
  assert.match(run.p.trickName,/后空翻 .*右转360° .*抓板/)
  assert.equal(action.tricks,BACKFLIP|GRAB|RIGHT_SPIN)
  run.reset()
  Object.assign(run.p,{idle:false,speed:12})
  clock.reset()
  clock.advance(.002,action);clock.pause()
  clock.advance(.02,{})
  assert.equal(run.p.flight,0)
})

test('a stick flick needs a return to centre before reuse and never leaks from the replay',()=>{
  const pad={id:'test',index:0,connected:true,mapping:'standard',axes:[],buttons:[]}
  const {poll}=createGamepad()
  function read(x,y,mode='run',click=false){
    pad.axes=[0,0,x,y];pad.buttons[11]={pressed:click}
    return poll([pad],mode)
  }
  read(0,0)
  for(const [x,y,mask] of [[0,1,BACKFLIP],[0,-1,FRONTFLIP],[-1,0,LEFT_SPIN],[1,0,RIGHT_SPIN]]){
    assert.equal(read(x,y).tricks,mask)
    assert.equal(read(x,y).tricks,undefined)
    assert.equal(read(-x,-y).tricks,undefined)
    read(.1,0)
  }
  assert.ok(read(-1,0,'photo').scrub<0)
  assert.equal(read(-1,0).tricks,undefined)
  read(0,0)
  assert.equal(read(0,1,'run',true).tricks,BACKFLIP|GRAB)
})

test('a replay seek through the end of a turn never reverses through the skier',()=>{
  const replay=createReplay(),run=ski(course(0))
  tick(run,1,{tricks:BACKFLIP|RIGHT_SPIN})
  while(run.p.flight){
    replay.record(run.p.time,run.p,1,0)
    tick(run)
  }
  replay.record(run.p.time,run.p,1,0)
  const pose=replay.sample(replay.end-.5*dt)
  assert.ok(Math.abs(pose.flip-2*Math.PI)<.01)
  assert.ok(Math.abs(pose.spin+2*Math.PI)<.01)
  assert.equal(replay.sample(replay.end).flip,0)
})

test('the flight cue predicts touchdown and an early brake release can save a landing',()=>{
  const run=ski(),{p}=run
  tick(run,1,{tricks:BACKFLIP})
  const target=p.touchdown
  assert.ok(target>p.time+.8)
  tick(run,45,{brake:true})
  assert.ok(p.unbalanced)
  tick(run,43)
  assert.equal(p.unbalanced,false)
  land(run)
  assert.ok(Math.abs(p.trickLandedAt-target)<1e-8)
  assert.ok(p.trickScore>0)
  assert.equal(p.touchdown,0)
})

test('decline a new rotation if the finish would arrive before touchdown',()=>{
  const run=ski({...flat,length:14}),{p}=run
  tick(run,1,{tricks:BACKFLIP})
  assert.match(p.notice,/终点前/)
  tick(run,120)
  assert.ok(p.done)
  assert.equal(p.trickScore,0)
  assert.equal(p.trickName,'')
})

test('link two rotations off the first painted lip without stopping halfway or releasing the tuck',()=>{
  const line={assist:true,tuck:true}
  for(const index of [0,1])for(const board of [false,true]){
    for(const [button,axis,sign] of [[BACKFLIP,'flip',1],[FRONTFLIP,'flip',-1],
      [LEFT_SPIN,'spin',1],[RIGHT_SPIN,'spin',-1]]){
      const run=ski(course(index),board),{p}=run
      p.speed=4
      while(p.s<165&&p.time<12)tick(run,1,line)
      tick(run,1,{...line,tricks:button})
      let cue=0,sent=false,angle=0,speed=0,mid=0
      while(p.flight&&p.flight<3){
        if(!sent&&p.linkable&button)cue+=dt
        const link=!sent&&cue>=.20
        if(link)sent=true
        tick(run,1,link?{...line,tricks:button}:line)
        if(!p.flight)break
        const value=sign*p[axis],rate=(value-angle)/dt
        assert.ok(rate>=-1e-8&&rate<20)
        if(link)assert.ok(Math.abs(rate-speed)<.9)
        if(Math.abs(value-2*Math.PI)<.35){
          assert.ok(rate>3&&p.fold>.99)
          mid++
        }
        angle=value
        speed=rate
      }
      assert.ok(sent&&mid>2)
      assert.ok(Math.abs(angle-4*Math.PI)<1e-6)
      assert.equal(p.tricksLanded,1)
      assert.ok(p.lastTrick>=(axis==='flip'?1000:700))
      assert.equal(p.linkable,0)
    }
  }
})

test('a short hop never prompts for a second turn or resets the first rotation on repeated taps',()=>{
  const run=ski(),{p}=run
  for(let i=0;i<120;i++){
    tick(run,1,{tricks:i%7===0&&i<100?BACKFLIP:0})
    assert.equal(p.linkable,0)
  }
  assert.equal(p.lastTrick,600)
  assert.equal(p.tricksLanded,1)
})

test('a trick key uses the same push as Space at a natural takeoff, never a second impulse',()=>{
  for(const board of [false,true]){
    const line={assist:true,tuck:true}
    const run=ski(course(1),board),normal=ski(course(1),board)
    for(const skier of [run,normal]){
      skier.p.speed=4
      while(skier.p.time<25&&skier.p.flight<.049)tick(skier,1,line)
      assert.ok(skier.p.flight&&skier.p.air<.15)
    }
    for(let i=0;i<60;i++){
      tick(run,1,{...line,tricks:i===0?BACKFLIP:i===2?GRAB:0})
      tick(normal,1,{...line,jump:i===0})
      assert.equal(run.p.air,normal.p.air)
      assert.equal(run.p.jump,normal.p.jump)
    }
    assert.ok(run.p.flip>0&&run.p.grab>.5)
    assert.ok(land(run,line).lastTrick>0)
  }
})

function approach(index=0,board=false){
  const run=ski(course(index),board)
  run.p.speed=4
  while(run.p.s<152&&run.p.time<15)tick(run,1,{tuck:true,assist:true})
  return run
}

test('an early trick compresses on the ramp and uses the normal takeoff arc',()=>{
  const glide={tuck:true,assist:true}
  for(const index of [0,1])for(const board of [false,true]){
    const run=approach(index,board),manual=approach(index,board),{p}=run
    const start=p.time
    for(let i=0;i<49;i++){
      const tricks=i===0||i===4?BACKFLIP:i===6?GRAB:0
      tick(run,1,{...glide,tricks})
      tick(manual,1,{...glide,jump:p.flight>0})
      if(p.flight)break
      assert.equal(p.pendingTricks,i<6?BACKFLIP:BACKFLIP|GRAB)
      if(i)assert.ok(p.preload>0&&p.preload<=1)
    }
    assert.ok(p.flight>0&&p.time-start<=.4+dt+1e-8)
    assert.equal(p.preload,0)
    assert.equal(p.pendingTricks,0)
    assert.match(p.trickName,/后空翻 .*抓板/)
    while(p.flight&&p.time<start+4){
      if(p.flight>=.35&&p.flight<=.8)assert.ok(p.air>=.62)
      for(const key of ['x','y','s','speed','jump','flight'])assert.equal(p[key],manual.p[key])
      tick(run,1,glide)
      tick(manual,1,glide)
    }
    assert.equal(p.flight,0)
    assert.ok(p.lastTrick>600)
    assert.doesNotMatch(p.trickResult,/× 2/)
  }
})

test('changing line or pausing cancels preparation and a manual jump overrides it',()=>{
  const glide={tuck:true,assist:true}
  for(const action of ['brake','turn','back','pause','recover','jump']){
    const run=approach(),{p}=run
    tick(run,1,{...glide,tricks:BACKFLIP})
    tick(run,6,glide)
    assert.ok(p.pendingTricks&&p.preload>0&&!p.flight)
    if(action==='pause')motionClock(run).pause()
    else if(action==='recover')run.recover()
    else tick(run,1,{...glide,[action]:1})
    assert.equal(p.pendingTricks,0)
    assert.equal(p.preload,0)
    assert.equal(p.flight>0,action==='jump')
    tick(run,10,glide)
    assert.equal(p.flight>0,action==='jump')
  }
})

test('a second grab extends once, retracts before release and keeps the original flight',()=>{
  for(const board of [false,true]){
    const run=ski(flat,board),single=ski(flat,board),{p}=run
    const replay=createReplay()
    let prompt=-1,full=0,previous=0,between
    for(let i=0;i<140;i++){
      if((p.linkable&GRAB)&&prompt<0)prompt=i
      const press=i===0||i===6||i===prompt+24&&prompt>=0||i===62
      tick(run,1,{tricks:press?GRAB:0})
      tick(single,1,{tricks:GRAB})
      assert.equal(p.flight,single.p.flight)
      if(!p.flight)break
      assert.equal(p.trickScore,0)
      if(p.tweak>0){
        assert.equal(p.grab,1)
        assert.equal(p.linkable&GRAB,0)
        assert.ok(Math.abs(p.tweak-previous)<.11)
        if(p.tweak===1)full++
        if(previous>.1&&p.tweak<.9&&!between)
          between={time:p.time-dt/2,value:(p.tweak+previous)/2}
      }
      previous=p.tweak
      replay.record(p.time,p,1,0)
    }
    assert.equal(prompt,12)
    assert.ok(full>=8)
    assert.equal(p.tweak,0)
    assert.equal(p.lastTrick,410)
    assert.equal(single.p.lastTrick,220)
    assert.ok(p.trickResult.includes(board?'伸腿抓板':'剪刀抓板'))
    assert.equal(replay.sample(replay.end).tweak,0)
    assert.ok(Math.abs(replay.sample(between.time).tweak-between.value)<1e-10)
    assert.equal(replay.sample(replay.start).tweak,0)
  }
})

test('late taps keep the first grab and a bail or recovery cancels the extension',()=>{
  for(const action of ['late','recover','brake']){
    const run=ski(),{p}=run
    tick(run,1,{tricks:GRAB})
    tick(run,action==='late'?68:27)
    tick(run,1,{tricks:GRAB})
    tick(run,23)
    if(action==='late'){
      assert.equal(p.tweak,0)
      assert.equal(land(run).lastTrick,220)
      continue
    }
    assert.ok(p.tweak>.8)
    if(action==='recover')run.recover()
    else land(run,{brake:true})
    assert.equal(p.trickScore,0)
    assert.equal(p.tweak,0)
    assert.equal(p.linkable,0)
  }
})

test('a delayed grab and two rotations preserve all available follow-up keys',()=>{
  const line={assist:true,tuck:true}
  for(const index of [0,1])for(const board of [false,true]){
    const run=approach(index,board),{p}=run
    while(p.s<165&&p.time<12)tick(run,1,line)
    const turns=BACKFLIP|RIGHT_SPIN
    tick(run,1,{...line,tricks:turns})
    tick(run,23,line)
    tick(run,1,{...line,tricks:GRAB})
    tick(run,36,line)
    assert.equal(p.linkable,turns|GRAB)
    tick(run,1,{...line,tricks:p.linkable})
    land(run,line)
    assert.match(p.trickResult,/后空翻 × 2 .*右转720° .*抓板/)
    assert.equal(p.lastTrick,2860)
  }
})

const drop={...flat,height:(x,s)=>s<2?0:-11}
function linkJump(button,delay){
  const run=ski(drop)
  tick(run,1,{tricks:button})
  tick(run,delay-1)
  return run
}

test('a repeat up to ten ticks early joins at the first eligible pose with no extra prompt',()=>{
  for(const [key,start,axis] of [[BACKFLIP,56,'flip'],[FRONTFLIP,56,'flip'],
    [LEFT_SPIN,46,'spin'],[RIGHT_SPIN,46,'spin']]){
    const exact=linkJump(key,start)
    assert.equal(exact.p.linkable,key)
    const before=linkJump(key,start-11)
    tick(before,1,{tricks:key})
    const accepted=[10,6,1].map(lead=>{
      const run=linkJump(key,start-lead)
      for(let i=0;i<lead;i++){
        tick(run,1,{tricks:i?0:key})
        assert.equal(run.p.linkable,0)
      }
      assert.equal(run.p[axis],exact.p[axis])
      assert.equal(run.p.trickScore,0)
      return run
    })
    let first=true
    while(exact.p.flight){
      tick(exact,1,{tricks:first?key:0})
      first=false
      for(const run of accepted){
        tick(run)
        for(const field of [axis,'fold','air','speed','touchdown']){
          assert.ok(Math.abs(run.p[field]-exact.p[field])<1e-8,field)
        }
        assert.equal(run.p.trickName,exact.p.trickName)
      }
    }
    assert.equal(land(before).lastTrick,axis==='flip'?500:350)
    for(const {p} of accepted){
      assert.equal(p.lastTrick,before.p.lastTrick*2)
      assert.equal(p.tricksLanded,1)
    }
  }
})

test('a queued repeat belongs to one axis and cannot cross a pause, imbalance or recovery',()=>{
  const pair=BACKFLIP|RIGHT_SPIN
  for(const action of ['reverse','both','pause','recover','brake','grab']){
    // Offset the two launches to open both link windows on the same tick.
    const run=linkJump(BACKFLIP,10),clock=motionClock(run),{p}=run
    tick(run,1,{tricks:RIGHT_SPIN})
    tick(run,36)
    tick(run,1,{tricks:pair})
    if(action==='pause')clock.pause()
    if(action==='recover'){
      run.recover()
      tick(run,15)
      assert.equal(p.trickName,'')
      assert.equal(p.trickScore,0)
      continue
    }
    if(action==='brake')p.brake=.95
    tick(run,1,{tricks:action==='grab'?GRAB:action==='reverse'?FRONTFLIP:action==='both'?FRONTFLIP|LEFT_SPIN:0})
    tick(run,8)
    const expected=action==='grab'?'后空翻 × 2 + 右转720° + 抓板':
      action==='reverse'?'后空翻 + 右转720°':'后空翻 + 右转360°'
    assert.equal(p.trickName,expected,action)
    assert.equal(p.trickScore,0)
    land(run)
    assert.ok(p.trickResult.includes(expected))
  }
})

test('score spacing follows the landing positions, including travel in the air',()=>{
  for(const board of [false,true])for(const [distance,points] of [[15,330],[30,660],[50,660]]){
    const run=ski(flat,board),{p}=run
    p.speed=12
    tick(run,1,{tricks:BACKFLIP})
    land(run)
    assert.equal(p.lastTrick,600)
    const first=p.s
    // Reproduce the same launch velocity with different approaches.
    p.s=distance
    p.legDrive=0
    p.speed=12
    tick(run,1,{tricks:BACKFLIP})
    land(run)
    assert.ok(Math.abs(p.s-first-distance)<1e-8)
    assert.equal(p.lastTrick,points)
    assert.equal(p.trickResult.includes('落点较近'),distance<30)
    assert.equal(p.trickScore,600+points)
    assert.equal(p.bestTrick,Math.max(600,points))
    assert.equal(p.chain,2)
  }
})

test('repeated slow hops still land, recovery does not refill points and a new run starts fresh',()=>{
  const run=ski(),{p}=run
  function slowHop(){
    p.speed=2
    tick(run,1,{tricks:FRONTFLIP})
    land(run)
    assert.equal(p.stumble,0)
  }
  slowHop()
  assert.equal(p.lastTrick,600)
  for(let i=0;i<10;i++){
    slowHop()
    assert.equal(p.lastTrick,10)
  }
  assert.equal(p.chain,5)
  run.recover()
  slowHop()
  assert.equal(p.chain,1)
  assert.equal(p.lastTrick,10)
  assert.equal(p.trickScore,710)
  run.reset()
  p.idle=false
  slowHop()
  assert.equal(p.trickScore,600)
})

test('a repeated combo refreshes with a direction change, a new grab or a break',()=>{
  const run=ski(),{p}=run
  function score(tricks){
    p.speed=34
    tick(run,1,{tricks})
    land(run)
    return p.lastTrick
  }
  assert.deepEqual(Array.from({length:6},()=>score(BACKFLIP)),[600,660,360,200,110,110])
  assert.match(p.trickResult,/换个动作/)
  assert.equal(score(FRONTFLIP),840)
  assert.doesNotMatch(p.trickResult,/换个动作/)
  assert.equal(score(FRONTFLIP),840)
  assert.equal(score(FRONTFLIP|GRAB),1310)
  assert.equal(score(FRONTFLIP),840)
  assert.equal(score(FRONTFLIP),840)
  tick(run,610)
  assert.equal(p.chain,0)
  assert.equal(score(FRONTFLIP),600)
})
