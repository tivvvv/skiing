import test from 'node:test'
import assert from 'node:assert/strict'
import {MeshBasicMaterial,Scene} from 'three'
import {lampAt,lamplight,nightLight} from '../src/lamplight.js'
import {createLodges,lodgeSites} from '../src/lodges.js'
import {createLift} from '../src/lift.js'
import {course} from '../src/world.js'
import {mountainWind} from '../src/wind.js'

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
  for(const i of [0,1]){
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

test('chimney parcels integrate local wind history and rewind without a warmup',()=>{
  for(const route of [0,1]){
    const scene=new Scene(),world=course(route)
    const lodges=createLodges(scene,world)
    const smoke=scene.children.find(o=>o.isPoints)
    const {attributes:{position,flow},drawRange}=smoke.geometry
    assert.equal(smoke.visible,false)
    const s=-position.getZ(0),t=26.35
    const visible=()=>flow.array.slice(4*drawRange.start,4*(drawRange.start+drawRange.count))
    lodges.update(s,t)
    const original=visible()
    assert.ok(drawRange.count>0&&drawRange.count<position.count)
    const wind={}
    for(const weather of [1,2,3,0]){
      scene.userData.weather=weather
      lodges.update(s,t)
      assert.equal(smoke.material.uniforms.weather.value,weather)
      // Compare a full plume with a finer integral over the same history.
      const i=drawRange.start+drawRange.count-1
      const duration=flow.getZ(i)*3.5,step=duration/400
      let x=0,z=0,power=0
      for(let j=0;j<400;j++){
        mountainWind(t-(j+.5)*step,weather,position.getX(i),-position.getZ(i),wind)
        x+=step*wind.x
        z+=step*wind.z
        power+=wind.power/400
      }
      assert.ok(Math.abs(x-flow.getX(i))<.005)
      assert.ok(Math.abs(z-flow.getY(i))<.005)
      assert.ok(Math.abs(power-flow.getW(i))<.002)
    }
    lodges.update(world.length,84.6)
    const version=flow.version
    lodges.update(0,1.35)
    assert.ok(!smoke.visible&&flow.version===version)
    lodges.update(s,t)
    assert.deepEqual(visible(),original)
  }
})
