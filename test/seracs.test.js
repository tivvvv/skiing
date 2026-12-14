import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,Vector3} from 'three'
import {seracs} from '../src/seracs.js'
import {course} from '../src/world.js'
import {sunrise} from '../src/valleyshade.js'
import {evening,moon} from '../src/canopy.js'

test('the glacier stays beyond the finish and follows the basin light without moving',()=>{
  const scene=new Scene(),world=course(3)
  const update=seracs(scene,world)
  const [ice]=scene.children
  const {geometry,material}=ice
  geometry.computeBoundingBox()
  assert.ok(-geometry.boundingBox.max.z>world.length+30)
  assert.ok(geometry.index.count>0)
  for(const attr of Object.values(geometry.attributes))assert.ok(attr.array.every(Number.isFinite))

  const position=geometry.attributes.position
  const before=position.array.slice()
  update({s:0,weather:0})
  assert.equal(ice.visible,false)
  for(const [weather,direction] of [sunrise,evening,sunrise,moon].entries()){
    update(Object.freeze({s:world.length,weather}))
    assert.equal(ice.visible,true)
    assert.equal(material.uniforms.weather.value,weather)
    assert.deepEqual(material.uniforms.key.value,new Vector3(...direction).normalize())
  }
  assert.deepEqual(position.array,before)
  let disposed=false
  material.uniforms.grain.value.addEventListener('dispose',()=>{disposed=true})
  material.dispose()
  geometry.dispose()
  assert.ok(disposed)
})
