import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Vector3} from 'three'
import {fieldView,frameWildlife} from '../src/fieldlens.js'
import {herdPose} from '../src/wildlife.js'
import {animal,blink} from '../src/fauna.js'
import {adjustLens,expose} from '../src/lens.js'
import {mountain} from '../src/range.js'
import {createReplay} from '../src/replay.js'

const world=mountain()
const trigger=42
function trip(site,{hz=60,end=5,clock=78,offset=0}={}){
  const replay=createReplay()
  const event={id:site.id,at:trigger}
  const angle=Math.atan((world.track(site,site.s+6)-world.track(site,site.s-6))/12)
  for(let i=-hz;i<=Math.round(hz*end);i++){
    const t=i/hz,d=31*t-45
    const x=site.x+d*Math.sin(angle)+offset,s=site.s+d*Math.cos(angle)
    const p={x,s,y:world.height(x,s),speed:31,time:trigger+t,sink:.017,yaw:angle,encounter:i<0?null:event}
    replay.record(clock+t,p,1,t)
  }
  return replay
}

test('only an actual encounter in the visible part of free exploration offers a wildlife lens',()=>{
  const [site]=world.habitats
  const replay=trip(site)
  assert.equal(fieldView(world,createReplay()),null)
  assert.equal(fieldView({...world,explore:false},replay),null)
  assert.equal(fieldView({...world,session:{}},replay),null)
  assert.equal(fieldView(world,trip(site,{offset:240})),null)
  assert.equal(fieldView(world,trip(site,{end:-.16})),null)
  assert.equal(fieldView(world,trip(site,{end:14})),null)
  assert.equal(fieldView(world,trip({...site,id:'unseen'})),null)
  const early=trip(site,{end:.1}),a=fieldView(world,early)
  assert.equal(a.at,early.end)
  assert.ok(a.start<a.at&&a.end===a.at)
  const late=trip(site,{end:9.4}),b=fieldView(world,late)
  assert.ok(late.start<=b.start&&b.start<=b.at&&b.at<=b.end&&b.end<=late.end)
  assert.equal(late.sample(b.at).encounter.id,site.id)
})

test('the selected alert pose uses a recorded film time and favors open eyes',()=>{
  const site=world.habitats[0]
  let clock=10
  while(blink(clock+.37)<.95)clock+=.005
  for(const hz of [24,60,144]){
    const replay=trip(site,{hz,clock}),view=fieldView(world,replay)
    assert.equal(view.index,6)
    assert.equal(view.site,site)
    assert.equal(replay.frames.time(replay.frames.find(view.at)),view.at)
    assert.ok(view.at-clock>.2&&view.at-clock<.61)
    assert.ok(blink(view.at)<.1)
    assert.ok(view.start<clock&&view.end>clock+2.7)
  }
})

test('all six glades keep the animated lead animal in frame on the approach and through the bounds',()=>{
  const camera=new PerspectiveCamera(45,1,.12,35000)
  const point=new Vector3()
  for(const site of world.habitats){
    const replay=trip(site),view=fieldView(world,replay)
    const {root,pose}=animal(site.kind)
    const mesh=root.children[0],fox=site.kind==='fox'
    for(const t of [view.start,view.at,79,79.4,79.9,80.65,view.end]){
      const p=replay.sample(t),q=herdPose(world,site,0,p)
      root.position.set(q.x,q.y-(fox?.018:.037),-q.s)
      root.rotation.set(q.pitch,-q.yaw,q.roll,'YXZ')
      root.scale.setScalar(fox?1.23:1.056)
      pose(p.at,q.speed,q.alert)
      root.updateMatrixWorld(true)
      for(const [w,h] of [[3840,2160],[390,844]]){
        const depth=frameWildlife(camera,world,p,view,w,h)
        camera.updateMatrixWorld()
        assert.ok(depth>view.near&&depth<view.far)
        let low=1,high=-1,edge=0
        for(let j=0;j<mesh.geometry.attributes.position.count;j++){
          mesh.getVertexPosition(j,point).applyMatrix4(mesh.matrixWorld).project(camera)
          low=Math.min(low,point.y)
          high=Math.max(high,point.y)
          edge=Math.max(edge,Math.abs(point.x),Math.abs(point.y))
        }
        assert.ok(edge<1,site.id+' '+t+' '+edge)
        if(t===view.at&&w>h)assert.ok((high-low)/2>.53,site.id)
      }
    }
  }
})

test('dragging and zooming clear the slope, including on rewind and aperture sampling',()=>{
  const camera=new PerspectiveCamera(45,1,.12,35000)
  for(const site of world.habitats){
    const replay=trip(site),view=fieldView(world,replay)
    const render=t=>frameWildlife(camera,world,replay.sample(t),view,3840,2160)
    const depth=render(view.at)
    const eye=camera.position.clone(),matrix=camera.projectionMatrix.clone()
    const target=camera.getWorldDirection(new Vector3()).multiplyScalar(depth).add(eye)
    const uv=target.clone().project(camera)
    expose(camera,depth,12,()=>{
      camera.updateMatrixWorld()
      assert.ok(uv.distanceTo(target.clone().project(camera))<1e-8)
    })
    render(view.end);render(view.start)
    assert.equal(render(view.at),depth)
    assert.ok(eye.equals(camera.position)&&matrix.equals(camera.projectionMatrix))
    for(const k of [.01,100])for(let i=0;i<16;i++){
      adjustLens(view,Math.PI/8,-4,k)
      assert.equal(view.radius,k<1?view.near:view.far)
      assert.ok(Number.isFinite(render(view.at)))
      const e=camera.position
      assert.ok(e.y>world.height(e.x,-e.z)+.2)
      const q=herdPose(world,site,0,replay.sample(view.at))
      for(let j=1;j<50;j++){
        const t=j/50
        const snow=world.height(q.x+t*(e.x-q.x),q.s-t*(q.s+e.z))
        assert.ok((q.y+.092)*(1-t)+e.y*t>snow)
      }
    }
  }
})

test('slow motion follows interpolated herd time between the same pair of recorded frames',()=>{
  const camera=new PerspectiveCamera(45,1,.12,35000)
  const replay=trip(world.habitats[0],{hz:24}),view=fieldView(world,replay)
  function eye(t){
    frameWildlife(camera,world,replay.sample(t),view,3840,2160)
    return camera.position.clone()
  }
  const a=eye(80),b=eye(80+1/24),centre=eye(80+1/48)
  assert.ok(centre.distanceTo(a.clone().lerp(b,.5))<.004)
  assert.ok(centre.distanceTo(a)>.035)
  assert.ok(centre.equals(eye(80+1/48)))
})

test('the low orbit clears nearby companions and keeps the fox brush outside the near plane',()=>{
  const camera=new PerspectiveCamera(45,1,.12,35000)
  for(const site of world.habitats){
    const replay=trip(site),base=fieldView(world,replay)
    const p=replay.sample(base.at)
    const q=herdPose(world,site,0,p),second=herdPose(world,site,1,p)
    const bearing=Math.atan2(second.x-q.x,q.s-second.s)
    const view={...base}
    adjustLens(view,bearing-view.angle,-1,100)
    frameWildlife(camera,world,p,view,3840,2160)
    const e=camera.position
    const t=Math.hypot(second.x-q.x,second.s-q.s)/Math.hypot(e.x-q.x,e.z+q.s)
    assert.ok(t>0&&t<1)
    assert.ok((q.y+.092)*(1-t)+t*e.y>second.y+(site.kind==='fox'?.8:1.85))
    if(site.kind!=='fox')continue
    const {root,pose}=animal('fox'),v=new Vector3(),mesh=root.children[0]
    root.position.set(q.x,q.y-.018,-q.s)
    root.rotation.set(q.pitch,-q.yaw,q.roll,'YXZ')
    root.scale.setScalar(1.23)
    pose(p.at,q.speed,q.alert)
    root.updateMatrixWorld(true)
    for(let j=0;j<24;j++){
      adjustLens(view,Math.PI/12,0,.01)
      frameWildlife(camera,world,p,view,3840,2160)
      camera.updateMatrixWorld()
      for(let i=0;i<mesh.geometry.attributes.position.count;i++){
        mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld).applyMatrix4(camera.matrixWorldInverse)
        assert.ok(-v.z>camera.near+.06)
      }
    }
  }
})
