import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,ShaderLib,Vector3} from 'three'
import {course} from '../src/world.js'
import {branchSnow,createForest,forestGeometry,forestLayout} from '../src/forest.js'
import {canopyCover,morning,evening,moon} from '../src/canopy.js'

test('powder on overlapping sprays has a bright ridge, cool lip and transparent margins',()=>{
  const pockets=[{u:194,v:210,r:26,a:0},{u:222,v:210,r:25,a:.41},
    {u:3,v:6,r:18,a:1},{u:509,v:505,r:22,a:2}]
  const pixels=branchSnow(pockets,2)
  const at=(x,y,channel)=>pixels[(y*512+x)*4+channel]
  for(let x=194;x<=222;x++)assert.equal(at(x,210,3),255)
  assert.ok(at(194,210,0)>at(194,230,0)+30)
  assert.ok(at(194,230,2)>at(194,230,0)+15)
  for(let i=0;i<512;i++){
    for(const p of [0,6,505,511]){
      assert.equal(at(i,p,3),0)
      assert.equal(at(p,i,3),0)
    }
  }
  const repeat=branchSnow(pockets,2)
  assert.ok(pixels.every((v,i)=>v===repeat[i]))
})

test('carving the distant ridges leaves every reachable trunk on the original bed',()=>{
  for(const i of [0,1]){
    const world=course(i)
    const original=forestLayout({...world,height:world.pisteBed}).obstacles
    const {obstacles}=forestLayout(world)
    const reachable=t=>Math.abs(t.x-world.center(t.s))<=world.width(t.s)+23
    assert.deepEqual(obstacles.filter(reachable),original.filter(reachable))
    assert.ok(obstacles.length<original.length)
    for(const {x,s,y} of obstacles){
      const sample={}
      assert.equal(y,world.height(x,s,sample))
      assert.ok(!sample.ice)
    }
  }
})

test('branch cards stay inside their atlas tile and clear the skiable trail',()=>{
  const models=forestGeometry(),p=new Vector3()
  for(const g of models){
    const {position,normal,uv,bough}=g.attributes
    assert.ok(position.array.every(Number.isFinite))
    assert.ok(normal.array.every(Number.isFinite))
    assert.ok(uv.array.every(v=>v>0&&v<1))
    assert.ok(g.index.array.every(i=>i<position.count))
    assert.equal(bough.count,position.count)
    assert.ok(bough.array.every(Number.isFinite))
    const tile=i=>Math.floor(2*uv.getX(i))+2*(1-Math.floor(2*uv.getY(i)))
    for(let i=0;i<position.count;i++){
      const hinge=position.getX(i)===0&&position.getZ(i)===0
      if(tile(i)===3||hinge)assert.equal(bough.getW(i),0)
      else assert.ok(bough.getW(i)>=0&&bough.getW(i)<=1)
    }
    for(let i=0;i<g.index.count;i+=3){
      const [a,b,c]=g.index.array.subarray(i,i+3)
      assert.equal(tile(a),tile(b))
      assert.equal(tile(a),tile(c))
    }
  }
  for(const i of [0,1]){
    const world=course(i),{trees}=forestLayout(world)
    const margin=(x,s)=>Math.abs(x-world.center(s))-world.width(s)
    for(const tree of trees){
      assert.ok(Number.isInteger(tree.azimuth)&&tree.azimuth>=0&&tree.azimuth<4)
      if(margin(tree.x,tree.s)>7)continue
      const {position}=models[tree.variant].attributes
      for(let j=0;j<position.count;j++){
        p.fromBufferAttribute(position,j).applyMatrix4(tree.matrix)
        if(p.y<tree.matrix.elements[13]+4)assert.ok(margin(p.x,-p.z)>0)
      }
    }
  }
})

function grove(scene){
  const {document,ImageData}=globalThis
  const noop=()=>{},context=new Proxy({},{get:()=>noop})
  globalThis.document={createElement:()=>({getContext:()=>context})}
  globalThis.ImageData=class {}
  try{return createForest(scene,course(0))}
  finally{
    if(document===undefined)delete globalThis.document
    else globalThis.document=document
    if(ImageData===undefined)delete globalThis.ImageData
    else globalThis.ImageData=ImageData
  }
}

test('a brush and trunk strike replay on their own tree across pool rebuilds and seeks',()=>{
  const scene=new Scene(),{trees,models,update,shake}=grove(scene)
  const tree=trees.find(t=>t.s===27),model=models[tree.variant]
  const mesh=scene.children[0].children.find(m=>m.geometry===model)
  const {boughWave,position}=model.attributes,rest=position.array.slice()
  const touch=new Vector3(.1,1.2,-1.16).applyMatrix4(tree.matrix)
  const brush={tree,time:1,...touch,dx:.6,dz:-.8,strength:.51,hit:false,seed:722}
  const hit={...brush,time:1.12,strength:.92,hit:true}
  const events=[brush,hit]
  function sample(t,offset=0,list=events){
    update(tree.s+offset,tree.x)
    shake(list,t)
    const matrix=mesh.instanceMatrix.array
    let slot=0
    while(slot<mesh.count&&matrix[slot*16+12]!==Math.fround(tree.x))slot++
    assert.ok(slot<mesh.count)
    const data=boughWave.array,start=slot*16
    assert.ok(data.every((n,i)=>!n||i>=start&&i<start+16))
    return {slot,wave:data.slice(start,start+16)}
  }
  const zero=new Float32Array(16)
  assert.deepEqual(sample(.8).wave,zero)
  const before=boughWave.version
  assert.deepEqual(sample(1).wave,zero)
  assert.equal(boughWave.version,before)
  const early=sample(1.067).wave
  assert.equal(early[3],-1)
  assert.equal(early[11],0)
  assert.ok(new Vector3().fromArray(early).applyMatrix4(tree.matrix).distanceTo(touch)<1e-6)
  const push=new Vector3(early[4],0,early[6]).transformDirection(tree.matrix)
  assert.ok(push.dot(new Vector3(.6,0,-.8))>.999)
  const rebound=sample(1.23,0,[brush]).wave
  assert.ok(early[4]*rebound[4]+early[6]*rebound[6]<0)
  assert.ok(new Vector3().fromArray(sample(1.92,0,[brush]).wave,4).length()<.02)
  const both=sample(1.19)
  assert.equal(both.wave[3],1)
  assert.deepEqual(both.wave.slice(8),sample(1.19,0,[brush]).wave.slice(0,8))
  const moved=sample(1.19,28)
  assert.notEqual(moved.slot,both.slot)
  assert.deepEqual(moved.wave,both.wave)
  update(tree.s+300)
  shake(events,1.19)
  assert.ok(boughWave.array.every(n=>n===0))
  assert.deepEqual(sample(2.8).wave,zero)
  assert.deepEqual(sample(1.19),both)
  assert.deepEqual(sample(1.067).wave,early)
  assert.deepEqual(sample(1.067,0,[]).wave,zero)
  assert.deepEqual(position.array,rest)
})

test('the near shadow pass bends the same branch vertices and shares the crown lifetime',()=>{
  const scene=new Scene(),{models}=grove(scene)
  const near=scene.children[0].children.filter(m=>m.castShadow)
  const {material,customDepthMaterial:depth}=near[0]
  assert.equal(near.length,models.length)
  assert.ok(near.every(m=>m.customDepthMaterial===depth))
  function deformation(material,source){
    const shader={...source,uniforms:{}}
    material.onBeforeCompile(shader,{getContextAttributes:()=>({antialias:true})})
    const [code]=shader.vertexShader.split('#include <morphtarget_vertex>')
    return code.split('#include <begin_vertex>')[1]
  }
  const motion=deformation(material,ShaderLib.lambert)
  assert.match(motion,/bendBough/)
  assert.match(motion,/crownWind/)
  assert.equal(motion,deformation(depth,ShaderLib.depth))
  let releases=0
  depth.addEventListener('dispose',()=>releases++)
  material.dispose()
  assert.equal(releases,1)
})

test('wind moves each crown in world axes and fades before its static atlas takes over',()=>{
  const scene=new Scene(),{trees,update,shake}=grove(scene)
  const tree=trees.find(t=>t.s===27),matrix=tree.matrix.clone(),e=matrix.elements
  const mesh=scene.children[0].children.filter(m=>m.castShadow)[tree.variant]
  const {crownWind,boughWave}=mesh.geometry.attributes
  function sample(t,weather=2,range=0){
    scene.userData.weather=weather
    update(tree.s+range,tree.x)
    shake([],t)
    const slot=mesh.userData.trees.indexOf(tree)
    assert.ok(slot>=0)
    const u=crownWind.getX(slot),v=crownWind.getY(slot)
    return [e[0]*u+e[8]*v,e[2]*u+e[10]*v,crownWind.getZ(slot),crownWind.getW(slot)]
  }
  const storm=sample(22)
  assert.ok(storm[0]>.2&&storm[0]<.48)
  assert.ok(storm[0]>sample(15)[0]*3)
  for(const [weather,gain] of [[0,.64],[1,.64],[3,.48]]){
    const calm=sample(22,weather)
    assert.ok(Math.abs(calm[0]-storm[0]*gain)<1e-6)
    assert.ok(Math.abs(calm[1]-storm[1]*gain)<1e-6)
  }
  assert.equal(sample(22,2,34)[0],storm[0]*.5)
  assert.ok(sample(22,2,40).every(n=>n===0))
  update(tree.s+500)
  shake([],67)
  assert.deepEqual(sample(22),storm)
  assert.deepEqual(tree.matrix,matrix)
  assert.equal(boughWave.version,0)
})

test('the same shutter position selects the same shadow casters from either approach',()=>{
  const scene=new Scene(),{trees,update,shake}=grove(scene)
  const tree=trees.find(t=>t.s===27),station=tree.s+56.9
  const near=scene.children[0].children.filter(mesh=>mesh.castShadow)
  function arrive(direction){
    update(station+direction*2,tree.x,0,290,'photo')
    update(station,tree.x,0,290,'photo')
    shake([],6.38)
    return near.map(mesh=>({
      positions:mesh.instanceMatrix.array.slice(0,mesh.count*16),
      wind:mesh.geometry.attributes.crownWind.array.slice(0,mesh.count*4)
    }))
  }
  const live=arrive(-1)
  assert.ok(live.some(m=>m.positions.length))
  assert.deepEqual(arrive(1),live)
})

test('photo clearance switches on a stationary seek and leaves both live views and distant cards alone',()=>{
  const scene=new Scene(),{update}=grove(scene)
  const meshes=scene.children[0].children
  const near=meshes.find(m=>m.castShadow),far=meshes.find(m=>!m.castShadow)
  for(const antialias of [true,false]){
    const renderer={getContextAttributes:()=>({antialias})}
    const crown={...ShaderLib.lambert,uniforms:{}},card={...ShaderLib.basic,uniforms:{}}
    near.material.onBeforeCompile(crown,renderer)
    far.material.onBeforeCompile(card,renderer)
    const focus=crown.uniforms.forestCenter.value
    assert.ok(!card.vertexShader.includes('bough'))
    assert.ok(!card.fragmentShader.includes('screenTree'))
    assert.ok(crown.vertexShader.includes('bough.xyz'))
    const photo=crown.fragmentShader.split('if(photo){')[1].split('}else')[0]
    assert.ok(photo.includes('discard')&&!photo.includes('threshold'))
    assert.ok(photo.includes('if('+antialias+')'))
    update(27,-24,-8,290,false)
    const version=near.instanceMatrix.version
    for(const [view,mask] of [[true,1],['photo',-1],[false,0],['photo',-1],[true,1]]){
      update(27,-24,-8,290,view)
      assert.equal(focus.w,mask)
      assert.equal(near.instanceMatrix.version,version)
    }
  }
})

test('trunk contact is tighter than the crown and shadows follow all three lights',()=>{
  const tree={x:.5,s:75.5,y:0,height:14,r:.26,crown:2.4}
  const {width,data}=canopyCover({height:()=>0,length:160},[tree])
  const at=(x,s,c)=>data[((96+Math.floor(s))*width+width/2+Math.floor(x))*4+c]
  assert.ok(at(.5,75.5,0)>at(2.5,75.5,0))
  assert.ok(at(2.5,75.5,0)>at(6.5,75.5,0))
  for(const [i,[x,y,z]] of [morning,evening,moon].entries()){
    const dx=-.5*tree.height*x/y,ds=.5*tree.height*z/y
    assert.ok(at(tree.x+dx,tree.s+ds,i+1)>0)
    assert.equal(at(tree.x-dx,tree.s-ds,i+1),0)
  }
})
