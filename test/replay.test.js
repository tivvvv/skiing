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
  const r=createReplay(),w=course(3),run=createRun(w),p=run.p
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

test('rewinding restores snow grooves, never draws a future turn and resumes without a seam',()=>{
  function create(){
    const scene=new Scene(),material=new MeshLambertMaterial(),shader={uniforms:{},fragmentShader:''}
    bindImprint(material,scene)
    material.onBeforeCompile(shader)
    const data=shader.uniforms.printMap.value.image.data
    return {lines:tracks(scene),data,centre:shader.uniforms.printCenter.value}
  }
  const a=create(),b=create(),r=createReplay(),{p}=createRun(course(3))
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

test('the orbit travels from behind to ahead with a stable focus and clearance across all slopes',()=>{
  const camera=new PerspectiveCamera(42,1,.12,35000)
  for(let i=0;i<4;i++){
    const w=course(i),r=createReplay(),run=createRun(w),p=run.p
    Object.assign(p,{speed:12,idle:false,board:i%2===0})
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
