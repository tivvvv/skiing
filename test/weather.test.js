import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Scene,Vector3} from 'three'
import {flakes} from '../src/weather.js'
import {sessionSettings} from '../src/session.js'

test('each page draws one weather sample and all four skies are equally likely',t=>{
  let draws=0
  t.mock.method(crypto,'getRandomValues',bytes=>bytes.fill(draws++))
  const counts=[0,0,0,0]
  for(let i=0;i<256;i++){
    const {weather}=sessionSettings(null)
    counts[weather]++
    assert.equal(draws,i+1)
  }
  assert.deepEqual(counts,[64,64,64,64])
})

test('saved preferences keep controls and equipment but never restore or save weather',t=>{
  t.mock.method(crypto,'getRandomValues',bytes=>bytes.fill(255))
  const cfg={board:true,on:false,assist:false,cam:2,q:1}
  const old=Object.freeze({...cfg,weather:0})
  assert.deepEqual(sessionSettings(old),{weather:3,cfg})
  assert.deepEqual(sessionSettings().cfg,{board:false,on:true,assist:true,cam:0,q:0})
})

function fixture(){
  const scene=new Scene(),camera=new PerspectiveCamera(),update=flakes(scene)
  const [snow]=scene.children
  const frame=(t,x,angle=0,res=860)=>{
    camera.position.set(x,3,-2*x)
    camera.rotation.y=angle
    camera.updateMatrixWorld()
    update(true,t,res,camera.position)
    snow.onBeforeRender(null,scene,camera)
  }
  return {camera,scene,update,snow,frame,...snow.material.uniforms}
}

test('snow stays in one draw with stable seeds and fewer distant grains on small displays',()=>{
  const {scene,snow,frame,update}=fixture()
  assert.equal(scene.children.length,1)
  assert.ok(snow.isPoints&&!snow.visible&&!snow.material.depthWrite)
  const {position,seed}=snow.geometry.attributes
  const original=position.array.slice()
  frame(0,0)
  const full=snow.geometry.drawRange.count
  frame(1/60,.1,.1,390)
  const small=snow.geometry.drawRange.count
  assert.ok(small<full&&full<=position.count)
  assert.deepEqual(position.array,original)
  const spans=new Set()
  for(let i=0;i<small;i++)spans.add(seed.getX(i))
  assert.equal(spans.size,3)
  update(false,1)
  assert.equal(snow.visible,false)
})

test('the gust velocity matches the integrated displacement used by the flakes',()=>{
  const {frame,offset,wind}=fixture()
  const dt=1e-4
  for(const t of [1.21,5,9.42,23,119.287]){
    frame(t-dt,0)
    const before=offset.value.clone()
    frame(t,0)
    const flow=wind.value.clone()
    frame(t+dt,0)
    const derivative=offset.value.clone().sub(before).divideScalar(2*dt)
    assert.ok(derivative.distanceTo(flow)<1e-6)
  }
})

test('turn and downhill blur are frame-rate independent and reset after camera cuts',()=>{
  const {frame,update,motion,spin}=fixture()
  for(const hz of [20,30,60,90,120,144]){
    update(false,0)
    for(let i=0;i<=hz;i++)frame(i/hz,12*i/hz,.8*i/hz)
    assert.ok(motion.value.distanceTo(new Vector3(12,0,-24))<1e-5)
    assert.ok(spin.value.distanceTo(new Vector3(0,.8,0))<1e-4)
    frame(1+1/hz,35,2)
    assert.equal(motion.value.lengthSq(),0)
    assert.equal(spin.value.lengthSq(),0)
    frame(1+2/hz,35,-1)
    assert.equal(spin.value.lengthSq(),0)
  }
})
