import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene} from 'three'
import {course,createRun} from '../src/world.js'
import {lodgeBoundary} from '../src/obstacles.js'
import {createLodges,lodgeSites} from '../src/lodges.js'
import {forestLayout} from '../src/forest.js'

const dt=1/120
const lane={center:()=>0,width:()=>14,height:()=>0,length:100,gates:[]}

test('one contact records the incoming pose, side and actual lost speed through the deflection',()=>{
  for(const kind of ['tree','lift'])for(const side of [-1,1]){
    // Both posts are to the right in world space. In the incoming
    // frame, one lies to the left and one to the right of the boots.
    const yaw=.68,dx=Math.sin(yaw),ds=Math.cos(yaw)
    const post={x:20+2*dx+side*.35*ds,s:2*ds-side*.35*dx,r:kind==='lift'?1:.24}
    if(kind==='lift')post.kind=kind
    const {p,step,reset,recover}=createRun(lane,[post])
    let last=0
    for(const speed of [4,20,43]){
      reset()
      assert.equal(p.collision,null)
      const input={turn:yaw/1.17}
      Object.assign(p,{idle:false,x:20,speed,yaw,boardYaw:yaw,steer:input.turn})
      for(let i=0;i<100&&!p.hit;i++)step(dt,input)
      const event=p.collision
      assert.equal(event.at,p.time)
      assert.equal(event.side,side)
      assert.equal(event.kind,kind)
      assert.equal(event.x,post.x)
      assert.equal(event.s,post.s)
      assert.ok(Math.abs(event.yaw-yaw)<1e-6)
      assert.ok(Math.abs(event.slip)<1e-6&&Math.abs(p.slip)>.05)
      assert.ok(Math.abs(p.speed-event.keep*event.speed)<1e-8)
      assert.ok(Math.abs(event.strength-Math.min(1,(event.speed-p.speed)/22))<1e-6)
      assert.ok(event.strength>last)
      assert.equal(p.impact,event.strength)
      last=event.strength
      const initial={...event}
      for(let i=0;i<50;i++)step(dt,input)
      assert.equal(p.collision,event)
      assert.deepEqual(event,initial)
      if(speed===4)recover()
      else for(let i=0;i<24;i++)step(dt,input)
      assert.equal(p.collision,null)
      assert.equal(p.hit,0)
    }
  }
})

test('a direct porch impact slides along either facade without a second penalty or a skipped gate',()=>{
  for(const sign of [-1,1])for(const board of [false,true]){
    const house=lodgeBoundary(23*sign,10,0)
    const gates=[{x:14*sign,s:5,r:5}]
    const run=createRun({...lane,gates},[house]),{p}=run
    for(let j=0;j<2;j++){
      run.reset()
      Object.assign(p,{idle:false,x:house.x,board,speed:18})
      let hits=0,slide=0
      for(let i=0;i<480&&p.s<9;i++){
        const {x,s,boardYaw}=p
        run.step(dt,{tuck:true})
        assert.ok(p.s>=s&&Math.hypot(p.x-x,p.s-s)<.2)
        assert.ok(Math.abs(p.boardYaw-boardYaw)<.15)
        assert.equal(p.boardYaw,p.yaw+p.slip)
        if(p.hit===1){
          assert.ok(p.speed<7&&p.slip*sign>1)
          hits++
        }
        if(hits&&s===p.s){
          assert.ok((p.x-x)*sign<0)
          assert.equal(p.passed,0)
          slide++
        }
        if(p.s>=5)assert.ok((house.x-p.x)*sign>house.roofWidth)
      }
      assert.equal(hits,1)
      assert.ok(slide>132)
      assert.ok(p.s>=9&&p.speed>2)
      assert.equal(p.passed,1)
      assert.equal(p.hits,1)
      assert.equal(p.recoveries,0)
    }
  }
})

test('a low-speed head-on stop at a porch permits braking then a slow uphill shuffle',()=>{
  for(const sign of [-1,1])for(const board of [false,true]){
    const height=(x,s)=>-.20*s-sign*x*.25
    const x=26*sign,s=100,house=lodgeBoundary(x,s,height(x,s))
    const run=createRun({...lane,height,length:300},[house]),{p}=run
    Object.assign(p,{x,s:94.3,y:height(x,94.3),idle:false,board,speed:3})
    for(let i=0;i<120&&!p.hit;i++)run.step(dt,{tuck:true})
    assert.ok(p.hit)
    assert.equal(p.collision.kind,'lodge')
    assert.equal(p.collision.side,sign)
    const front=p.s
    for(let i=0;i<120;i++)run.step(dt,{tuck:true,brake:true})
    assert.equal(p.speed,0)
    const stopped=p.x
    for(let i=0;i<120;i++)run.step(dt,{tuck:true,brake:true})
    assert.equal(p.x,stopped)
    assert.equal(p.stalled,0)
    for(let i=0;i<15*120&&p.s<s;i++){
      const prev=p.x
      run.step(dt,{tuck:true})
      assert.equal(p.hit,0)
      if(p.s===front){
        assert.ok((p.x-prev)*sign<=0)
        assert.ok(p.speed<1.4)
      }else assert.ok(Math.abs(p.x-x)>=house.roofWidth+.52-1e-8)
    }
    assert.ok(p.s>=s)
    assert.equal(p.recoveries,0)
  }
})

test('a skier approaching a side wall keeps sliding downhill, including during a manual jump',()=>{
  for(const sign of [-1,1])for(const jump of [false,true]){
    const house=lodgeBoundary(26*sign,9,0)
    const run=createRun(lane,[house]),{p}=run
    Object.assign(p,{idle:false,s:4,x:17*sign,speed:26,yaw:sign*.82})
    let hit=false
    for(let i=0;i<180;i++){
      const {s,x}=p
      run.step(dt,{jump:i===0&&jump,tuck:true})
      if(p.hit===1){
        assert.equal(p.air>0,jump)
        assert.ok(p.yaw*sign<0)
        hit=true
      }
      assert.ok(p.s>s&&Math.hypot(p.x-x,p.s-s)<.23)
      assert.ok((house.x-p.x)*sign>house.roofWidth)
      assert.ok(Math.abs(p.y-p.air)<1e-7)
    }
    assert.ok(hit&&p.s>house.s+house.halfDepth)
  }
})

test('trunks and lift masts deflect at the swept contact point, including a chord between ticks',()=>{
  for(const r of [.18,.32,1]){
    const o={x:20,s:5,r},radius=r+.39
    const run=createRun(lane,[o]),{p}=run
    for(const dx of [0,.25,-.25,radius-.007]){
      run.reset()
      Object.assign(p,{x:o.x+dx,s:o.s-(dx>.4?.17:2),idle:false,speed:43})
      let hits=0
      for(let i=0;i<120;i++){
        const {x,s,boardYaw}=p
        run.step(dt,{tuck:true})
        if(p.hit===1)hits++
        assert.ok(p.s>=s&&Math.hypot(p.x-x,p.s-s)<=43*dt+1e-7)
        assert.ok(Math.abs(p.boardYaw-boardYaw)<.17)
        assert.ok(Math.hypot(p.x-o.x,p.s-o.s)>=radius-1e-7)
      }
      assert.equal(hits,1)
      assert.ok(p.s>o.s+r)
    }
  }
})

test('real ski lines clear all three porches and the next trees even during impact protection',()=>{
  for(const [index,start,hold] of [[0,21.1,1.55],[0,21.15,1.55],[0,21.6,2.35],[0,23.5,1.15],[1,29.1,.75],[1,29.7,1.15]]){
    const world=course(index)
    const houses=createLodges(new Scene(),world).obstacles
    assert.deepEqual(houses,lodgeSites(world).map(({x,s})=>lodgeBoundary(x,s,world.height(x,s))))
    const trees=forestLayout(world).obstacles.filter(o=>Math.abs(o.x-world.center(o.s))<world.width(o.s)+34)
    const run=createRun(world,[...houses,...trees]),{p}=run
    Object.assign(p,{idle:false,speed:4})
    let hit
    for(let i=0;i<(start+7)*120;i++){
      const {x,s}=p
      run.step(dt,{tuck:true,assist:true,turn:i>=Math.round(start*120)&&i<Math.round((start+hold)*120)?1:0})
      if(i<start*120)continue
      if(!hit&&p.hit===1)hit=p.s
      assert.ok(p.s>=s&&Math.hypot(p.x-x,p.s-s)<=43*dt+1e-7)
      assert.ok(Math.abs(p.y-p.air-world.height(p.x,p.s))<1e-6)
      for(const o of houses){
        assert.ok(Math.abs(p.x-o.x)>o.roofWidth||Math.abs(p.s-o.s)>o.roofDepth)
      }
      for(const o of trees){
        if(Math.abs(p.s-o.s)>2)continue
        assert.ok(Math.hypot(p.x-o.x,p.s-o.s)>o.r+.33)
      }
    }
    assert.ok(hit&&p.s>hit+12)
    assert.equal(p.recoveries,0)
  }
})
