import test from 'node:test'
import assert from 'node:assert/strict'
import {Matrix4,PerspectiveCamera,Scene,Vector3,Vector4} from 'three'
import {course} from '../src/world.js'
import {stands,standLayout} from '../src/stands.js'

function fixture(w){
  const scene=new Scene(),focus={value:new Vector4()}
  const update=stands(scene,w,focus),group=scene.getObjectByName('Grandstands')
  const people=group.children.filter(m=>m.isInstancedMesh)
  return {scene,focus,update,group,people}
}

test('the stands stay downhill of the finish and leave the runout open',()=>{
  for(const w of [course(0),course(1)]){
    const bays=standLayout(w)
    for(const side of [-1,1]){
      const bank=bays.filter(b=>b.side===side)
      assert.equal(bank.length,3)
      for(const b of bank){
        for(const u of [-1.98,0,1.98])for(const v of [-.57,0,2.85]){
          const {x,s}=b.point(u,v)
          assert.ok(s>w.length+4)
          assert.ok(side*(x-w.center(w.length))>10)
          assert.ok(b.y>w.height(x,s)+.3)
        }
      }
    }
  }
})

test('the first arrival lifts the hands and a seek restores every arm and flag',()=>{
  for(const w of [course(0),course(1)]){
    const {group,people,update}=fixture(w)
    const [,upper,lower,flags]=people
    const point=(mesh,i,h)=>{
      const m=new Matrix4()
      mesh.getMatrixAt(i,m)
      return new Vector3(0,h,0).applyMatrix4(m)
    }
    const hands=()=>Array.from({length:lower.count},(_,i)=>point(lower,i,.333))
    const sample=()=>people.map(m=>m.instanceMatrix.array.slice())
    update({s:0},0)
    assert.equal(group.visible,false)
    const p={s:w.length-127}
    update(p,60,null)
    assert.equal(group.visible,true)
    const rest=hands()
    update(p,60,{s:w.length-12})
    const cheer=hands()
    assert.ok(cheer.filter((h,i)=>h.y>rest[i].y+.42).length>lower.count*.45)
    const saved=sample()
    for(const gap of [0,45,130])for(let j=0;j<8;j++){
      update({s:w.length-gap},70+.22*j)
      const gloves=hands()
      for(let i=0;i<lower.count;i++){
        assert.ok(point(upper,i,.308).distanceTo(point(lower,i,0))<.0004)
      }
      assert.equal(flags.count,6)
      for(let i=0;i<flags.count;i++){
        const grip=point(flags,i,0)
        assert.ok(gloves.some(v=>v.distanceTo(grip)<.0004))
        assert.ok(point(flags,i,.78).y>grip.y+.59)
      }
    }
    update(p,60,{s:w.length-12})
    assert.deepEqual(sample(),saved)
  }
})

test('front photos cut away only the obstructing bank and restore it on the next lens',()=>{
  const w=course(1),{scene,focus,update,group}=fixture(w)
  const camera=new PerspectiveCamera(),shader={uniforms:{},fragmentShader:''}
  group.children[0].material.onBeforeCompile(shader)
  const {hiddenBank}=shader.uniforms
  const x=w.center(w.length)
  update({s:w.length},90)
  for(const side of [-1,1]){
    const lane=x+side*17.5,y=w.height(lane,w.length)+.8
    focus.value.set(lane,y,-w.length,0)
    for(const d of [6,11,23,-8]){
      camera.position.set(lane,y-.22*d,-w.length-d)
      scene.onBeforeRender(null,scene,camera)
      if(d===11||d===23)assert.equal(hiddenBank.value,lane)
      else assert.ok(Math.abs(hiddenBank.value-lane)>30)
    }
    camera.position.set(x,y,-w.length-26)
    focus.value.x=x
    scene.onBeforeRender(null,scene,camera)
    assert.ok(Math.abs(hiddenBank.value-x)>30)
  }
})
