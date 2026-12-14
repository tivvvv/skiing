import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {hamlets} from '../src/hamlets.js'

const {width,height,data}=hamlets()
test('valley lights stay on the low terraces of the shared elevation map',()=>{
  const dem=readFileSync(new URL('../assets/massif.bin',import.meta.url))
  let lamps=0,stream=0,windows=0
  for(let i=0;i<width;i++){
    let floor=Infinity,highest=-Infinity
    for(let j=0;j<height;j++){
      const k=(i+j*width)*4
      // Undo the same rotation and translation as the distant mountain material.
      const u=(i+.5)*12800/width,v=(j+.5)*3200/height-1200
      const x=Math.round((6000+.8*u-.6*v)/25)
      const y=Math.round((3300+.6*u+.8*v)/25)
      const z=dem.readUInt16LE(4*(x+y*1025))*.25
      floor=Math.min(floor,z)
      if(data[k+2]){
        stream++
        assert.equal(data[k+3],0,'no lights over open water')
        assert.ok(z<1250)
      }
      if(data[k+3]>0){
        highest=Math.max(highest,z)
        lamps++
        if(data[k+3]>90)windows++
      }
    }
    assert.ok(highest-floor<90)
  }
  assert.ok(stream>width&&lamps>width&&windows>250)
})

test('the valley atlas is reproducible and its clamped edges do not streak up the mountain',()=>{
  assert.deepEqual(hamlets().data,data)
  for(let i=0;i<width*height;i++){
    if(i<width||i>=width*(height-1)||i%width===0||i%width===width-1){
      assert.ok(data.subarray(i*4,i*4+4).every(v=>v===0))
    }
  }
})
