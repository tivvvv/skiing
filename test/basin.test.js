import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene} from 'three'
import {course,createRun} from '../src/world.js'
import {debris} from '../src/moraine.js'
import {valleyCover} from '../src/valleyshade.js'

const valley=course(3)
test('the rider samples the same sheltered snow as the ground in each light',()=>{
  const field=valleyCover(valley)
  assert.equal(field,valleyCover(course(3)))
  const {width,height,data,shadowAt}=field
  assert.equal(data.length,4*width*height)
  for(const [weather,channel,strength] of [[0,1,.93],[1,2,.93],[2,1,.26],[3,3,.93]]){
    let sum=0
    for(let i=1;i<width-1;i+=3)for(let j=1;j<height-1;j+=7){
      const s=(j+.5)*4-96,x=(i+.5-width*.5)*4
      const value=shadowAt(x,s,weather)
      const sample=k=>data[4*k+channel]*strength/255
      const k=j*width+i
      assert.equal(value,sample(k))
      const middle=.25*(value+sample(k+1)+sample(k+width)+sample(k+width+1))
      assert.ok(Math.abs(shadowAt(x+2,s+2,weather)-middle)<1e-6)
      sum+=value
    }
    assert.ok(sum>0)
  }
  let shaded=0
  for(let s=0;s<valley.length;s++){
    const x=valley.center(s)
    const clear=shadowAt(x,s,0)
    assert.ok(shadowAt(x,s,2)<=clear)
    if(clear>.5)shaded++
  }
  assert.ok(shaded>150&&shaded<valley.length*.6)
})

test('each outcrop is planted in its slope, outside both playable margins',()=>{
  const scene=new Scene(),field=valleyCover(valley)
  const clock={value:12}
  debris(scene,field.rocks,null,{image:field},{},{},clock)
  assert.equal(scene.children.length,1)
  const {geometry,material}=scene.children[0]
  assert.equal(material.uniforms.clock,clock)
  const v=geometry.attributes.position
  const count=v.count/field.rocks.length
  assert.ok(Number.isInteger(count))
  // Share smooth snow normals within a block, never between neighbouring
  // blocks. Keep the entire deposit addressable with 16-bit indices.
  const index=geometry.index.array
  assert.ok(index instanceof Uint16Array)
  assert.ok(geometry.attributes.normal.array.every(Number.isFinite))
  const stride=index.length/field.rocks.length
  assert.ok(Number.isInteger(stride))
  for(let i=0;i<index.length;i++){
    assert.equal(Math.floor(index[i]/count),Math.floor(i/stride))
  }
  for(let start=0;start<v.count;start+=count){
    let high=-Infinity,low=Infinity
    for(let i=start;i<start+count;i++){
      const x=v.getX(i),s=-v.getZ(i)
      assert.ok(Math.abs(x-valley.center(s))>valley.width(s)+23)
      const gap=v.getY(i)-valley.height(x,s)
      low=Math.min(gap,low)
      high=Math.max(gap,high)
    }
    assert.ok(low<0&&high>0)
  }
  material.dispose()
  geometry.dispose()
})

test('four optional wind lips allow a natural takeoff beside a smoother centre',()=>{
  function cross(station,offset){
    const {p,step}=createRun(valley)
    const x=valley.center(station)+offset,s=station-43
    Object.assign(p,{x,s,y:valley.height(x,s),idle:false,speed:28})
    for(let k=0;k<600&&p.s<station+54;k++)step(1/120,{})
    assert.ok(p.s>=station+54)
    assert.equal(p.air,0)
    assert.equal(p.recoveries,0)
    return p.maxAir
  }
  for(const [station,offset] of [[824,-20],[1203,30],[2108,30],[2510,-30]]){
    assert.ok(cross(station,offset)>.5)
    assert.ok(cross(station,0)<.2)
  }
})

test('icefall mountain shadows cross the run, with softer shading in snowfall',()=>{
  const world=course(2),field=valleyCover(world)
  assert.equal(field,valleyCover(world))
  assert.deepEqual(field.rocks,[])
  let dark=0,changes=0
  for(let s=0;s<world.length;s++){
    const at=m=>field.shadowAt(world.center(s),s,m)
    const light=at(0)
    assert.ok(light>=0&&light<=1)
    assert.ok(Math.abs(at(2)-light*.26/.93)<1e-6)
    if(light>.45)dark++
    if(Math.abs(light-at(1))>.45)changes++
  }
  assert.ok(dark>150&&dark<world.length*.45)
  assert.ok(changes>150)
})
