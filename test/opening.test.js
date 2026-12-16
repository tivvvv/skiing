import test from 'node:test'
import assert from 'node:assert/strict'
import {course} from '../src/world.js'
import {openingStrips,restoreStrip} from '../src/opening.js'
import {slopeGeometry} from '../src/slopegeometry.js'
import {valleyCover,installValley} from '../src/valleyshade.js'

for(const index of [0,1])test('course '+index+' keeps terrain and seams intact after worker transfer',()=>{
  const world=course(index)
  const strips=openingStrips(world,[0,2])
  const buffers=new Set()
  for(const strip of strips){
    buffers.add(strip.indices.buffer)
    for(const a of Object.values(strip.attributes))buffers.add(a.array.buffer)
  }
  const moved=structuredClone(strips,{transfer:[...buffers]})
  assert.deepEqual(moved.map(s=>[s.index,s.dense]),[[0,false],[0,true],[2,false]])
  assert.equal(moved[0].indices.buffer,moved[2].indices.buffer)
  const generate=slopeGeometry(world)
  for(const strip of moved){
    const geometry=restoreStrip(strip)
    const rows=generate(strip.index,strip.dense)
    let step
    do{step=rows.next()}while(!step.done)
    const expected=step.value
    expected.computeBoundingSphere()
    assert.deepEqual(geometry.boundingSphere,expected.boundingSphere)
    assert.deepEqual(geometry.index.array,expected.index.array)
    assert.deepEqual(Object.keys(geometry.attributes),Object.keys(expected.attributes))
    for(const [name,a] of Object.entries(expected.attributes)){
      const actual=geometry.getAttribute(name)
      assert.equal(actual.itemSize,a.itemSize)
      assert.equal(actual.normalized,a.normalized)
      assert.deepEqual(actual.array,a.array)
    }
  }
})

test('installed valley shadows agree with local sampling for all weather',()=>{
  const world=course(1)
  const original=valleyCover(world)
  const copy=installValley(world,original.data.slice())
  assert.equal(valleyCover(world),copy)
  assert.equal(copy.width,original.width)
  assert.equal(copy.height,original.height)
  let shaded=0
  for(const weather of [0,1,2,3]){
    for(let s=0;s<=world.length;s+=43){
      for(const offset of [-150,0,150]){
        const x=world.center(s)+offset
        const shade=copy.shadowAt(x,s,weather)
        assert.equal(shade,original.shadowAt(x,s,weather))
        if(shade>0)shaded++
      }
    }
  }
  assert.ok(shaded>0)
})
