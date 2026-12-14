import test from 'node:test'
import assert from 'node:assert/strict'
import {MeshBasicMaterial,Scene,Vector3} from 'three'
import {lamplight} from '../src/lamplight.js'
import {markerLights} from '../src/piste.js'
import {createRider} from '../src/rider.js'

test('the lights on the inner gate poles rotate with the hinges, including while hidden',()=>{
  const scene=new Scene()
  const gate={item:{s:50,angle:0},x:9,y:2,red:true,gate:true}
  const edge={item:{s:21,angle:0},x:-11,y:-1,red:false}
  const update=markerLights(scene,[gate,edge])
  assert.equal(scene.children.length,1)
  const [glow]=scene.children
  assert.ok(glow.material.depthTest&&!glow.material.depthWrite)
  const {position,tint}=glow.geometry.attributes
  assert.ok(tint.getX(0)>tint.getZ(0)&&tint.getX(1)<tint.getZ(1))
  const at=i=>new Vector3().fromBufferAttribute(position,i)
  update(true)
  assert.ok(at(0).distanceTo(new Vector3(9,4.42,-50))<1e-5)
  assert.ok(at(1).distanceTo(new Vector3(-11,.75,-21))<1e-5)
  const version=position.version
  update(true)
  assert.equal(position.version,version)
  update(false)
  assert.ok(!glow.visible)
  gate.item.angle=Math.PI/2
  update(true)
  assert.ok(glow.visible)
  assert.ok(at(0).distanceTo(new Vector3(9,2,-52.42))<1e-5)
  gate.item.angle=0
  update(true)
  assert.ok(at(0).distanceTo(new Vector3(9,4.42,-50))<1e-5)
})

test('illumination on clothing turns toward a chalet and clears when leaving the pool',()=>{
  const scene=new Scene(),owner=new MeshBasicMaterial()
  lamplight(scene,{length:100},owner)(3,20,6,6,.4)
  const {root,update}=createRider(scene.userData.lamplight)
  const shader={fragmentShader:'',uniforms:{}}
  root.getObjectByName('jacket').material.onBeforeCompile(shader)
  const {spill,moonlit}=shader.uniforms
  const pose=(x,s,weather=3)=>update({x,s,weather,time:0},1/60,0)
  pose(2,18)
  assert.ok(moonlit.value&&spill.value.y>0)
  assert.ok(spill.value.x>0&&spill.value.z<0)
  pose(4,22)
  assert.ok(spill.value.x<0&&spill.value.z>0)
  pose(4,22,1)
  assert.ok(!moonlit.value)
  pose(22,44)
  assert.equal(spill.value.lengthSq(),0)
  owner.dispose()
})
