import test from 'node:test'
import assert from 'node:assert/strict'
import {MeshBasicMaterial,Scene,Vector3,Vector4} from 'three'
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

test('a returning gate light uses the same fixed panel centre as the posts and fabric',()=>{
  const scene=new Scene()
  const gate={item:{x:10,s:50,angle:0},x:9,y:2,gate:true}
  const stake={item:{x:-11,s:21,angle:0},x:-11,y:2}
  const focus={value:new Vector4(10,3,-51,1)}
  const update=markerLights(scene,[gate,stake],focus)
  const [glow]=scene.children
  assert.equal(glow.material.uniforms.racer,focus)
  const {hinge,position}=glow.geometry.attributes
  for(const angle of [0,Math.PI/2,.46,-.23,0]){
    gate.item.angle=angle
    update(true)
    assert.deepEqual(Array.from(hinge.array),[10,-50,0,0])
    assert.ok(Math.abs(position.getZ(0)+50+2.42*Math.sin(angle))<1e-5)
  }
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
