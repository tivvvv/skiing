import assert from 'node:assert/strict'
import test from 'node:test'
import {Matrix4,Raycaster,Scene,Vector3} from 'three'
import {mountain} from '../src/range.js'
import {landmarks} from '../src/landmarks.js'

const world=mountain(),scene=new Scene()
const {obstacles,update}=landmarks(scene,world)
const group=place=>scene.getObjectByName('Landmark '+place.id)

test('each expedition site has a static batch, a pennant and a bounded set of moving parts',()=>{
  const race=new Scene(),empty=landmarks(race,{explore:false})
  empty.update({x:0,s:0},0,0)
  assert.equal(empty.obstacles.length+race.children.length,0)
  assert.equal(world.places.length,scene.children.filter(o=>o.name.startsWith('Landmark ')).length)
  const materials=new Set()
  for(const place of world.places){
    const node=group(place)
    assert.ok(node.getObjectByName(place.kind).castShadow)
    assert.ok(node.getObjectByName('Expedition pennant').isMesh)
    assert.ok(node.children.length<=6)
    node.traverse(o=>{
      if(!o.isMesh)return
      materials.add(o.material)
      const {attributes,index,boundingSphere}=o.geometry
      assert.ok(boundingSphere.radius>0&&Number.isFinite(boundingSphere.radius))
      assert.ok(index.array.every(i=>i<attributes.position.count))
      for(const a of Object.values(attributes)){
        assert.equal(a.count,attributes.position.count)
        assert.ok(a.array.every(Number.isFinite))
      }
    })
  }
  assert.equal(materials.size,1)
})

test('walls, roofs and outlying rocks clear all three runs, including oblique approaches',()=>{
  assert.ok(obstacles.length>world.places.length)
  for(const o of obstacles){
    const width=o.roofWidth??o.r,depth=o.roofDepth??o.r
    assert.ok(width>0&&depth>0&&o.height>0)
    assert.equal(o.y,world.height(o.x,o.s))
    const steps=Math.ceil(4*depth)
    for(let i=0;i<=steps;i++){
      const s=o.s+depth*(2*i/steps-1)
      assert.ok(Math.abs(world.trail(o.x,s))>=width+12,o.kind+' at '+o.x+','+s)
    }
  }
})

test('rock windows and the railway have solid overhead spans and clear downhill openings',()=>{
  scene.updateMatrixWorld(true)
  for(const place of world.places.filter(p=>p.kind==='arch'||p.kind==='viaduct')){
    const surface=group(place).getObjectByName(place.kind)
    const {x,s}=place
    const ray=new Raycaster(new Vector3(x,world.height(x,s),-s),new Vector3(0,1,0))
    const roof=ray.intersectObject(surface)[0]
    assert.ok(roof&&roof.distance>12&&roof.distance<38)
    for(const dx of [-11,0,11]){
      const eye=new Vector3(x+dx,world.height(x+dx,s)+2,-s+15)
      const through=new Raycaster(eye,new Vector3(0,0,-1),0,30)
      assert.equal(through.intersectObject(surface).length,0,place.id+' at '+dx)
    }
    const piers=obstacles.filter(o=>o.halfWidth&&o.s===s)
    assert.ok(piers.some(o=>o.x<x)&&piers.some(o=>o.x>x))
  }
})

test('train, turbines, bells and flags seek to an absolute instant after culling',()=>{
  for(const [kind,name] of [['viaduct','Mountain train'],['wind','Rotor'],['shrine','Summit bell']]){
    const site=world.places.find(p=>p.kind===kind),node=group(site)
    const part=node.getObjectByName(name),flag=node.getObjectByName('Expedition pennant')
    const pose=()=>[part.position.x,part.rotation.z]
    const billow=()=>flag.geometry.attributes.position.array.slice()
    update(site,8,2)
    assert.ok(node.visible)
    const initial=pose(),fabric=billow()
    update(site,9,2)
    assert.notDeepEqual(pose(),initial)
    assert.notDeepEqual(billow(),fabric)
    update({x:0,s:world.length},251,0)
    assert.ok(!node.visible)
    update(site,8,2)
    assert.deepEqual(pose(),initial)
    assert.deepEqual(billow(),fabric)
  }
})

test('all three arrivals see the village beyond the skiable boundary',()=>{
  const plaza=scene.getObjectByName('Valley station')
  const staticPart=plaza.getObjectByName('terminal')
  assert.ok(staticPart.isMesh)
  staticPart.geometry.computeBoundingBox()
  const bounds=staticPart.geometry.boundingBox
  assert.ok(-(plaza.position.z+bounds.max.z)>world.length+7)
  assert.ok(-(plaza.position.z+bounds.min.z)<world.length+165)
  assert.ok(bounds.min.x>-308&&bounds.max.x<308)
  assert.ok(obstacles.every(o=>o.s<=world.length))
  update({x:0,s:0},0,0)
  assert.equal(plaza.visible,false)
  for(const x of world.trails(world.length)){
    update({x,s:world.length},35,1)
    assert.equal(plaza.visible,true)
    assert.ok(bounds.min.x<x&&bounds.max.x>x)
  }
})

test('wheel seats follow the rim upright, clear the platform, and rewind without phase drift',()=>{
  const station=scene.getObjectByName('Valley station')
  const frame=station.getObjectByName('Valley wheel')
  const pods=station.getObjectByName('Observation cars')
  const p={x:0,s:world.length}
  const matrix=new Matrix4(),offset=new Vector3(),up=new Vector3(0,1,0)
  assert.ok(pods.isInstancedMesh&&pods.count>10)
  pods.geometry.computeBoundingBox()
  update(p,42,3)
  const initial=pods.instanceMatrix.array.slice()
  for(const time of [0,.5,1,2,10,110]){
    update(p,time,3)
    assert.notDeepEqual(pods.instanceMatrix.array,initial)
    for(let i=0;i<pods.count;i++){
      pods.getMatrixAt(i,matrix)
      assert.ok(up.clone().transformDirection(matrix).equals(up))
      offset.setFromMatrixPosition(matrix)
      const angle=frame.rotation.z+i*2*Math.PI/pods.count
      assert.ok(Math.abs(offset.x-30*Math.cos(angle))<1e-5)
      assert.ok(Math.abs(offset.y-30*Math.sin(angle))<1e-5)
      offset.add(pods.position).add(station.position)
      const floor=world.height(offset.x,-offset.z)
      assert.ok(offset.y+pods.geometry.boundingBox.min.y>floor+1.5)
    }
  }
  update({x:0,s:0},300,0)
  update(p,42,3)
  assert.deepEqual(pods.instanceMatrix.array,initial)
})
