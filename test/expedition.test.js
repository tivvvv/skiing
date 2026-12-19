import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene} from 'three'
import {mountain} from '../src/range.js'
import {createRun} from '../src/world.js'
import {expedition} from '../src/expedition.js'
import {forestLayout} from '../src/forest.js'
import {landmarks} from '../src/landmarks.js'
import {mountainLifts} from '../src/lift.js'
import {signSites} from '../src/wayfinding.js'

function memory(value){
  return {getItem:()=>value,setItem(key,data){assert.equal(key,'alpenglow-range-v1');value=data}}
}

const world=mountain()
const {places,stops}=world
const scene=new Scene()
const lifts=mountainLifts(scene,world),sites=landmarks(scene,world)
const signs=signSites(world).map(({x,s})=>({kind:'sign',r:.22,x,s}))

test('all destinations are discoverable by skiing from the summit on either equipment',()=>{
  const run=createRun(world,[...forestLayout(world).obstacles,...sites.obstacles,...lifts.obstacles,...signs])
  for(const board of [false,true]){
    const trip=expedition(world,memory())
    for(const place of places){
      const p=run.reset()
      trip.start(p)
      trip.select(place.id)
      p.idle=false;p.board=board;p.speed=4
      const input={assist:true,tuck:true,sprint:board}
      let hit=false,maxAir=0
      while(p.time<310&&!p.done){
        input.pin=trip.pin
        for(let i=0;i<6;i++)run.step(1/120,input)
        trip.visit(p)
        hit||=!!p.collision
        maxAir=Math.max(maxAir,p.air)
      }
      assert.equal(trip.pin,null,place.name)
      assert.ok(trip.state.found.has(place.id))
      assert.equal(hit,false,place.name)
      assert.ok(p.done,place.name)
      assert.equal(p.recoveries,0)
      if(place.kind==='lake')assert.ok(maxAir<6,'lake exit must not launch the skier')
    }
    assert.equal(trip.state.found.size,places.length)
    assert.equal(trip.state.unlocked.size,stops.length)
    assert.ok(trip.state.medals.has('summits'))
    assert.ok(trip.state.medals.has('lift'))
  }
})

test('travel resets the trace, keeps the selected waypoint and does not claim intervening discoveries',()=>{
  const store=memory(),trip=expedition(world,store),p=createRun(world).p
  trip.start(p)
  const west=stops.find(o=>o.id==='west')
  assert.equal(trip.station(west.id),null)
  trip.start(p,west)
  assert.equal(p.s,0)
  p.x=west.x;p.s=west.s;p.time=12
  trip.visit(p)
  assert.equal(trip.station(west.id),west)
  assert.equal(trip.state.found.size,0)
  trip.select('summit')
  trip.start(p,west)
  assert.equal(trip.pin.id,'summit')
  assert.equal(trip.state.trace.length,1)
  assert.equal(p.y,world.height(p.x,p.s))
  p.x=trip.pin.x;p.s=trip.pin.s;p.time+=8
  trip.visit(p)
  assert.equal(trip.pin,null)
  assert.deepEqual([...trip.state.found],['summit'])
  const restored=expedition(world,store)
  assert.equal(restored.station(west.id),west)
  assert.deepEqual([...restored.state.found],['summit'])
  assert.equal(restored.state.trace.length,0)
})

test('unknown or inaccessible saves never prevent a new expedition',()=>{
  for(const store of [memory('{'),memory('null'),memory('{"medals":false,"found":["unknown"],"unlocked":["x"]}'),
    {getItem(){throw Error()},setItem(){throw Error()}}]){
    const trip=expedition(world,store)
    assert.deepEqual([...trip.state.unlocked],['north'])
    assert.equal(trip.state.found.size+trip.state.medals.size,0)
    trip.select('missing')
    assert.equal(trip.pin,null)
    trip.save()
  }
})

test('skating out of powder never snaps to the centre of the mountain',()=>{
  const run=createRun(world),p=run.p
  const s=957,x=world.trails(s)[0]-65
  Object.assign(p,{x,s,y:world.height(x,s),idle:false})
  for(let k=0;k<240;k++)run.step(1/120,{tuck:true,assist:true})
  assert.ok(p.s>s+2&&p.powder>.68)
  assert.ok(Math.abs(p.x-x)<1)
  run.recover()
  assert.equal(p.x,world.trails(p.s)[0])
  assert.equal(p.powder,0)
  assert.equal(p.y,world.height(p.x,p.s))
})

test('every station has a working arrival camera and its own unobstructed platform',()=>{
  for(const station of stops){
    const shot=lifts.ride(station)
    let last=Infinity
    for(let i=0;i<=10;i++){
      const point=shot.sample(shot.duration*i/10)
      const distance=Math.abs(point.s-station.s)
      assert.ok(distance<last)
      last=distance
      const eye=shot.camera.position
      assert.ok(eye.y>world.height(eye.x,-eye.z)+4)
      assert.ok(point.y>world.height(point.x,point.s)+7)
    }
  }
  for(const a of lifts.obstacles){
    for(const b of sites.obstacles){
      if(Math.abs(a.s-b.s)>a.r+(b.roofDepth??b.r))continue
      assert.ok(Math.abs(a.x-b.x)>a.r+(b.roofWidth??b.r),'mast overlaps a landmark at '+a.s)
    }
  }
})

test('the atlas suggests the current descent first and marks the correct branch after each saddle',()=>{
  const trip=expedition(world,memory())
  const site=id=>places.find(o=>o.id===id)
  const p={x:world.trails(240)[1],s:240}
  assert.equal(trip.nearby(p).id,'belfry')
  p.x=world.trails(240)[0]
  assert.equal(trip.nearby(p).id,'summit')
  assert.equal(world.route(600,site('blue')),1)
  assert.equal(world.route(1920,site('blue')),0)
  assert.equal(world.route(3950,site('east')),2)
  assert.equal(trip.returnPoint(site('summit')).id,'north')
  for(const station of stops)trip.state.unlocked.add(station.id)
  assert.equal(trip.returnPoint(site('summit')).id,'west')
  assert.equal(trip.returnPoint(site('belfry')).id,'north')
  assert.equal(trip.returnPoint(site('pine')).id,'middle')
  assert.equal(trip.returnPoint(site('east')).id,'woods')
  assert.equal(trip.returnPoint(site('water')).id,'harbor')
})
