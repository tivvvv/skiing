import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,Vector3,PerspectiveCamera} from 'three'
import {eagles} from '../src/eagle.js'
import {mountain} from '../src/range.js'
import {cameraRig} from '../src/camera.js'
import {createRun} from '../src/world.js'
import {createRider} from '../src/rider.js'

const world=mountain()
const here=(s,x=0)=>({s,x,y:world.height(x,s)})
const visible=scene=>scene.children.filter(o=>o.visible)

test('the flock shares body and wing geometry, with no scene residue after release',()=>{
  const scene=new Scene()
  const empty=eagles(scene,{explore:false})
  empty.update(here(80),5,0)
  empty.dispose()
  assert.equal(scene.children.length,0)
  const flock=eagles(scene,world)
  flock.update(here(80),5,0)
  assert.equal(visible(scene).length,2)
  const meshes=new Set(),materials=new Set()
  for(const bird of visible(scene)){
    let triangles=0
    bird.traverse(m=>{
      meshes.add(m.geometry)
      materials.add(m.material)
      triangles+=m.geometry.index.count/3
    })
    assert.ok(triangles<8000)
  }
  assert.equal(meshes.size,3)
  assert.equal(materials.size,1)
  for(const g of meshes){
    const {position,color,normal}=g.attributes
    assert.ok(g.index.array.every(i=>i<position.count))
    assert.equal(color.count,position.count)
    assert.ok(position.array.every(Number.isFinite))
    assert.ok(normal.array.every(Number.isFinite))
  }
  let disposed=0
  for(const item of [...meshes,...materials])item.addEventListener('dispose',()=>disposed++)
  flock.dispose()
  assert.equal(disposed,4)
  assert.equal(scene.children.length,0)
})

test('wing poses, banking and shadows survive weather changes, teleports and seeks',()=>{
  const scene=new Scene(),flock=eagles(scene,world)
  function frame(t,weather=0){
    flock.update(here(80),t,weather)
    scene.updateMatrixWorld(true)
    return visible(scene).map(b=>{
      const data=[]
      b.traverse(m=>data.push([...m.matrixWorld.elements,m.castShadow]))
      return data
    })
  }
  const initial=frame(1.4)
  const first=visible(scene)[0],shoulder=first.children[0],wrist=shoulder.children[0]
  const angles=[shoulder.rotation.z,wrist.rotation.z]
  frame(1.56)
  assert.ok(Math.abs(shoulder.rotation.z-angles[0])>.1)
  assert.ok(Math.abs(wrist.rotation.z-angles[1])>.1)
  const position=first.position.clone()
  frame(1.561)
  const forward=new Vector3(0,0,-1).applyQuaternion(first.quaternion)
  assert.ok(forward.dot(first.position.clone().sub(position).normalize())>.995)
  flock.update(here(1980),65,0)
  assert.ok(visible(scene).length>=1)
  assert.equal(frame(6,3).length,0)
  assert.equal(frame(6,2).length,1)
  assert.deepEqual(frame(1.4,1),initial)
  flock.update(here(80,650),5,0)
  assert.equal(visible(scene).length,0)
  flock.dispose()
})

test('summit to valley circuits clear the relief and neighbouring wings',()=>{
  const scene=new Scene(),flock=eagles(scene,world),regions=new Set()
  for(let s=0;s<world.length;s+=180){
    for(const x of world.trails(s)){
      const p=here(s,x)
      for(let i=0;i<180;i++){
        flock.update(p,i*.2,0)
        const birds=visible(scene)
        for(const [j,{position:a}] of birds.entries()){
          assert.ok(a.y-world.height(a.x,-a.z)>5)
          for(let k=0;k<j;k++)assert.ok(a.distanceTo(birds[k].position)>3)
          regions.add(Math.floor(-a.z/1000))
        }
      }
    }
  }
  assert.deepEqual([...regions].sort(),[0,1,2,3,4,5])
  flock.dispose()
})

test('a close pass is framed on both the first descent and the bridge approach',()=>{
  const scene=new Scene(),flock=eagles(scene,world)
  for(const sprint of [false,true]){
    const cam=new PerspectiveCamera(48,16/9,.16,35000)
    const rig=cameraRig(cam,world,createRider().root)
    const run=createRun(world),p=run.p
    p.speed=4
    p.idle=false
    rig.reset(p)
    const seen=[0,0]
    for(let i=1;i<=120*70;i++){
      run.step(1/120,{assist:true,tuck:true,sprint})
      if(i%6)continue
      rig.update(p,0,1,p.time,1/20,1440,810)
      cam.updateMatrixWorld()
      const section=p.time<15?0:p.s>1820&&p.s<2070?1:-1
      if(section<0)continue
      flock.update(p,p.time,0)
      for(const {position:v} of visible(scene)){
        const dist=cam.position.distanceTo(v)
        assert.ok(dist>4&&Math.hypot(v.x-p.x,v.y-p.y-1,v.z+p.s)>4)
        const q=v.clone().project(cam)
        if(dist<30&&Math.abs(q.x)<.85&&Math.abs(q.y)<.87&&q.z>0&&q.z<1)seen[section]++
      }
    }
    assert.ok(seen.every(n=>n>=4),JSON.stringify({sprint,seen}))
  }
  flock.dispose()
})
