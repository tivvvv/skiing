import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,MeshLambertMaterial,PerspectiveCamera,Vector3} from 'three'
import {createHistory} from '../src/history.js'
import {createReplay} from '../src/replay.js'
import {bindImprint,tracks} from '../src/snowprint.js'
import {course,createRun} from '../src/world.js'
import {viewpoint,compose} from '../src/lens.js'

test('a growing history wraps, reuses frames and keeps a key on each side of its oldest sample',()=>{
  const h=createHistory(8)
  let allocations=0
  const allocate=()=>({n:allocations++})
  assert.equal(h.find(0),-1)
  for(let i=0;i<10000;i++){
    const t=i/143.5
    h.add(t,allocate).index=i
    assert.equal(h.at(h.find(t)).index,i)
    if(t>8){
      assert.ok(h.time(0)<=t-8&&h.time(1)>t-8)
      assert.equal(h.at(h.find(t-3)).index,i-431)
    }
  }
  assert.ok(allocations<1152)
  const n=h.length
  assert.equal(h.add(h.time(n-1),allocate),h.at(n-1))
  assert.equal(h.length,n)
  h.clear()
  h.add(5,allocate)
  h.add(3,allocate)
  assert.equal(h.length,1)
  assert.equal(h.time(0),3)
  assert.ok(allocations<1152)
})

test('replay samples the last eight seconds without modifying the live run or the recorded poses',()=>{
  const r=createReplay(),w=course(0),run=createRun(w),p=run.p
  Object.assign(p,{idle:false,speed:12})
  assert.equal(r.sample(0),undefined)
  for(let i=0;i<=2400;i++){
    run.step(1/120,{assist:true,tuck:true,turn:Math.sin(i/127)})
    r.record(60+i/120,p,1,i/120)
  }
  const live={...p}
  assert.equal(r.start,72)
  assert.equal(r.end,80)
  const first=r.sample(0),last=r.sample(Infinity)
  assert.deepEqual([first.at,first.orbit,last.at,last.orbit],[72,-1,80,1])
  const t=74.375,u=r.sample(t),v=r.sample(t+1/120),mid=r.sample(t+.5/120)
  for(const key of ['x','y','s','boardYaw','flow','load','sink']){
    assert.ok(Math.abs(mid[key]-(u[key]+v[key])*.5)<1e-8)
  }
  last.s=0
  first.x=-10
  for(const t of [80,77,74,79,72,76])r.sample(t)
  assert.deepEqual(r.sample(74.375),u)
  assert.deepEqual(p,live)
  assert.equal(r.sample(80).s,p.s)
  r.clear()
  assert.equal(r.start,0)
  assert.equal(r.end,0)
  assert.equal(r.sample(t),undefined)
})

test('a discontinuous collision is a cut for both the world position and the articulated pose',()=>{
  const r=createReplay(),{p}=createRun(course(0))
  r.record(9,p,1,2)
  Object.assign(p,{x:-2.5,hit:1,speed:3})
  r.record(9.04,p,1,2.04)
  assert.equal(r.sample(9.037).riderTime,9)
  assert.equal(r.sample(9.037).x,0)
  assert.equal(r.sample(9.04).x,-2.5)
})

test('the board eases through a midair deflection without changing the recorded vertical speed',()=>{
  const replay=createReplay(),{p}=createRun(course(0))
  Object.assign(p,{idle:false,time:3,air:1,flight:.32,jump:-5,collision:{at:3,jump:3}})
  replay.record(9,p,1,0)
  p.time=3.06
  replay.record(9.06,p,1,0)
  p.time=3.12
  replay.record(9.12,p,1,0)
  for(const [t,pitch] of [[9,3],[9.12,-5],[9.03,1],[9.06,-1],[9.09,-3],[9,3]]){
    const pose=replay.sample(t)
    assert.ok(Math.abs(pose.pitchSpeed-pitch)<1e-6)
    assert.equal(pose.jump,-5)
    assert.equal(pose.collision.jump,3)
  }
  assert.equal(p.pitchSpeed,undefined)
})

function snowPatch(){
  const scene=new Scene(),material=new MeshLambertMaterial(),shader={uniforms:{},fragmentShader:''}
  bindImprint(material,scene)
  material.onBeforeCompile(shader)
  const {printMap,printCenter,archive,stance}=shader.uniforms
  return {lines:tracks(scene),data:printMap.value.image.data,centre:printCenter.value,archive,stance}
}

test('rewinding restores snow grooves, never draws a future turn and resumes without a seam',()=>{
  const a=snowPatch(),b=snowPatch(),r=createReplay(),{p}=createRun(course(0))
  Object.assign(p,{idle:false,speed:21,snowDepth:.5,carve:.6,board:true})
  let saved
  for(let i=0;i<=720;i++){
    p.s=i*.35
    p.x=Math.sin(i/31)*3
    p.yaw=p.boardYaw=Math.cos(i/31)*.26
    p.air=i>278&&i<301?1:0
    a.lines.stamp(p);b.lines.stamp(p)
    r.record(i/60,p,1,0)
    if(i===360)saved=a.data.slice()
  }
  const go=t=>a.lines.seek(r.sample(t),t,r.frames)
  go(6)
  assert.deepEqual(a.data,saved)
  assert.notDeepEqual(a.centre,b.centre)
  go(7);go(11.2);go(4.1);go(4.7);go(6)
  assert.deepEqual(a.data,saved)
  a.lines.resume()
  assert.deepEqual(a.data,b.data)
  assert.deepEqual(a.centre,b.centre)
  p.s+=.35
  a.lines.stamp(p);b.lines.stamp(p)
  assert.deepEqual(a.data,b.data)
  go(8)
  a.lines.reset();a.lines.resume()
  assert.ok(a.data.every(v=>v===128))
})

test('a slow shutter closes the gap behind the tails without stamping past the playhead',()=>{
  for(const board of [false,true]){
    const {lines,data:fine,archive,stance}=snowPatch()
    const r=createReplay(),{p}=createRun(course(1))
    Object.assign(p,{idle:false,speed:42,board,x:0,yaw:0,boardYaw:0,slip:0,load:1})
    let key
    for(let i=0;i<24;i++){
      p.s=1.75*i
      p.skiStance=board?0:.15+.002*i
      lines.stamp(p)
      r.record(i/24,p,1,0)
      if(i===14)key=fine.slice()
    }
    const live=fine.slice(),history=archive.value.image.data.slice()
    function go(fraction){
      const t=(14+fraction)/24,pose=r.sample(t)
      lines.seek(pose,t,r.frames)
      assert.ok(Math.abs(stance.value.z-(board?0:.178+.002*fraction))<1e-8)
      const x=Math.floor(stance.value.z*40)
      const value=s=>fine[(Math.floor(s*40)&1023)*1024+x]
      for(let s=pose.s-1.5;s<pose.s-.2;s+=.025)assert.ok(value(s)<128)
      assert.equal(value(pose.s+.15),128)
    }
    // The two sweeps overlap, and this step crosses both texture seams.
    go(.98)
    const late=fine.slice()
    go(.12);go(.98)
    assert.deepEqual(fine,late)
    go(0)
    assert.deepEqual(fine,key)
    go(.85)
    lines.resume()
    assert.deepEqual(fine,live)
    assert.deepEqual(archive.value.image.data,history)
    lines.dispose()
  }
})

test('a long stop preserves the approach without leaking a later pole plant',()=>{
  const {lines,data:fine}=snowPatch(),r=createReplay(),{p}=createRun(course(0))
  const start=201.17,hz=60
  const at=i=>start+i/hz
  const go=t=>lines.seek(r.sample(t),t,r.frames)
  const frames=new Map()
  Object.assign(p,{idle:false,x:0,load:1,yaw:0,boardYaw:0,slip:0})
  for(let i=0;i<=42*hz;i++){
    const t=i/hz
    p.s=Math.min(6,t)*20+Math.max(0,t-40)*9
    p.speed=t<6?20:t<=40?0:9
    p.poleContacts=t===37?[{side:1,x:1.2,s:p.s-.5,strength:.95,hit:true}]:null
    lines.stamp(p,at(i))
    r.record(at(i),p,1,0)
    if([34,36,37,40,41,42].includes(t))frames.set(t,fine.slice())
  }
  assert.ok(frames.get(34).some(v=>v<128))
  assert.notDeepEqual(frames.get(36),frames.get(37))
  for(const t of [41,34,37,36,40,34,41,37]){
    go(start+t-1e-11)
    assert.deepEqual(fine,frames.get(t))
  }
  go(start+37-.001)
  assert.deepEqual(fine,frames.get(36))
  lines.resume()
  assert.deepEqual(fine,frames.get(42))
  lines.reset()
  r.clear()
  p.speed=0
  for(let i=0;i<3;i++){
    r.record(at(40*hz+i),p,1,0)
    lines.stamp(p,at(40*hz+i))
  }
  go(at(40*hz))
  assert.ok(fine.every(v=>v===128))
  lines.dispose()
})

test('slow strokes keep their spacing when approached from either direction at high refresh rates',()=>{
  const {lines,data}=snowPatch(),r=createReplay(),{p}=createRun(course(1))
  Object.assign(p,{idle:false,load:1,board:true,speed:5,x:0,carve:.6,slip:0})
  const hz=144,frames=new Map()
  for(let i=0;i<=28*hz;i++){
    const t=i/hz
    p.s=5*t
    p.x=.5*Math.sin(t*3)
    p.yaw=p.boardYaw=.3*Math.cos(t*3)
    lines.stamp(p,t)
    r.record(t,p,1,0)
    if([20,21,25,27,28].includes(t))frames.set(t,data.slice())
  }
  for(const t of [20,21,25,27,21,20,27,25]){
    lines.seek(r.sample(t),t,r.frames)
    assert.deepEqual(data,frames.get(t))
  }
  lines.resume()
  assert.deepEqual(data,frames.get(28))
  lines.dispose()
})

test('the orbit travels from behind to ahead with a stable focus and clearance across all slopes',()=>{
  const camera=new PerspectiveCamera(42,1,.12,35000)
  for(const i of [0,1])for(const board of [false,true]){
    const w=course(i),r=createReplay(),run=createRun(w),p=run.p
    Object.assign(p,{speed:12,idle:false,board})
    for(let j=0;j<=960;j++){
      run.step(1/120,{assist:true,tuck:true,jump:j===424,turn:.28*Math.sin(j/94)})
      r.record(j/120,p,1,1)
    }
    const view=viewpoint(4,p)
    for(let j=0;j<=480;j++){
      const pose=r.sample(j/60)
      compose(camera,w,pose,view,840,390)
      camera.updateMatrixWorld()
      const {x,y,z}=camera.position
      assert.ok(y>=w.height(x,-z)+.37)
      const focus=new Vector3(pose.x,pose.y-pose.sink+.79,-pose.s).project(camera)
      assert.ok(Math.abs(focus.x)<.33&&Math.abs(focus.y)<.36)
      const forward=(x-pose.x)*Math.sin(pose.pan)-(z+pose.s)*Math.cos(pose.pan)
      if(j===0)assert.ok(forward< -2)
      if(j===480)assert.ok(forward>2)
    }
  }
})

test('a continuous impact still interpolates the boots and the rig, with a single smooth camera pan',()=>{
  const r=createReplay(),{p}=createRun(course())
  Object.assign(p,{speed:24,idle:false})
  for(let i=0;i<=120;i++){
    if(i===60)Object.assign(p,{yaw:-1.32,hit:1,speed:7})
    if(i<60)p.s+=.4
    else p.x-=.1
    r.record(i/60,p,1,i/60)
  }
  const mid=r.sample(59.5/60)
  assert.equal(mid.riderTime,59.5/60)
  assert.ok(Math.abs(mid.x+.05)<1e-8)
  let last=0
  for(let i=0;i<=120;i++){
    const {pan}=r.sample(i/60)
    assert.ok(pan<=last+1e-8&&last-pan<.06)
    last=pan
  }
  assert.ok(Math.abs(last+1.32)<1e-8)
})

test('the sprint posture scrubs continuously across changes of pressure',()=>{
  const replay=createReplay(),{p}=createRun(course())
  for(const [t,sprint] of [[0,0],[.2,.8],[.4,.2]]){
    p.sprint=sprint
    replay.record(t,p,1,0)
  }
  assert.ok(Math.abs(replay.sample(.3).sprint-.5)<1e-8)
  assert.equal(replay.sample(.1).sprint,.4)
})
