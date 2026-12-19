import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Raycaster,Scene,Vector3} from 'three'
import {composition} from '../src/composition.js'
import {mountain} from '../src/range.js'
import {viewpoint,adjustLens,compose} from '../src/lens.js'
import {fieldView,frameWildlife} from '../src/fieldlens.js'
import {createReplay} from '../src/replay.js'
import {landmarks} from '../src/landmarks.js'

const world=mountain()
const formats=[[1440,810],[390,844]]
const lens=()=>new PerspectiveCamera(42,1,.12,35000)
const xyz=q=>new Vector3(q.x,q.y,-q.s)

test('all 16 scenic subjects reach three stars from a piste using the normal studio lens',()=>{
  const approach={
    gate:123,summit:780,needles:825,belfry:1110,towers:1295,upperfalls:1465,
    rail:1940,pine:2595,saddle:2725,mill:3080,blue:3455,rest:3990,echo:4605,
    east:4685,bell:4975,water:5940
  }
  const camera=lens(),scene=new Scene()
  const scenery=landmarks(scene,world)
  for(const site of world.places){
    const s=approach[site.id]
    const x=t=>world.trails(t)[site.lane]
    const yaw=Math.atan((x(s+6)-x(s-6))/12)
    const pose={x:x(s),s,y:world.height(x(s),s),speed:25,sink:.1,yaw}
    scenery.update(pose,0,0)
    scene.updateMatrixWorld(true)
    const group=scene.getObjectByName('Landmark '+site.id)
    for(const [w,h] of formats){
      let shot
      // Use two orbit presets and short arrow-key nudges, without ever
      // placing a free camera on the mountain.
      search:for(const preset of [0,3])for(const right of [0,-6,-12,-18])for(const up of [0,-6,-12]){
        const view=viewpoint(preset,pose,null,world)
        adjustLens(view,right*.038,up*.021,1)
        compose(camera,world,pose,view,w,h)
        shot=composition(camera,world,pose)
        if(shot?.site===site&&shot.score===3)break search
      }
      assert.equal(shot?.site,site,site.id+' '+w)
      assert.equal(shot.score,3,site.id+' '+w)
      const projected=xyz(shot.point).project(camera)
      assert.ok(Math.max(Math.abs(projected.x),Math.abs(projected.y))<.6)
      assert.ok(projected.z>-1&&projected.z<1)
      assert.deepEqual(composition(camera,world,pose),shot)
      // Protect against an anchor drifting into empty space if a landmark
      // is moved or rebuilt. The ice sheet belongs to the terrain itself.
      if(site.kind==='lake'&&Math.abs(shot.point.y-world.height(shot.point.x,shot.point.s))<.01)continue
      const ray=new Raycaster(camera.position,xyz(shot.point).sub(camera.position).normalize())
      assert.ok(group.visible&&ray.intersectObject(group,true).length,site.id)
    }
  }
})

test('a tight train portrait uses the film clock and disappears when the cars have passed',()=>{
  const site=world.places.find(o=>o.kind==='viaduct')
  const range={...world,places:[site]}
  const pose={x:site.x,s:site.s,time:0,at:125/16}
  const target=new Vector3(site.x,world.height(site.x,site.s)+27.3,-site.s)
  const camera=new PerspectiveCamera(42,16/9,.12,35000)
  camera.position.copy(target).add(new Vector3(0,1,22))
  camera.lookAt(target)
  const shot=composition(camera,range,pose)
  assert.equal(shot.site,site)
  assert.ok(xyz(shot.point).distanceTo(target)<1e-6)
  assert.equal(composition(camera,range,{...pose,at:0}),null)
  assert.deepEqual(composition(camera,range,{...pose,time:170}),shot)
})

test('a bell tower rewards scale and centering, rejecting clipped, inverted and snow-hidden views',()=>{
  const site=world.places.find(o=>o.id==='belfry')
  const range={...world,places:[site]}
  const x=site.x+22,s=site.s+7,target=new Vector3(x,world.height(x,s)+8.3,-s)
  const camera=new PerspectiveCamera(45,16/9,.1,400)
  const pose={x:site.x,s:site.s,y:world.height(site.x,site.s)}
  function at(distance){
    camera.position.copy(target).add(new Vector3(0,distance*.3,distance))
    camera.lookAt(target)
    return composition(camera,range,pose)
  }
  assert.equal(at(240),null)
  assert.equal(at(130).score,1)
  assert.equal(at(92).score,2)
  assert.equal(at(50).score,3)
  camera.setViewOffset(1000,560,360,0,1000,560)
  assert.equal(composition(camera,range,pose).score,2)
  camera.setViewOffset(1000,560,520,0,1000,560)
  assert.equal(composition(camera,range,pose),null)
  camera.clearViewOffset()
  const blocked={...range,height:(a,b)=>world.height(a,b)+(Math.abs(b-s+20)<2?40:0)}
  assert.equal(composition(camera,blocked,pose),null)
  camera.rotateY(Math.PI)
  assert.equal(composition(camera,range,pose),null)
  assert.equal(at(4),null)
  assert.equal(composition(camera,{explore:false},pose),null)
})

test('the ice score requires a visible part of the lake and respects the lens clip planes',()=>{
  const site=world.places.find(o=>o.kind==='lake')
  const camera=lens(),pose={x:0,y:world.lake.y,s:world.lake.s}
  camera.position.copy(xyz(pose)).add(new Vector3(0,32,10))
  camera.lookAt(xyz(pose))
  const shot=composition(camera,world,pose)
  assert.equal(shot.site,site)
  assert.equal(shot.score,3)
  assert.ok(Math.abs(shot.point.y-world.height(shot.point.x,shot.point.s))<1e-7)
  camera.far=10
  camera.updateProjectionMatrix()
  assert.equal(composition(camera,world,pose),null)
  camera.far=1000
  camera.updateProjectionMatrix()
  camera.rotateX(Math.PI)
  assert.equal(composition(camera,world,pose),null)
})

test('all six families can be framed before the alert and in flight at the actual replay time',()=>{
  const camera=lens()
  for(const site of world.habitats){
    const replay=createReplay()
    const p={yaw:0}
    for(let i=0;i<=300;i++){
      p.time=10+i/60
      p.s=site.s-59+i*.4
      p.x=world.track(site,p.s)
      p.y=world.height(p.x,p.s)
      world.alertHerd(p)
      replay.record(p.time+32,p,1,0)
    }
    const view=fieldView(world,replay)
    assert.equal(view.site,site)
    for(const [w,h] of formats){
      function at(t){
        const pose=replay.sample(t)
        frameWildlife(camera,world,pose,view,w,h)
        const shot=composition(camera,world,pose,site)
        assert.equal(shot?.site,site)
        assert.equal(shot.score,3)
        const ordinary=composition(camera,world,pose)
        if(pose.encounter)assert.deepEqual(ordinary,shot)
        else assert.notEqual(ordinary?.site,site)
        return shot
      }
      assert.equal(replay.sample(view.start).encounter,undefined)
      const start=at(view.start)
      const alert=at(view.at)
      const late=at(view.end)
      assert.ok(xyz(late.point).distanceTo(xyz(alert.point))>10)
      assert.deepEqual(at(view.start),start)
      assert.deepEqual(at(view.at),alert)
    }
  }
})
