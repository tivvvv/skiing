import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Scene,Vector3} from 'three'
import {flakes} from '../src/weather.js'
import {mountainWind} from '../src/wind.js'
import {sessionSettings,nextWeather} from '../src/session.js'

test('each page draws a preview and all four skies are equally likely',t=>{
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

test('restarting draws evenly from the other three skies without repeating the last run',t=>{
  let byte=0
  t.mock.method(crypto,'getRandomValues',bytes=>bytes.fill(byte++))
  for(let current=0;current<4;current++){
    const counts=[0,0,0,0]
    byte=0
    for(let i=0;i<255;i++)counts[nextWeather(current)]++
    const expected=[85,85,85,85]
    expected[current]=0
    assert.deepEqual(counts,expected)
    // A draw of 255 is discarded, followed by a draw of 0.
    assert.equal(nextWeather(current),(current+1)%4)
    assert.equal(byte,257)
  }
})

test('saved preferences keep controls and equipment and discard old weather and quality settings',t=>{
  t.mock.method(crypto,'getRandomValues',bytes=>bytes.fill(255))
  const cfg={board:true,on:false,assist:false,cam:2}
  for(const q of [0,1,2]){
    const old=Object.freeze({...cfg,weather:0,q})
    assert.deepEqual(sessionSettings(old),{weather:3,cfg})
  }
  assert.deepEqual(sessionSettings().cfg,{board:false,on:true,assist:true,cam:0})
})

function fixture(){
  const scene=new Scene(),camera=new PerspectiveCamera()
  const sun={value:new Vector3(-1,1,-1).normalize()}
  const update=flakes(scene,sun)
  const [snow]=scene.children
  const frame=(t,x,angle=0,res=860,weather=2,photo=false)=>{
    camera.position.set(x,3,-2*x)
    camera.rotation.y=angle
    camera.updateMatrixWorld()
    update(weather,t,res,camera.position,0,photo)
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
  update(3,1)
  assert.equal(snow.visible,false)
})

test('fair weather keeps three layers of sunlit snow and leaves the night sky clear',()=>{
  const {frame,snow,weather,motion,spin}=fixture()
  const {seed}=snow.geometry.attributes
  const counts=[]
  for(const mode of [0,1,2,3,0]){
    frame(.02*counts.length,counts.length*.2,.01*counts.length,860,mode)
    assert.equal(snow.visible,mode!==3)
    if(snow.visible){
      assert.equal(weather.value,mode)
      assert.equal(motion.value.lengthSq()+spin.value.lengthSq(),0)
      const spans=new Set()
      for(let i=0;i<snow.geometry.drawRange.count;i++)spans.add(seed.getX(i))
      assert.equal(spans.size,3)
    }
    counts.push(snow.geometry.drawRange.count)
  }
  assert.ok(counts[2]>counts[0]&&counts[0]>counts[1]&&counts[1]>0)
  assert.equal(counts[0],counts[4])
})

test('replay seeks and aperture samples only blur snow by its own motion',()=>{
  const {frame,motion,spin,offset,wind}=fixture()
  for(const mode of [0,1,2]){
    frame(0,0,0,860,mode)
    frame(.02,.5,.025,860,mode)
    assert.ok(motion.value.length()>0&&spin.value.length()>0)
    const draw=t=>frame(t,.6,.03,860,mode,true)
    draw(.04)
    const at=offset.value.clone(),gust=wind.value.clone()
    for(const t of [.04,.06,.04,.04]){
      draw(t)
      assert.equal(motion.value.lengthSq()+spin.value.lengthSq(),0)
      if(t===.04){
        assert.deepEqual(offset.value,at)
        assert.deepEqual(wind.value,gust)
      }
    }
    // A cut to a distant live camera still resets the streaks.
    frame(.07,28,.04,860,mode)
    assert.equal(motion.value.lengthSq()+spin.value.lengthSq(),0)
  }
})

test('a trick close-up and a pause leave the live snow streaks identical to an uninterrupted run',()=>{
  for(const mode of [0,1,2]){
    const direct=fixture(),replay=fixture()
    const live=(rig,i)=>rig.frame(12+i/60,9*i/60,.77*i/60,860,mode)
    for(let i=0;i<30;i++){
      live(direct,i)
      live(replay,i)
      assert.deepEqual(replay.motion.value,direct.motion.value)
      assert.deepEqual(replay.spin.value,direct.spin.value)
      if(i!==10&&i!==20)continue
      assert.ok(direct.motion.value.length()>1&&direct.spin.value.length()>.5)
      for(const t of [8,10,8,8.01,8.01,9,7]){
        replay.frame(t,22-t,2-t,1800,mode,true)
        assert.equal(replay.motion.value.lengthSq()+replay.spin.value.lengthSq(),0)
      }
      if(i===20){
        live(replay,i)
        assert.deepEqual(replay.motion.value,direct.motion.value)
        assert.deepEqual(replay.spin.value,direct.spin.value)
      }
    }
  }
})

test('the gust velocity matches the integrated displacement used by the flakes',()=>{
  const {frame,offset,wind}=fixture()
  const dt=1e-4
  for(const mode of [0,1,2])for(const t of [1.21,5,9.42,23,119.287]){
    frame(t-dt,0,0,860,mode)
    const before=offset.value.clone()
    frame(t,0,0,860,mode)
    const flow=wind.value.clone()
    frame(t+dt,0,0,860,mode)
    const derivative=offset.value.clone().sub(before).divideScalar(2*dt)
    assert.ok(derivative.distanceTo(flow)<1e-6)
  }
})

test('gusts travel across the slope and resume at the same phase after a seek',()=>{
  const wind={},upstream={},downstream={}
  let delayed=0,simultaneous=0
  for(const s of [0,732,2180,2880])for(let j=0;j<240;j++){
    const t=14+j/10
    mountainWind(t,2,-8,s,upstream)
    mountainWind(t,2,8,s,downstream)
    mountainWind(t+1,2,8,s,wind)
    assert.ok(wind.x>0&&wind.power>=0&&wind.power<=1)
    simultaneous+=Math.hypot(upstream.x-downstream.x,upstream.z-downstream.z)
    delayed+=Math.hypot(upstream.x-wind.x,upstream.z-wind.z)
    mountainWind(t-6,3,-8,s,wind)
    assert.deepEqual(mountainWind(t,2,-8,s,wind),upstream)
  }
  assert.ok(delayed<simultaneous*.25)
})

test('turn and downhill blur are frame-rate independent and reset after camera cuts',()=>{
  const {frame,update,motion,spin}=fixture()
  for(const hz of [20,30,60,90,120,144]){
    update(3,0)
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
