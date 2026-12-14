import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Vector3} from 'three'
import {lodgeSites} from '../src/lodges.js'
import {lodgeBoundary} from '../src/obstacles.js'
import {course,createRun} from '../src/world.js'
import {createReplay} from '../src/replay.js'
import {adjustLens,compose,expose,exportRatio,viewpoint} from '../src/lens.js'

const focus=p=>new Vector3(p.x,p.y-p.sink+.79,-p.s)

test('all six photo presets keep the rider in frame and the eye above the snow',()=>{
  const camera=new PerspectiveCamera(42,1,.12,35000)
  for(let index=0;index<4;index++){
    const world=course(index)
    for(let s=0;s<world.length;s+=36){
      const x=world.center(s)+7*Math.sin(s/100),carve=Math.cos(s/61)
      const p={s,x,y:world.height(x,s),sink:index===3?.23:0,carve,yaw:.67*carve}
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
  const replay=createReplay(),world=course(3)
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
  for(let i=0;i<3;i++){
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

test('export retains viewport proportions under the pixel budget and hardware dimension limit',()=>{
  assert.equal(exportRatio(1920,1080,false,8192),2)
  assert.equal(exportRatio(390,844,true,4096),2560/844)
  for(const mobile of [true,false])for(const limit of [2048,8192]){
    for(const [w,h] of [[450,840],[320,320],[1920,3840],[7680,4320]]){
      const r=exportRatio(w,h,mobile,limit),width=Math.floor(w*r),height=Math.floor(h*r)
      assert.ok(Math.max(width,height)<=Math.min(limit,mobile?2560:3840))
      assert.ok(width*height<=(mobile?3686400:8294400))
      assert.ok(Math.abs((width/height)/(w/h)-1)<.001)
    }
  }
})

test('photo orbits lift over a porch, keep the rider in focus and revisit the same frame',()=>{
  const camera=new PerspectiveCamera(),world=course(1)
  world.lodges=lodgeSites(world).map(({x,s})=>lodgeBoundary(x,s,world.height(x,s)))
  const run=createRun(world,world.lodges),{p}=run,replay=createReplay()
  Object.assign(p,{idle:false,speed:4})
  for(let i=0;i<23*120;i++){
    run.step(1/120,{tuck:true,assist:true,turn:i>=17.3*120&&i<18.8*120?1:0})
    if(i%2)replay.record(p.time,p,1,p.time)
  }
  const pose=replay.sample(20.42)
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
        render(replay.sample(20.3+j/60))
        if(last)assert.ok(last.angleTo(camera.quaternion)<.11)
        last=camera.quaternion.clone()
      }
      render(pose)
      assert.ok(saved.equals(camera.matrixWorld))
    }
  }
})
