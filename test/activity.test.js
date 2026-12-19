import test from 'node:test'
import assert from 'node:assert/strict'
import {activities,activityLabel,attempt} from '../src/activity.js'
import {expedition} from '../src/expedition.js'
import {mountain} from '../src/range.js'
import {createRun} from '../src/world.js'
import {motionClock} from '../src/motion.js'
import {BACKFLIP,GRAB} from '../src/stunts.js'

const world=mountain()
function memory(){
  let data
  return {getItem:()=>data,setItem(key,v){data=v}}
}

// Run the actual input filters, assistance, flight and scoring. No edits
// to position, velocity or the gate states after leaving the start.
function play(id,{board=false,assistOnly=false,hz=60,store=memory()}={}){
  const run=createRun(world),p=run.p
  const trip=expedition(world,store)
  trip.start(p,undefined,id)
  const {session}=trip,{activity}=session
  const clock=motionClock({...run,step(dt,input){run.step(dt,input);trip.tick(p)}})
  p.board=board;p.speed=4;p.idle=false
  let fired=-1,hold=0,turn=0
  const durations=[0,.15,.65,.25,0,0,.25,.2,0]
  while(!session.result&&p.time<90){
    const i=session.events.length,mark=activity.points[i]
    const input={assist:true,tuck:true}
    if(!assistOnly&&mark&&i!==fired){
      if(id==='flight'){
        if(activityLabel(session,p,{}).ready){input.tricks=BACKFLIP|GRAB;fired=i}
      }else if(mark.s-p.s<(id==='wind'?34:35)){
        turn=Math.sign(activity.marks[i][1])
        hold=Math.round(hz*(id==='wind'?.6:durations[i]))
        fired=i
      }
    }
    if(hold>0){input.turn=turn;input.progressiveTurn=true;hold--}
    clock.advance(1/hz,input)
  }
  assert.ok(session.result,id)
  return session
}

test('all three gold routes accept deliberate inputs on skis and a board',()=>{
  for(const board of [false,true]){
    const slalom=play('wind',{board})
    assert.equal(slalom.hits,8)
    assert.equal(slalom.result.level,3)
    const flight=play('flight',{board})
    assert.equal(flight.hits,5)
    assert.equal(flight.result.level,3)
    const sprint=play('pines',{board})
    assert.equal(sprint.penalty,0)
    assert.equal(sprint.result.level,3)
  }
})

test('holding tuck alone earns no medals or flight points',()=>{
  for(const id of ['wind','flight','pines']){
    const session=play(id,{assistOnly:true})
    assert.equal(session.result.level,0)
    if(id==='flight')assert.equal(session.result.total,0)
    if(id==='pines')assert.equal(session.penalty,(9-session.hits)*3)
  }
})

test('best marks persist across starts, inferior results and cancelled attempts',()=>{
  const store=memory()
  for(const id of ['wind','flight','pines']){
    const best=play(id,{store}).result
    assert.ok(best.record)
    const next=play(id,{store,assistOnly:true})
    assert.equal(next.result.record,false)
    const trip=expedition(world,store)
    trip.start(createRun(world).p,undefined,id)
    assert.equal(trip.session.activity.best,best.total)
    assert.equal(trip.session.activity.level,3)
    trip.cancel()
    trip.save()
    assert.equal(trip.session,null)
    assert.equal(trip.state.activity,null)
  }
  const restored=expedition(world,store)
  assert.ok(restored.state.activities.every(a=>a.level===3))
  assert.equal(restored.state.unlocked.size,1)
  assert.ok(activities(world,{pines:-1,flight:'x',wind:20}).every(a=>!a.best))
})

test('a rotated gate samples the crossing instant and can only score once',()=>{
  const p={x:-3,s:97,time:1,air:0}
  const course={kind:'slalom',levels:[1,2,3],points:[{x:0,s:100,angle:Math.PI/4,r:1}]}
  const session=attempt(course,p)
  session.tick({x:3,s:103,time:2,air:0})
  assert.equal(session.events[0].at,1.5)
  assert.equal(session.result.total,1)
  session.tick(p)
  assert.equal(session.events.length,1)
})

test('a flight needs both a trick at the ring and a scoring landing',()=>{
  const p={x:0,s:0,time:0,trickScore:500}
  const course={kind:'trick',levels:[300,400,500],points:[{x:0,s:10,angle:0,r:7}]}
  const session=attempt(course,p)
  session.tick({...p,s:11,time:.5,flight:.25,trickName:'后空翻'})
  assert.equal(session.result,null)
  session.tick({...p,s:31,time:1,flight:0})
  assert.equal(session.result.total,0)
  assert.equal(session.events[0].hit,false)
  const ground=attempt(course,p)
  ground.tick({...p,s:12,time:.6,flight:0})
  assert.equal(ground.result.total,0)
})

test('a turn cue follows the side of the ski line rather than the overall bend',()=>{
  const activity=activities(world)[2],point=activity.points[2]
  const s=point.s-50,p={s,x:world.trails(s)[2],time:20}
  assert.ok(point.x>p.x)
  const session={activity,events:[{at:2},{at:10}],value:()=>10}
  assert.match(activityLabel(session,p,{}).detail,/↖/)
})
