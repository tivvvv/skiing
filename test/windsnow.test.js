import test from 'node:test'
import assert from 'node:assert/strict'
import {Group,Scene} from 'three'
import {course} from '../src/world.js'
import {iceGrains} from '../src/snowrelief.js'
import {spindrift} from '../src/spindrift.js'

test('ice highlights remain sparse and balanced in all four viewing directions',()=>{
  const {size,data}=iceGrains()
  assert.deepEqual(data,iceGrains().data)
  assert.equal(data.length,size*size*4)
  const area=[0,0,0,0]
  let active=0,bright=0
  for(let i=0;i<data.length;i++){
    area[i%4]+=data[i]/255
    if(data[i])active++
    if(data[i]>=192)bright++
  }
  // A mip texel stores mean illuminated area, including empty snow.
  // Limiting all four channels prevents a dense glitter band on a turn.
  for(const a of area)assert.ok(a>size*size*.001&&a<size*size*.0025)
  assert.ok(Math.max(...area)<Math.min(...area)*1.2)
  assert.ok(active<.02*size*size&&bright>.1*active&&bright<.3*active)
})

test('crosswind spines follow the ground and restore after weather changes and seeking',()=>{
  const scene=new Scene(),group=new Group(),world=course(1)
  const shade=(x,s,m)=>.2*m+.12*Math.sin(x+s)+.12
  scene.userData.shadowAt=shade
  scene.add(group)
  const update=spindrift(group,world)
  const [cloud]=group.children
  const {geometry:g,material}=cloud
  const {position,span,axis}=g.attributes
  const rider={x:-16,s:1234,weather:1}
  update(rider,17)
  assert.equal(group.children.length,1)
  assert.equal(material.depthWrite,false)
  for(let i=0;i<position.count;i+=2){
    const x=position.getX(i),s=-position.getZ(i)
    assert.ok(Math.abs(position.getY(i)-world.height(x,s))<.003)
    assert.ok(Math.abs(span.getW(i)-shade(x,s,1))<.0001)
    assert.ok(axis.getX(i)>0&&span.getZ(i)<0)
    assert.equal(position.getY(i),position.getY(i+1))
  }
  const copy=Object.values(g.attributes).map(a=>a.array.slice())
  update({...rider,weather:3},18)
  assert.ok(Math.abs(span.getW(0)-shade(position.getX(0),-position.getZ(0),3))<.0001)
  update({x:27,s:163,weather:3},2)
  update(rider,17)
  Object.values(g.attributes).forEach((a,i)=>assert.deepEqual(a.array,copy[i]))
  assert.equal(material.uniforms.time.value,17)
  g.dispose()
  material.dispose()
})
