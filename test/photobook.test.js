import test from 'node:test'
import assert from 'node:assert/strict'
import {mountain} from '../src/range.js'
import {expedition} from '../src/expedition.js'
import {photobook} from '../src/photobook.js'
import {createReplay} from '../src/replay.js'
import {herdPose} from '../src/wildlife.js'

const world=mountain(),sites=[...world.places,...world.habitats]
const photo={score:2,weather:0,altitude:3280,image:'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2Q=='}
function memory(){
  const files=new Map()
  return {files,getItem:key=>files.get(key),setItem:(key,data)=>files.set(key,data)}
}

test('the journal stores a single best preview per site outside the progress record',()=>{
  const store=memory(),trip=expedition(world,store)
  assert.equal(trip.photograph('gate',photo),'added')
  assert.equal(trip.photograph('gate',{...photo,score:1}),'kept')
  assert.equal(trip.state.album.gate.score,2)
  const next={...photo,weather:3}
  assert.equal(trip.photograph('gate',next),'replaced')
  assert.equal(trip.photograph('gate',{...next,score:3}),'replaced')
  trip.save()
  const saved=store.getItem('alpenglow-range-v1')
  assert.equal(store.files.size,2)
  assert.ok(!saved.includes('data:image'))
  const restored=expedition(world,store)
  assert.deepEqual(restored.state.album.gate,{...next,score:3})
  assert.equal(restored.state.found.size,0)
  assert.equal(restored.state.sightings.size,0)
})

test('all 22 actual targets are required for the album medal, awarded on the shutter',()=>{
  const store=memory(),trip=expedition(world,store)
  for(const site of sites){
    assert.ok(!trip.state.medals.has('album'))
    assert.equal(trip.photograph(site.id,photo),'added')
  }
  assert.equal(sites.length,22)
  assert.deepEqual([...trip.state.medals],['album'])
  assert.equal(expedition(world,store).state.album[sites.at(-1).id].score,2)
  assert.ok(JSON.parse(store.getItem('alpenglow-range-v1')).medals.includes('album'))
  store.files.delete('alpenglow-range-v1')
  assert.ok(expedition(world,store).state.medals.has('album'))
})

test('bad frames, unknown sites and blocked storage cannot erase or poison a collection',()=>{
  const store=memory(),book=photobook(world,store)
  book.keep('cloud',photo)
  for(const patch of [{score:4},{score:.5},{altitude:NaN},{weather:6},{image:'file:///bad.jpg'},
    {image:'data:image/png;base64,abcd'},{image:photo.image+'A'.repeat(96000)},{image:null}]){
    assert.equal(book.keep('cloud',{...photo,...patch}),'invalid')
  }
  assert.equal(book.keep('unknown',photo),'invalid')
  assert.deepEqual(book.album,{cloud:photo})
  store.files.set('alpenglow-photo-v1-spruce','bad data')
  store.files.set('alpenglow-photo-v1-gate',JSON.stringify({...photo,image:'blob:unsupported'}))
  assert.deepEqual(photobook(world,store).album,{cloud:photo})
  const offline=photobook(world,{getItem(){throw Error()},setItem(){throw Error()}})
  assert.equal(offline.keep('gate',photo),'session')
  assert.equal(offline.album.gate.score,2)
})

test('slow replay interpolates the herd clock independently of the simulation timer',()=>{
  const replay=createReplay(),site=world.habitats[0],encounter={id:site.id,at:12}
  const a={x:site.x,y:0,s:site.s,time:14,encounter,yaw:0}
  replay.record(60,a,1,0)
  replay.record(60.05,{...a,time:14.05},1,0)
  const mid=replay.sample(60.025)
  assert.equal(mid.time,a.time)
  assert.ok(Math.abs(mid.herdTime-14.025)<1e-9)
  const location=t=>herdPose(world,site,0,replay.sample(t)).s
  assert.ok(location(60)<location(60.025)&&location(60.025)<location(60.05))
})
