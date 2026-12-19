import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera} from 'three'
import {course,createRun} from '../src/world.js'
import {mountain} from '../src/range.js'
import {panorama} from '../src/valley.js'
import {expedition} from '../src/expedition.js'

const world=mountain()
const dt=1/120
function start(w,s,x,speed,board){
  const run=createRun(w)
  Object.assign(run.p,{s,x,speed,board,y:w.height(x,s),idle:false})
  return run
}

test('ice carries momentum and lets the tail drift while the edge cuts a shallower arc',()=>{
  for(const board of [false,true]){
    function simulate(w,input){
      const run=start(w,world.lake.s-10,40,26,board)
      for(let i=0;i<55;i++)run.step(dt,input)
      return run.p
    }
    // Identical gradient and entry velocity on both surfaces.
    const snow={...world,lakeRadius:()=>2}
    const edge=simulate(world,{turn:1}),soft=simulate(snow,{turn:1})
    assert.equal(edge.ice,1)
    assert.equal(edge.sink,0)
    assert.ok(soft.sink>0)
    assert.ok(edge.yaw<soft.yaw&&edge.slip>soft.slip)
    for(const input of [{},{brake:true}])assert.ok(simulate(world,input).speed>simulate(snow,input).speed)
  }
})

test('all three approaches brake to walking pace without a cut or forced stop',()=>{
  const s=5780
  for(const board of [false,true])for(const x of world.trails(s)){
    for(const action of [{},{tuck:true},{sprint:true}]){
      const {p,step}=start(world,s,x,40,board)
      const input={assist:true,...action}
      let braking=0
      while(!p.done&&p.time<60){
        const speed=p.speed
        step(dt,input)
        if(p.runout>.2&&p.brake>.2)braking+=dt
        if(p.s>6080)assert.ok(speed-p.speed<6*dt)
      }
      assert.ok(p.done&&p.speed>.5&&p.speed<1.5)
      assert.ok(p.brake>.2&&braking>5)
      assert.equal(p.flight,0)
      assert.equal(p.recoveries,0)
    }
  }
})

test('jump protection is confined to the final braking distance in exploration',()=>{
  for(const w of [course(0),course(1),world]){
    const s=w.length-16
    const run=start(w,s,w.center(s),10,false)
    run.step(dt,{jump:true})
    if(w.explore)assert.equal(run.p.flight,0)
    else{
      assert.ok(run.p.flight>0)
      assert.equal(run.p.runout,0)
      assert.equal(run.p.ice,0)
    }
  }
  const run=start(world,world.length-100,0,20,false)
  run.step(dt,{jump:true})
  assert.ok(run.p.flight>0)
})

test('valley distance follows the three-dimensional path and excludes returns and lift rides',()=>{
  const trip=expedition(world,{getItem(){return null},setItem(){}}),p=createRun(world).p
  trip.start(p)
  p.x+=3;p.s+=4;p.y-=12
  trip.visit(p)
  assert.equal(trip.stats.distance,13)
  const harbor=world.stops.at(-1)
  Object.assign(p,{x:harbor.x,s:harbor.s,recoveries:1})
  trip.visit(p)
  assert.equal(trip.stats.distance,13)
  assert.equal(trip.stats.unlocked,1)
  p.x=world.lake.x;p.s=world.lake.s
  trip.visit(p)
  trip.visit(p)
  assert.equal(trip.stats.discovered,1)
  trip.start(p,harbor)
  assert.deepEqual(trip.stats,{origin:harbor.name,distance:0,discovered:0,unlocked:0,sightings:0})
  p.x=world.lake.x;p.s=world.lake.s
  trip.visit(p)
  assert.equal(trip.stats.discovered,0)
})

test('the arrival camera clears every approach and never edits the replay pose or lens',()=>{
  for(const x of [-625,...world.trails(world.length),625])for(const helmet of [true,false]){
    const {p}=start(world,world.length,x,1,false)
    p.done=true;p.time=198;p.brake=.32
    const original={...p}
    const lens=new PerspectiveCamera(69,16/9,.05,35000)
    lens.position.set(x,p.y+2.9,5-p.s)
    lens.lookAt(x,p.y,-p.s)
    const startPosition=lens.position.clone(),rotation=lens.quaternion.clone()
    const shot=panorama(world,p,lens,helmet),camera=shot.camera
    for(let i=0;i<=160;i++){
      const pose=shot.sample(i/16)
      const eye=camera.position
      assert.ok(eye.y>world.height(eye.x,-eye.z)+1.3)
      assert.ok(Math.abs(camera.quaternion.length()-1)<1e-6)
      assert.equal(pose.speed,0)
      if(i>16)assert.equal(pose.brake,0)
    }
    assert.ok(camera.position.y>p.y+24)
    assert.ok(camera.fov<=56)
    assert.ok(lens.position.equals(startPosition)&&lens.quaternion.equals(rotation))
    assert.deepEqual(p,original)
  }
})
