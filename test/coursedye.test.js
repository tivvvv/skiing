import test from 'node:test'
import assert from 'node:assert/strict'
import {MeshLambertMaterial} from 'three'
import {course,takeoff} from '../src/world.js'
import {courseDye} from '../src/coursedye.js'
import {snowFragment} from '../src/surface.js'
import {turnLine} from '../src/turnline.js'

function stencil(world,near=false){
  const material=new MeshLambertMaterial()
  if(near)material.defines={NEAR_SLOPE:1}
  const shader={uniforms:{},fragmentShader:snowFragment}
  courseDye(material,world)(shader)
  const mark=material.defines.SPLIT_GATE
  if(mark)assert.match(shader.fragmentShader,/#ifdef SPLIT_GATE/)
  const indices=Array.from((mark??'').matchAll(/gateIndex==(\d+)\./g),m=>Number(m[1]))
  return {stations:indices.map(i=>world.gates[i].s),uniforms:shader.uniforms}
}

test('both snow levels stencil the timed gates without overlapping a turn or lip',()=>{
  for(const index of [0,1]){
    const world=course(index),far=stencil(world)
    assert.deepEqual(stencil(world,true),far)
    assert.equal(far.stations.length,2)
    assert.deepEqual(far.stations,world.splits)
    for(const s of far.stations){
      assert.equal(turnLine(world,world.gates.find(g=>g.s===s)),null)
      for(let lip=takeoff.first;lip<world.length-80;lip+=takeoff.spacing){
        assert.ok(lip-s>17+2.7||s-lip>1+2.7)
      }
    }
  }
})

test('split dye requires an exact gate and adds no uniforms',()=>{
  const world=course(0),[a,b]=world.gates
  const plain=stencil({...world,splits:undefined})
  assert.deepEqual(plain.stations,[])
  const moved=stencil({...world,splits:[a.s,b.s+.1]})
  assert.deepEqual(moved.stations,[a.s])
  assert.deepEqual(moved.uniforms,plain.uniforms)
})
