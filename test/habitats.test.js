import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene} from 'three'
import {mountain} from '../src/range.js'
import {expedition} from '../src/expedition.js'
import {motionClock} from '../src/motion.js'
import {createRun} from '../src/world.js'
import {forestLayout} from '../src/forest.js'
import {landmarks} from '../src/landmarks.js'
import {mountainLifts} from '../src/lift.js'
import {signSites} from '../src/wayfinding.js'
import {herdPose,wildlife} from '../src/wildlife.js'

const world=mountain(),scene=new Scene()
const forest=forestLayout(world)
const obstacles=[...forest.obstacles,...landmarks(scene,world).obstacles,
  ...mountainLifts(scene,world).obstacles,...signSites(world).map(o=>({...o,kind:'sign',r:.22}))]
function memory(saved){
  return {getItem:()=>saved,setItem(key,data){saved=data}}
}

test('glades have clear entries, ungroomed snow and a continuous return to the same piste',()=>{
  const ids=new Set([...world.places,...world.stops].map(q=>q.id))
  assert.equal(world.habitats.length,6)
  for(const h of world.habitats){
    assert.ok(!ids.has(h.id))
    ids.add(h.id)
    for(const s of [h.entry,h.exit])assert.equal(world.track(h,s),world.trails(s)[h.lane])
    assert.equal(world.track(h,h.s),h.x)
    assert.ok(Math.abs(world.trail(h.x,h.s))>h.radius+12)
    for(const o of forest.obstacles)assert.equal(world.clearing(o.x,o.s),false)
    for(let s=h.entry;s<h.exit;s++){
      const delta=world.height(world.track(h,s+1),s+1)-world.height(world.track(h,s),s)
      assert.ok(delta<.12&&delta>-.6)
    }
  }
})

test('navigation requires a deliberate exit, then steers both kits past all six herds and back',()=>{
  const run=createRun(world,obstacles),p=run.p
  const store=memory(),trip=expedition(world,store)
  for(const stop of world.stops)trip.state.unlocked.add(stop.id)
  for(const turn of [false,true])for(const board of [false,true])for(const h of world.habitats){
    run.reset()
    const motion=motionClock(run)
    trip.select(h.id)
    trip.start(p,trip.returnPoint(h))
    p.idle=false;p.speed=4;p.board=board
    const hz=board?30:60
    let choice,clearance=Infinity,saw=false
    while(p.s<h.exit+42&&p.time<130){
      if(p.s>=h.entry+10)choice??=p.time
      const hold=turn&&choice&&p.time-choice<.33
      motion.advance(1/hz,{pin:trip.pin,tuck:true,sprint:board,turn:hold?h.side:0,assist:true,progressiveTurn:true})
      trip.visit(p)
      if(p.hit)assert.fail(h.id+' collides with '+p.collision.kind)
      if(p.encounter?.id===h.id)saw=true
      if(Math.abs(p.s-h.s)<52){
        for(let i=0;i<(h.kind==='fox'?2:3);i++){
          const q=herdPose(world,h,i,p)
          clearance=Math.min(clearance,Math.hypot(p.x-q.x,p.s-q.s))
        }
      }
    }
    assert.ok(p.s>h.exit&&Math.abs(world.trail(p.x,p.s))<10,h.name)
    assert.equal(p.recoveries,0)
    assert.equal(p.tracking,null)
    assert.equal(trip.pin,turn?null:h)
    assert.equal(trip.state.sightings.has(h.id),turn)
    assert.equal(trip.stats.sightings,turn&&!board?1:0)
    assert.ok(!turn||saw)
    assert.ok(clearance>2,h.id+' clearance '+clearance)
  }
  const restored=expedition(world,store)
  assert.equal(restored.state.sightings.size,6)
  assert.ok(restored.state.medals.has('wild'))
})

test('an animal sighting is separate from sightseeing, including with a partial or damaged save',()=>{
  for(const sightings of [null,{},['cloud','cloud','gate','removed']]){
    const trip=expedition(world,memory(JSON.stringify({sightings,found:['gate','cloud']})))
    assert.deepEqual([...trip.state.found],['gate'])
    assert.equal(trip.state.sightings.size,Array.isArray(sightings)?1:0)
    const h=world.habitats[0],p=createRun(world).p
    Object.assign(p,{x:world.trails(h.entry)[h.lane],s:h.entry})
    assert.equal(trip.approach(p),Array.isArray(sightings)?null:h)
    trip.select(h.id)
    assert.equal(trip.approach(p),null)
    assert.equal(trip.nearby(p),h)
    trip.start(p,undefined,'wind')
    assert.equal(trip.pin,null)
    assert.equal(trip.approach(p),null)
  }
})

test('grazing, flight and a rewind render from the saved encounter time without advancing it',()=>{
  const scene=new Scene(),wild=wildlife(scene,world)
  for(const h of world.habitats){
    const p={x:h.x,s:h.s,y:world.height(h.x,h.s),time:10}
    world.alertHerd(p)
    const sample=t=>{
      const q={...p,time:t}
      wild.update(q,t+4,0)
      const group=scene.getObjectByName('Glade '+h.id)
      assert.ok(group.visible)
      return group.children[0].position.clone()
    }
    const a=sample(10.6),b=sample(12.7)
    assert.ok(a.distanceTo(b)>5)
    assert.ok(a.equals(sample(10.6)))
    assert.ok(b.equals(sample(12.7)))
    assert.deepEqual(p.encounter,{id:h.id,at:10})
    wild.update(p,10,3,{})
    assert.equal(scene.getObjectByName('Glade '+h.id).visible,false)
  }
})
