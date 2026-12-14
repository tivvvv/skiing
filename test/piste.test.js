import test from 'node:test'
import assert from 'node:assert/strict'
import {MeshLambertMaterial,Scene} from 'three'
import {course} from '../src/world.js'
import {courseDye} from '../src/coursedye.js'
import {gateWidth,piste} from '../src/piste.js'
import {snowFragment} from '../src/surface.js'

function compile(world){
  const material=new MeshLambertMaterial()
  material.defines={NEAR_SLOPE:1}
  const bind=courseDye(material,world)
  const shader={uniforms:{},fragmentShader:snowFragment}
  bind(shader)
  assert.equal(material.defines.GATE_COUNT,world.gates.length)
  assert.equal(material.defines.NEAR_SLOPE,1)
  assert.ok(shader.fragmentShader.indexOf('vec4 gate=')>0)
  assert.ok(shader.fragmentShader.indexOf('// IMPRINT_COLOR')>shader.fragmentShader.indexOf('vec4 gate='))
  const second={uniforms:{},fragmentShader:snowFragment}
  bind(second)
  assert.equal(shader.uniforms.gateData.value,second.uniforms.gateData.value)
  return {layout:shader.uniforms.gateLayout.value,data:shader.uniforms.gateData.value}
}

test('dye follows the scoring interval and both sets of hinges on banked turns',()=>{
  for(const index of [0,1,2]){
    const world=course(index)
    const {data,layout:[start,spacing,half]}=compile(world)
    const close=(a,b)=>assert.ok(Math.abs(a-b)<.00001)
    for(const [i,{s,x,r}] of world.gates.entries()){
      const [worldX,offset,radius,extent]=data.subarray(4*i,4*i+4)
      const station=start+i*spacing
      close(station,s)
      // The shader switches gates 8 m after crossing. Both ends of the
      // approaching curved strokes must fit within this gate's interval.
      assert.ok(extent>0&&extent<spacing-8)
      for(const side of [-1,1]){
        close(world.center(station)+offset+side*radius,x+side*r)
        close(worldX+side*(radius+2*half),x+side*(r+gateWidth))
        assert.ok(Math.abs(worldX+side*(radius+2*half)-world.center(s))<world.width(s)-.45)
      }
    }
  }
})

test('the blue spray extends above blind rolls and stays short on open snow',()=>{
  const world=course(2)
  const {data}=compile(world)
  const extent=s=>data[4*world.gates.findIndex(g=>g.s===s)+3]
  for(const s of [1290,1400,2170])assert.ok(extent(s)>50)
  for(const s of [300,410,740,1510])assert.ok(extent(s)<36)
  const flat=compile({...world,height:()=>0}).data
  for(let i=3;i<flat.length;i+=4)assert.ok(flat[i]<36)
})

test('freeride adds no gate geometry, light or dye shader',()=>{
  const world=course(3),scene=new Scene(),material=new MeshLambertMaterial()
  piste(scene,world)({s:100},2)
  assert.equal(scene.children.length,0)
  assert.equal(courseDye(material,world),undefined)
  assert.equal(material.defines?.GATE_COUNT,undefined)
})
