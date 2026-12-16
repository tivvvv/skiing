import test from 'node:test'
import assert from 'node:assert/strict'
import {course,createRun} from '../src/world.js'
import {forestLayout} from '../src/forest.js'
import {boardPhase,boardPress} from '../src/push.js'

const dt=1/120
const advance=(run,n,input)=>{
  for(let i=0;i<n;i++)run.step(dt,input)
}

test('a board loads before pushing and the stroke dies away at walking speed',()=>{
  assert.equal(boardPhase(0),0)
  assert.ok(Math.abs(boardPhase(.54)-Math.PI)<1e-8)
  assert.ok(-Math.sin(boardPhase(.81))>.99)
  assert.equal(boardPress(0),1)
  assert.equal(boardPress(.4),1)
  assert.ok(Math.abs(boardPress(1.6)-.5)<1e-8)
  assert.equal(boardPress(2.8),0)
  assert.equal(boardPress(40),0)
  const lane={height:()=>0,width:()=>10,center:()=>0,gates:[],length:100}
  for(const back of [false,true]){
    const run=createRun(lane),{p}=run
    Object.assign(p,{x:15,idle:false,board:true,powder:1,sink:.32})
    const input={tuck:true,back}
    advance(run,55,input)
    assert.equal(p.speed,0)
    advance(run,60,input)
    if(back)assert.equal(p.speed,0)
    else assert.ok(p.speed>.15&&p.speed<1)
    assert.equal(p.pole,0)
  }
})

test('slow assisted starts can leave banks and hollows without skipping time or gates',()=>{
  // Resting poses after a forest collision, and on two shallow shelves.
  for(const [index,x,s,yaw] of [
    [1,43.97532,2728.36291,-1.31],[1,61.60826,2706.68122,-1.31],
    [0,-52.43174,514.94098,1.22],[0,-3.31967,1851.20363,-.84]
  ]){
    const w=course(index),run=createRun(w,forestLayout(w).obstacles)
    const passed=w.gates.filter(g=>g.s<=s).length
    for(const board of [true,false]){
      const p=run.reset()
      Object.assign(p,{idle:false,x,s,yaw,y:w.height(x,s),boardYaw:yaw,board,passed})
      const outside=()=>Math.abs(p.x-w.center(p.s))>w.width(p.s)
      assert.ok(outside())
      for(let i=0;i<20*120&&outside();i++){
        const {x,s}=p
        run.step(dt,{tuck:true,assist:true})
        assert.ok(p.s>=s&&Math.hypot(p.x-x,p.s-s)<=43*dt+1e-7)
      }
      assert.equal(p.recoveries,0)
      assert.equal(outside(),false)
      assert.equal(p.passed,w.gates.filter(g=>g.s<=p.s).length)
      assert.equal(p.stalled,0)
    }
  }
})

test('the slope correction needs a slow uphill return, assistance and forward pressure',()=>{
  for(const side of [-1,1]){
    const w={height:(x,s)=>-.35*s-.34*side*x,center:()=>0,width:()=>15,length:150,gates:[]}
    function start(x,speed,input){
      const run=createRun(w),{p}=run
      Object.assign(p,{idle:false,board:true,x:x*side,y:w.height(x*side,0),speed,steer:-side,yaw:-1.31*side,boardYaw:-1.31*side})
      advance(run,100,{assist:true,tuck:true,turn:-side,...input})
      return p.yaw*side
    }
    assert.ok(start(26,0,{})> -1)
    assert.equal(start(26,0,{brake:true}),-1.31)
    assert.equal(start(26,0,{tuck:false}),-1.31)
    assert.equal(start(26,0,{back:true}),-1.31)
    assert.equal(start(26,12,{}),-1.31)
    assert.equal(start(12,0,{}),-1.31)
    assert.ok(start(26,0,{assist:false})< -1.17)
  }
})

test('only sustained attempts to move count towards the recovery hint',()=>{
  const w={height:(x,s)=>.6*s,center:()=>0,width:()=>15,length:200,gates:[]}
  const run=createRun(w),{p}=run
  Object.assign(p,{idle:false,board:true,x:23})
  for(const cancel of [{},{brake:true,tuck:true},{back:true,tuck:true}]){
    advance(run,300,{tuck:true})
    assert.ok(p.stalled>2.2)
    assert.equal(p.recoveries,0)
    run.step(dt,cancel)
    assert.equal(p.stalled,0)
  }
  advance(run,300,{tuck:true})
  assert.equal(p.s,0)
  run.recover()
  assert.equal(p.stalled,0)
  assert.equal(p.x,0)
  advance(run,600,{tuck:true})
  assert.equal(p.stalled,0)
})
