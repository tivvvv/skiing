import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Vector3} from 'three'
import {lodgeSites} from '../src/lodges.js'
import {lodgeBoundary} from '../src/obstacles.js'
import {course,createRun} from '../src/world.js'
import {createReplay} from '../src/replay.js'
import {adjustLens,compose,expose,panShot,viewpoint} from '../src/lens.js'

const focus=p=>new Vector3(p.x,p.y-p.sink+.79,-p.s)

test('all six photo presets keep the rider in frame and the eye above the snow',()=>{
  const camera=new PerspectiveCamera(42,1,.12,35000)
  for(const index of [0,1])for(const sink of [0,.23]){
    const world=course(index)
    for(let s=0;s<world.length;s+=36){
      const x=world.center(s)+7*Math.sin(s/100),carve=Math.cos(s/61)
      const p={s,x,y:world.height(x,s),sink,carve,yaw:.67*carve}
      for(let i=0;i<6;i++)for(const [w,h] of [[1600,900],[390,844]]){
        const view=viewpoint(i,p)
        const d=compose(camera,world,p,view,w,h)
        camera.updateMatrixWorld()
        const centre=focus(p),eye=camera.position
        assert.ok(eye.y>world.height(eye.x,-eye.z)+.37)
        assert.ok(Math.abs(centre.distanceTo(eye)-d)<1e-7)
        const uv=centre.project(camera)
        assert.ok(Math.abs(uv.x)<.33&&Math.abs(uv.y)<.36&&Math.abs(uv.z)<1)
      }
    }
  }
})

test('the aerial shot holds an S turn in frame, independent of seek order or the current edge',()=>{
  const camera=new PerspectiveCamera(42,1,.12,35000)
  const replay=createReplay(),world=course(0)
  for(let j=0;j<=480;j++){
    const t=j/60,s=530+t*25,x=7*Math.sin(2.3*t)
    replay.record(t,{x,s,y:world.height(x,s),yaw:.58*Math.cos(2.3*t),carve:Math.sin(2.3*t),sink:.15},1,t)
  }
  const shot=viewpoint(5,replay.sample(2),replay,world)
  function render(t,view=shot,w=1440,h=810){
    const pose=replay.sample(t)
    const distance=compose(camera,world,pose,view,w,h)
    camera.updateMatrixWorld()
    const depth=-focus(pose).applyMatrix4(camera.matrixWorldInverse).z
    assert.ok(Math.abs(distance-depth)<1e-8)
    const uv=focus(pose).project(camera)
    assert.ok(Math.abs(uv.x)<.45&&Math.abs(uv.y)<.44)
    return camera.matrixWorld.clone()
  }
  for(const [w,h] of [[1440,810],[390,844],[568,320]]){
    let rotation
    for(let i=0;i<=240;i++){
      render(i/30,shot,w,h)
      if(rotation)assert.ok(rotation.angleTo(camera.quaternion)<.005)
      rotation=camera.quaternion.clone()
    }
  }
  const before=render(6.25)
  const behind=focus(replay.sample(4.25)).project(camera)
  assert.ok(Math.abs(behind.x)<1&&Math.abs(behind.y)<1)
  assert.ok(behind.y>focus(replay.sample(6.25)).project(camera).y+.4)
  render(.41)
  render(8)
  assert.ok(before.equals(render(6.25,viewpoint(5,replay.sample(3),replay,world))))
})

test('aerial zoom has a separate range and a short recording can start at the forest edge',()=>{
  const camera=new PerspectiveCamera(),replay=createReplay(),world=course(1)
  const s=150,x=world.center(s)+world.width(s)
  const p={x,s,y:world.height(x,s),yaw:0,sink:0,carve:0}
  replay.record(1,p,1,0)
  const still=viewpoint(5,p,replay,world)
  assert.ok(Number.isFinite(compose(camera,world,p,still,320,480)))
  replay.record(1.06,{...p,s:s+1},1,.06)
  const pose=replay.sample(1.03),view=viewpoint(5,pose,replay,world)
  compose(camera,world,pose,view,1280,720)
  assert.ok(camera.position.x<x)
  assert.ok(view.tilt>still.tilt)
  for(const [scale,limit] of [[10,112],[.01,16]]){
    adjustLens(view,1,.1,scale)
    assert.equal(view.radius,limit)
    assert.ok(Number.isFinite(compose(camera,world,pose,view,320,480)))
  }
})

test('a distant low aerial lens clears the forest canopy when crossing an uphill ridge',()=>{
  const camera=new PerspectiveCamera()
  for(const i of [0,1]){
    const world=course(i)
    for(const s of [325,745,1120]){
      const x=world.center(s),p={s,x,y:world.height(x,s),sink:.06}
      const view=viewpoint(5,p)
      adjustLens(view,-view.angle,-10,10)
      for(let j=0;j<12;j++){
        compose(camera,world,p,view,1280,720)
        const eye=camera.position
        assert.ok(eye.y-world.height(eye.x,-eye.z)>20)
        adjustLens(view,Math.PI/6,0,1)
      }
    }
  }
})

test('a low angle clears a ridge in front of the boots and both zoom limits are stable',()=>{
  const camera=new PerspectiveCamera(),world={height:(x,s)=>1.8*Math.exp(-((s+10)**2)/5)}
  const p={x:0,y:0,s:0,sink:0,carve:0,yaw:0}
  const view=viewpoint(0,p)
  adjustLens(view,-view.angle,-10,200)
  assert.deepEqual([view.radius,view.tilt],[23,-.62])
  compose(camera,world,p,view,1440,900)
  for(let i=1;i<=100;i++){
    const t=i/100
    assert.ok(.27*(1-t)+camera.position.y*t>world.height(0,-camera.position.z*t)+.12)
  }
  adjustLens(view,9,20,.01)
  assert.deepEqual([view.radius,view.tilt],[2.35,1.48])
  assert.ok(Number.isFinite(compose(camera,world,p,view,390,844)))
})

test('aperture shifts preserve the off-axis focal plane, blur distance and restore the lens on error',()=>{
  const p={s:590,x:6,y:13,sink:.21,carve:-.84,yaw:.69}
  const camera=new PerspectiveCamera()
  const d=compose(camera,{height:()=>13},p,viewpoint(0,p),1400,900)
  camera.updateMatrixWorld()
  const pos=camera.position.clone(),projection=camera.projectionMatrix.clone()
  const point=focus(p),far=point.clone().lerp(pos,-14)
  const centre=point.clone().project(camera),back=far.clone().project(camera)
  let samples=0
  expose(camera,d,32,i=>{
    assert.equal(i,samples++)
    camera.updateMatrixWorld()
    assert.ok(centre.distanceTo(point.clone().project(camera))<1e-8)
    assert.ok(back.distanceTo(far.clone().project(camera))>.0001)
  })
  assert.equal(samples,32)
  assert.throws(()=>expose(camera,d,16,()=>{throw Error('Abort')}),/Abort/)
  assert.ok(camera.position.equals(pos))
  assert.ok(camera.projectionMatrix.equals(projection))
})

test('tracking keeps the collar fixed while terrain moves in a bounded exposure on every lens',()=>{
  const camera=new PerspectiveCamera(),world=course(0),replay=createReplay()
  for(let i=0;i<=600;i++){
    const t=i/60,s=t*32,x=3*Math.sin(t),y=world.height(x,s)
    replay.record(t,{s,x,y,sink:.15,yaw:.08,carve:.4,speed:32,flip:9*t,spin:7*t},1,t)
  }
  const track=(p,target)=>target.set(p.x+.42*Math.sin(p.spin),p.y+.59*Math.cos(p.flip),-p.s+.51*Math.sin(p.flip))
  for(const t of [replay.start,5.22,replay.end])for(const portrait of [true,false]){
    const pose=replay.sample(t)
    for(let i=0;i<6;i++){
      const d=compose(camera,world,pose,viewpoint(i,pose,replay,world),1280,720)
      const lens=camera.position.clone(),projection=camera.projectionMatrix.clone()
      camera.updateMatrixWorld()
      const collar=track(pose,new Vector3()).project(camera)
      let last=-1,first,travel=0
      const point=focus(pose).add(new Vector3(0,-2,0))
      const frame={replay,portrait,pose,track}
      panShot(camera,d,16,(sample,p)=>{
        assert.ok(p.at>last&&p.at>=replay.start&&p.at<=replay.end)
        assert.ok(Math.abs(p.at-pose.at)<=.012)
        last=p.at
        camera.updateMatrixWorld()
        const lock=track(p,new Vector3()).project(camera)
        assert.ok(collar.distanceTo(lock)<1e-9)
        const uv=point.clone().project(camera)
        if(!sample)first=uv
        travel+=uv.distanceTo(first)
      },frame)
      assert.ok(travel>.001)
      assert.throws(()=>panShot(camera,d,16,()=>{throw Error('Abort')},frame),/Abort/)
      assert.ok(camera.position.equals(lens)&&camera.projectionMatrix.equals(projection))
    }
  }
  assert.equal(replay.frames.length,601)
})

test('the shutter speeds up on a spin and ignores a wrap or a displacement on collision',()=>{
  const camera=new PerspectiveCamera()
  const pose={x:0,s:0,y:0,sink:0,yaw:0,speed:32,at:.5}
  const d=compose(camera,{height:()=>0},pose,viewpoint(0,pose),1280,720)
  function run(angle,hit=false){
    const replay={start:0,end:1,sample(at){
      const t=at-pose.at
      return {...pose,at,x:hit&&t>0?2:0,s:32*t,spin:angle(t)}
    }}
    const times=[]
    const track=(p,target)=>target.copy(focus(p))
    panShot(camera,d,32,(i,p)=>{
      assert.equal(p.x,0)
      times.push(p.at)
    },{replay,pose,track})
    return times
  }
  const straight=run(()=>0)
  assert.deepEqual(run(t=>t<0?Math.PI*2:0),straight)
  assert.ok(run(t=>12*t)[0]>straight[0])
  assert.equal(run(()=>0,true).at(-1),pose.at)
})

test('photo orbits lift over a porch, keep the rider in focus and revisit the same frame',()=>{
  const camera=new PerspectiveCamera(),world=course(0)
  world.lodges=lodgeSites(world).map(({x,s})=>lodgeBoundary(x,s,world.height(x,s)))
  const run=createRun(world,world.lodges),{p}=run,replay=createReplay()
  Object.assign(p,{idle:false,speed:4})
  for(let i=0;i<29*120;i++){
    run.step(1/120,{tuck:true,assist:true,turn:i>=21.15*120&&i<22.70*120?1:0})
    if(i%2)replay.record(p.time,p,1,p.time)
  }
  const pose=replay.sample(26.14)
  assert.ok(pose.hit>0)
  const house=world.lodges[0],dir=new Vector3(),eye=camera.position
  for(let i=0;i<6;i++){
    const view=viewpoint(i,pose,replay,world)
    for(const [w,h] of [[1280,760],[390,844]]){
      const render=p=>{
        const distance=compose(camera,world,p,view,w,h)
        camera.updateMatrixWorld()
        const centre=focus(p)
        assert.ok(Math.abs(-centre.clone().applyMatrix4(camera.matrixWorldInverse).z-distance)<1e-7)
        for(let j=0;j<=60;j++){
          dir.lerpVectors(centre,eye,j/60)
          const y=dir.y-house.y
          const x=Math.abs(dir.x-house.x),s=Math.abs(dir.z+house.s)
          assert.ok(y>house.height||x>house.halfWidth||s>house.halfDepth)
          assert.ok(y<house.eave||y>house.height||x>house.roofWidth||s>house.roofDepth)
        }
      }
      render(pose)
      const saved=camera.matrixWorld.clone()
      let last
      for(let j=-60;j<=96;j++){
        render(replay.sample(26.02+j/60))
        if(last)assert.ok(last.angleTo(camera.quaternion)<.11)
        last=camera.quaternion.clone()
      }
      render(pose)
      assert.ok(saved.equals(camera.matrixWorld))
    }
  }
})

test('the aerial finish stays uphill of the racer for the whole replay, even in portrait',()=>{
  const camera=new PerspectiveCamera(42,1,.12,35000)
  for(const index of [0,1]){
    const replay=createReplay(),world=course(index)
    for(let i=0;i<=240;i++){
      const t=i/30,s=world.length-32*(8-t),x=world.center(s)
      replay.record(t,{x,s,y:world.height(x,s),yaw:0,sink:0},1,t)
    }
    const view=viewpoint(5,replay.sample(0),replay,world)
    for(const [w,h] of [[1280,720],[390,844]]){
      for(let i=0;i<=120;i++){
        const p=replay.sample(i/15)
        compose(camera,world,p,view,w,h)
        camera.updateMatrixWorld()
        assert.ok(camera.position.z>-p.s+8)
        const uv=focus(p).project(camera)
        assert.ok(Math.abs(uv.x)<.55&&Math.abs(uv.y)<.55)
      }
    }
  }
})
