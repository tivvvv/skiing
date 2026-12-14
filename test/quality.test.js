import test from 'node:test'
import assert from 'node:assert/strict'
import {resolution} from '../src/quality.js'

function frames(profile,count,ms){
  let ratio
  for(let i=0;i<count;i++)ratio=profile.sample(ms)
  return ratio
}

test('manual modes keep a fixed render scale and limit large drawing buffers',()=>{
  const smooth=resolution(3840,2160,1,1)
  assert.ok(smooth.ratio**2*3840*2160<=1800001)
  assert.equal(smooth.sample,undefined)
  assert.deepEqual(resolution(390,844,3,2),{ratio:2.25})
  assert.deepEqual(resolution(1280,800,1,2),{ratio:1})
})

test('automatic mode retains full detail through isolated long frames',()=>{
  const p=resolution(1360,800,2,0)
  assert.equal(p.ratio,2)
  for(let i=0;i<15;i++){
    p.sample(500)
    p.sample(81)
    assert.equal(frames(p,120,16.67),2)
  }
})

test('automatic mode handles late slowdowns, then recovers without oscillating',()=>{
  const p=resolution(1440,900,2,0)
  assert.equal(frames(p,1000,8.33),p.ratio)
  const reduced=frames(p,146,33.33)
  assert.ok(reduced<p.ratio)
  assert.equal(frames(p,250,16.67),reduced)
  assert.equal(frames(p,3600,16.67),p.ratio)
  const floor=frames(p,900,60)
  assert.equal(floor,.78)
  assert.equal(frames(p,400,60),floor)
})
