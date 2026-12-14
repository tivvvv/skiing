import test from 'node:test'
import assert from 'node:assert/strict'
import {MeshBasicMaterial,Scene} from 'three'
import {lampAt,lamplight,nightLight} from '../src/lamplight.js'
import {createLodges,lodgeSites} from '../src/lodges.js'
import {createLift} from '../src/lift.js'
import {course} from '../src/world.js'

test('the skier and the ground sample the same light texels, with no spill at map edges',()=>{
  const scene=new Scene(),owner=new MeshBasicMaterial()
  const pool=lamplight(scene,{length:100},owner),map=scene.userData.lamplight
  pool(.25,16.5,.2,.2,.4)
  assert.equal(lampAt(map,.25,16.5),.4)
  assert.equal(lampAt(map,.50,16.5),.2)
  assert.equal(lampAt(map,.25,17),.2)
  assert.equal(lampAt(map,.50,17),.1)
  for(const [x,s] of [[-98,4],[101,4],[0,-110],[0,450],[NaN,0]]){
    assert.equal(lampAt(map,x,s),0)
  }
  assert.equal(lampAt(undefined,0,0),0)
  const light=nightLight(scene)
  for(const weather of [3,0,1,2,3]){
    scene.userData.weather=weather
    assert.equal(light.value,weather===3?1:0)
  }
  owner.dispose()
})

test('each piste shares and releases one light map for lift stations and chalet porches',()=>{
  for(const i of [0,1,2]){
    const world=course(i),scene=new Scene()
    const lift=createLift(scene,world),map=scene.userData.lamplight
    createLodges(scene,world)
    assert.equal(scene.userData.lamplight,map)
    for(const {x,s} of lodgeSites(world)){
      assert.ok(lampAt(map,x,s-6.4)>.16)
    }
    const terminal=lift.obstacles.at(-1)
    assert.ok(lampAt(map,terminal.x,terminal.s+1.5)>.1)
    assert.equal(lampAt(map,0,0),0)
    let disposed=0
    map.addEventListener('dispose',()=>disposed++)
    scene.traverse(obj=>{obj.geometry?.dispose();obj.material?.dispose()})
    assert.equal(disposed,1)
    assert.equal(scene.userData.lamplight,undefined)
  }
})

test('revisiting a chalet restores the chimney time and keeps the uphill roof in aerial views',()=>{
  const world=course(1),scene=new Scene()
  const lodges=createLodges(scene,world)
  const smoke=scene.children.find(o=>o.isPoints)
  const roof=scene.children.find(o=>o.isMesh)
  const s=-roof.position.z+128
  lodges.update(s,48)
  assert.equal(roof.visible,false)
  lodges.update(s,48,290)
  assert.equal(roof.visible,true)
  assert.equal(smoke.visible,true)
  const time=smoke.material.uniforms.time
  assert.equal(time.value,48)
  lodges.update(s-88,45,290)
  assert.equal(time.value,45)
  lodges.update(s,48,290)
  assert.equal(time.value,48)
})
