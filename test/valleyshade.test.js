import test from 'node:test'
import assert from 'node:assert/strict'
import {course} from '../src/world.js'
import {valleyCover} from '../src/valleyshade.js'

const valley=course(1)
test('the rider samples the same sheltered snow as the ground in each light',()=>{
  const field=valleyCover(valley)
  assert.equal(field,valleyCover(valley))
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

test('icefall mountain shadows cross the run, with softer shading in snowfall',()=>{
  const world=valley,field=valleyCover(world)
  assert.equal(field,valleyCover(world))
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
