import test from 'node:test'
import assert from 'node:assert/strict'
import {DirectionalLight,MeshLambertMaterial,Scene,Vector3} from 'three'
import {morning,evening,moon} from '../src/canopy.js'
import {sunrise} from '../src/valleyshade.js'
import {createRider} from '../src/rider.js'
import {bindImprint,bindRiderShadow,tracks} from '../src/snowprint.js'
import {snowFragment} from '../src/surface.js'

function setup(){
  const scene=new Scene(),sun=new DirectionalLight(),material=new MeshLambertMaterial()
  sun.position.fromArray(morning)
  bindImprint(material,scene)
  const lines=tracks(scene),actor=createRider(),root=actor.root
  scene.add(sun,root)
  bindRiderShadow(scene,root)
  const renderer={shadowMap:{enabled:false},info:{render:{frame:0}}}
  function compile(){
    const shader={uniforms:{},fragmentShader:snowFragment}
    material.onBeforeCompile(shader,renderer)
    return shader
  }
  function paint(){
    scene.updateMatrixWorld()
    renderer.info.render.frame++
    material.onBeforeRender(renderer)
  }
  return {sun,material,lines,actor,root,renderer,compile,paint}
}

test('performance shadows upload once per frame and leave shadow-map rendering alone',()=>{
  const {renderer,compile,material,paint,lines}=setup()
  renderer.shadowMap.enabled=true
  const native=compile()
  assert.match(native.fragmentShader,/min\(snowShadow\(\),/)
  assert.equal(native.uniforms.silhouette,undefined)
  renderer.shadowMap.enabled=false
  paint()
  const projected=compile()
  assert.match(projected.fragmentShader,/min\(riderVisibility\(skiP,weather\),/)
  const map=projected.uniforms.silhouette.value,version=map.version
  assert.ok(version>0)
  material.onBeforeRender(renderer)
  assert.equal(map.version,version)
  renderer.shadowMap.enabled=true
  paint()
  assert.equal(map.version,version)
  renderer.shadowMap.enabled=false
  paint()
  assert.equal(map.version,version+1)
  let disposed=false
  map.addEventListener('dispose',()=>{disposed=true})
  lines.dispose()
  assert.ok(disposed)
})

test('light rays preserve silhouette coordinates on steep ground and through a jump',()=>{
  const {root,sun,paint,compile}=setup()
  const {sunPlane,casterOrigin}=compile().uniforms
  for(const dir of [morning,sunrise,evening,moon]){
    sun.position.fromArray(dir)
    root.position.set(-9,12,-1425)
    paint()
    const L=sun.position.clone().normalize()
    const anchor=new Vector3(.3,.9,.1)
    const ground=new Vector3(.16,1,-.34)
    const spot=height=>{
      root.position.y=12+height
      paint()
      assert.deepEqual(casterOrigin.value.toArray(),root.position.toArray())
      const depth=(height+ground.dot(anchor))/ground.dot(L)
      return anchor.clone().addScaledVector(L,-depth).applyMatrix3(sunPlane.value)
    }
    const touch=spot(0),flight=spot(1.8)
    assert.ok(Math.hypot(touch.x-flight.x,touch.y-flight.y)<1e-6)
    assert.ok(flight.z<touch.z)
  }
})

test('the silhouette follows loaded turns, board choice and raised arms',()=>{
  const {actor,root,paint,compile}=setup()
  const {data,width}=compile().uniforms.silhouette.value.image
  const mask=()=>data.filter((_,i)=>i%4===0).map(v=>Number(v>=128))
  function pose(p){
    for(let i=0;i<60;i++)actor.update({speed:22,...p},1/60,i/60)
    paint()
    const a=mask()
    // The projection must not clip a ski tip or a pole at the border.
    assert.ok(a.some(Boolean))
    assert.ok(a.every((v,i)=>!v||(i%width>0&&i%width<width-1&&i>=width&&i<a.length-width)))
    return a
  }
  const glide=pose({tuck:1})
  actor.record(1)
  for(const p of [{steer:.9,carve:.9},{air:1.2,flight:.5},{board:true}]){
    const turned=pose(p)
    assert.ok(turned.some((v,i)=>v!==glide[i]))
  }
  const board=mask()
  root.getObjectByName('ski-left').position.x+=.95
  root.getObjectByName('pole-right').position.z-=.95
  paint()
  assert.ok(mask().every((pixel,i)=>pixel===board[i]))

  // A replay seek restores a previous joint pose without an animation step.
  assert.ok(actor.seek({speed:22,tuck:1},1))
  paint()
  assert.ok(mask().every((pixel,i)=>pixel===glide[i]))
})
