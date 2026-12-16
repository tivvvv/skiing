import test from 'node:test'
import assert from 'node:assert/strict'
import {course,createRun} from '../src/world.js'
import {controls} from '../src/controls.js'
import {motionClock} from '../src/motion.js'
import {createReplay} from '../src/replay.js'
import {netAnchors,netObstacle,netTop,catchNet} from '../src/netline.js'

const world=course(1),net=netObstacle(world)
test('only the outside of the double crest on the advanced run is fenced',()=>{
  assert.equal(netObstacle(course(0)),null)
  assert.equal(net.points,netAnchors(world))
  assert.equal(net.points.length,11)
  for(const {x,s,y} of net.points){
    assert.equal(world.height(x,s),y)
    assert.ok(Math.abs(world.center(s)-x-world.width(s)-1.4)<1e-8)
    assert.ok(Math.abs(s-net.s)<net.reach)
  }
})

test('both faces deflect along the binding and lose speed according to approach angle',()=>{
  const points=[{x:0,s:0,y:0,h:1.6},{x:0,s:4,y:0,h:1.6}]
  function cross(normal,angle,s,y=0,vy=0){
    const x=.48*normal,dx=-normal*Math.sin(angle),ds=Math.cos(angle),travel=.33
    const p={x:x+dx*travel,s:s+ds*travel,y,vy,airSpeed:40,sink:0}
    const hit=catchNet(points,p,x,s,dx,ds,travel)
    if(hit){
      assert.equal(hit.normal,normal)
      assert.ok(p.s>=s&&Math.hypot(p.x-x,p.s-s)<=travel)
      assert.ok(Math.abs(p.x*normal-.46)<1e-8&&p.yaw*normal>0)
    }
    return hit
  }
  for(const normal of [-1,1]){
    const direct=cross(normal,1.3,2),brush=cross(normal,.1,2)
    assert.ok(direct.keep<.3&&brush.keep>.8)
    assert.equal(cross(normal,-.5,2),undefined)
    const top=netTop(points,0,.5)
    assert.ok(top<1.5)
    assert.equal(cross(normal,.3,2,1.5),undefined)
    assert.ok(cross(normal,.3,.1,1.7))
    assert.ok(cross(normal,.3,2,top+.01,-15))
    assert.equal(cross(normal,.3,2,top-.01,15),undefined)
  }
})

test('the uphill end rounds off a direct hit without a lateral jump or a second speed penalty',()=>{
  const a=net.points[0]
  for(const offset of [-.45,-.05,-.001,0,.05,.45]){
    const run=createRun(world,[net]),{p}=run
    Object.assign(p,{idle:false,x:a.x+offset,s:a.s-.7,speed:30})
    p.y=world.height(p.x,p.s)
    let charges=0
    while(p.s<1235&&p.time<6){
      const {x,s,speed}=p
      run.step(1/120,{assist:true,tuck:true})
      if(p.hit===1)charges++
      assert.ok(p.s>=s&&Math.hypot(p.x-x,p.s-s)<=(speed+.1)/120)
      assert.ok(Math.hypot(p.x-a.x,p.s-a.s)>.45)
    }
    assert.equal(charges,1)
    assert.equal(p.recoveries,0)
    assert.ok(p.s>=1235)
  }
})

test('two skiers can lean into opposite faces longer than the ripple lasts without paying twice',()=>{
  const a=net.points[4],left=createRun(world,[net]),right=createRun(world,[net])
  function graze(run,side){
    const {p}=run
    Object.assign(p,{idle:false,x:a.x+.65*side,s:a.s,yaw:.34-.48*side,speed:5})
    p.y=world.height(p.x,p.s)
    return ()=>run.step(1/120,{tuck:true,turn:-side})
  }
  const rear=graze(left,-1),front=graze(right,1)
  for(let i=0;i<18;i++){rear();front()}
  assert.equal(left.p.netTouch.normal,-1)
  assert.equal(right.p.netTouch.normal,1)
  const event=right.p.netTouch
  left.recover()
  assert.equal(left.p.netTouch,null)
  assert.equal(right.p.netTouch,event)
  for(let i=0;i<330;i++){
    front()
    assert.ok(right.p.hit<1)
    assert.ok(right.p.netTouch===event||!right.p.netTouch)
  }
  const {p}=right
  assert.equal(p.netTouch,null)
  assert.ok(p.s>1226&&p.s<1230)
  assert.ok(Math.abs(p.x-world.center(p.s)+world.width(p.s)+1.4)<.65)
  right.reset()
  const again=graze(right,1)
  for(let i=0;i<18;i++)again()
  assert.equal(p.netTouch.normal,1)
  right.reset()
  assert.equal(p.netTouch,null)
  assert.equal(p.collision,null)
})

function approach(board,key,at,frames){
  const run=createRun(world,[net]),{p}=run,keys=controls(),clock=motionClock(run)
  const pad={turn:0}
  Object.assign(p,{board,idle:false,speed:4})
  keys.down('KeyW')
  let start,event,air,after
  for(let i=0;i<3300&&p.s<1300;i++){
    if(!start&&p.s>=at){start=i;keys.down(key)}
    if(i===start+frames)keys.up(key)
    clock.advance(1/60,keys.sample(true,pad))
    if(p.netTouch){
      event??=p.netTouch
      assert.equal(p.netTouch,event)
      air??=p.air
      if(!p.hit)after??={...p}
    }
  }
  assert.ok(p.s>=1300)
  assert.equal(p.recoveries,0)
  assert.equal(p.netTouch,null)
  if(event){
    assert.equal(after.collision,null)
    assert.match(after.notice,/防护网/)
    assert.ok(after.noticeT>0)
  }
  return {event,air,after}
}

test('keyboard approaches distinguish a near miss, a brush, an outside clip and a jump over the rope',()=>{
  for(const [board,s,frames] of [[false,1120,9],[true,1150,12]]){
    assert.equal(approach(board,'KeyA',s,frames-3).event,undefined)
    const {event}=approach(board,'KeyA',s,frames)
    assert.equal(event.kind,'net')
    assert.equal(event.side,-1)
    assert.ok(event.s>1195&&event.s<1200)
  }
  assert.equal(approach(false,'KeyA',1150,18).event.side,1)
  assert.equal(approach(true,'Space',1160,6).event,undefined)
  assert.ok(approach(true,'Space',1164,6).air>0)
})

test('a backflip counts only if it lands before the hit, with time to read both messages',()=>{
  for(const board of [false,true]){
    const before=approach(board,'KeyX',1164,6)
    const after=approach(board,'KeyX',1165,6)
    assert.ok(before.event.at<before.after.trickLandedAt)
    assert.equal(before.after.trickScore,0)
    assert.equal(before.after.trickResult,'落地失衡')
    assert.ok(after.event.at>after.after.trickLandedAt)
    assert.equal(after.after.trickScore,500)
    for(const {after:p} of [before,after]){
      assert.ok(p.trickUntil>p.time)
      assert.ok(p.time+p.noticeT-p.trickUntil>=1)
    }
  }
})

test('slow replay starts the ripple at the contact tick between two sparse frames',()=>{
  const replay=createReplay(),{p}=createRun(world)
  p.time=3
  replay.record(10,p,1,0)
  const touch=p.netTouch=Object.freeze({at:3.04,s:1202,normal:1,strength:.45})
  p.time=3.06
  replay.record(10.06,p,1,0)
  p.time=3.12
  replay.record(10.12,p,1,0)
  for(const dt of [.05,.095,.01,.05]){
    const pose=replay.sample(10+dt)
    assert.equal(pose.netTouch,dt<.04?null:touch)
    assert.ok(Math.abs(pose.netTime-3-dt)<1e-8)
    assert.equal(pose.time,dt<.06?3:3.06)
  }
  assert.equal(p.netTime,undefined)
  assert.equal(p.netTouch,touch)
})
