import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {headwall} from '../src/headwall.js'
import {lightCeiling} from '../src/sunpath.js'

const source=readFileSync(new URL('../assets/massif.bin',import.meta.url))
const original=Buffer.from(source)
const {width,height,data,view}=headwall(source,1025)
const altitude=k=>(data[k]+256*data[k+1])*.25

test('the rear massif stays uphill of the cameras and closes below the snow line on all four sides',()=>{
  const [,origin,datum,scale]=view
  assert.ok((origin-25*(height-1))*scale>500)
  assert.equal((width-1)%128,0)
  assert.equal((height-1)%128,0)
  let summit=-Infinity
  for(let j=0;j<height;j++)for(let i=0;i<width;i++){
    const z=(altitude(4*(i+j*width))-datum)*scale
    if(i===0||j===0||i===width-1||j===height-1)assert.ok(z< -1500)
    summit=Math.max(summit,z)
  }
  assert.ok(summit>2600&&summit<4400)
  assert.ok(source.equals(original))
})

test('reframed mountain casts across successive columns, and both low lights clear the summits',()=>{
  const shade=lightCeiling(data,width,height,25)
  let shadow=0,clear=0
  for(let j=0;j<height;j++)for(let i=0;i<width;i++){
    const k=4*(i+j*width),z=altitude(k)
    if(z<=view[2])continue
    assert.ok((shade[k]+256*shade[k+1])*.25>=z)
    assert.ok((shade[k+2]+256*shade[k+3])*.25>=z)
    if(data[k+2]===0)clear++
    if(data[k+2]===255)shadow++
  }
  assert.ok(shadow>1000&&clear>1000)
})
