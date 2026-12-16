import test from 'node:test'
import assert from 'node:assert/strict'
import {course,createRun} from '../src/world.js'
import {forestLayout,forestGeometry} from '../src/forest.js'
import {createRider,placeRider} from '../src/rider.js'
import {branchContacts} from '../src/branches.js'
import {BufferGeometry,Float32BufferAttribute,Group,Matrix4,Triangle,Vector3} from 'three'
import {motionClock} from '../src/motion.js'
import {controls} from '../src/controls.js'

const models=forestGeometry()

function checkEvent(event,world,tree){
  const {x,y,z,dx,dz,hit,strength,seed,sources}=event
  assert.equal(event.tree,tree)
  assert.ok(Math.abs(Math.hypot(dx,dz)-1)<1e-9)
  assert.ok(Number.isInteger(seed))
  assert.ok(hit?strength>=.85&&strength<=1:strength>=.4&&strength<=.65)
  assert.ok(sources.length>=2&&sources.length<=5)
  assert.deepEqual([x,y,z],sources[0].toArray())

  // The instance can lean and its spread can be clamped near the piste.
  // Each origin must still lie on a real card, clear of the local slope.
  const model=models[tree.variant],{position,uv}=model.attributes
  const indices=model.index.array,inverse=tree.matrix.clone().invert()
  const face=new Triangle(),q=new Vector3()
  for(const point of sources){
    assert.ok(point.y-world.height(point.x,-point.z)>.5)
    const target=point.clone().applyMatrix4(inverse)
    let onSpray=false
    for(let i=0;i<indices.length;i+=3){
      const a=indices[i]
      if(uv.getX(a)>.5&&uv.getY(a)<.5)continue
      face.setFromAttributeAndIndices(position,a,indices[i+1],indices[i+2])
      if(face.closestPointToPoint(target,q).distanceToSquared(target)<1e-10){
        onSpray=true
        break
      }
    }
    assert.ok(onSpray)
  }
}

test('live steering brushes a loaded bough and allows just one upgrade on trunk impact',()=>{
  const pad={turn:0,tuck:false,brake:false,back:false,jump:false,tricks:0}
  for(const index of [0,1]){
    const world=course(index),{trees,obstacles}=forestLayout(world)
    const contacts=branchContacts(trees,models,world)
    const run=createRun(world,obstacles),clock=motionClock(run)
    const rider=createRider(null,null,world.height)
    const key=index?'KeyD':'KeyA',dt=index?1/24:1/60
    const expected=trees.find(t=>Math.abs(t.s-(index?325.937:27))<.001)
    function steer(start,hold,board=false){
      const events=[],input=controls()
      run.reset()
      clock.reset()
      rider.clearHistory()
      contacts.reset()
      Object.assign(run.p,{idle:false,speed:4,board})
      input.down('KeyW')
      while(run.p.time<(index?15:5)){
        const seconds=run.p.time+1e-8
        if(seconds>=start&&seconds<start+hold)input.down(key)
        else input.up(key)
        const p=clock.advance(dt,input.sample(true,pad))
        placeRider(rider.root,world.height,p)
        rider.update(p,dt,run.p.time)
        contacts.sample(p,rider.root,run.p.time,event=>{
          checkEvent(event,world,expected)
          assert.equal(event.time,run.p.time)
          assert.equal(event.hit,!!p.hit)
          events.push(event)
        })
      }
      return events
    }
    const brush=index?steer(12,3.4):steer(0,3.4)
    assert.deepEqual(brush.map(e=>e.hit),[false])
    const collision=index?steer(11.45,3.4):steer(0,3.2)
    assert.deepEqual(collision.map(e=>e.hit),[false,true])
    assert.notEqual(collision[0].seed,collision[1].seed)
    assert.notEqual(collision[0].sources[0],collision[1].sources[0])
    assert.ok(collision[0].time<collision[1].time)
    if(!index)assert.deepEqual(steer(0,3.65,true).map(e=>e.hit),[false])
  }
})

// A thin fan on a flat bank lets both ends of a single display step
// miss the spray entirely while the moving glove crosses its centre.
function fixture(part='glove-left',pair=false){
  const card=new BufferGeometry()
  card.setAttribute('position',new Float32BufferAttribute([
    .8,1.5,.2, 1.8,1.5,.2, 1.8,1.5,-.2, .8,1.5,-.2
  ],3))
  card.setAttribute('uv',new Float32BufferAttribute([
    .006,.006, .494,.006, .494,.494, .006,.494
  ],2))
  card.setIndex([0,1,2,2,3,0])
  const tree={matrix:new Matrix4(),x:0,s:0,variant:0}
  const trees=[tree]
  if(pair)trees.push({...tree,x:1.31,matrix:new Matrix4().makeTranslation(1.31,0,0)})
  const contacts=branchContacts(trees,[card],{height:()=>0,seed:7})
  const root=new Group(),joint=new Group()
  root.add(joint)
  joint.name=part
  const events=[]
  function step(t,s,params={}){
    const p={x:1.3,y:1.5,s,speed:33,hit:0,recoveries:0,...params}
    root.position.set(p.x,p.y,-p.s)
    contacts.sample(p,root,t,e=>events.push(e))
  }
  return {step,root,joint,events,trees,reset:contacts.reset}
}

test('a collision between neighbouring trunks sends only one strong impulse',()=>{
  const {step,events,trees}=fixture('glove-left',true)
  const collision={kind:'tree',x:trees[1].x,s:0,strength:.74,yaw:0}
  step(0,-.62,{x:.69})
  step(.02,0,{x:.69,hit:1,collision})
  step(.04,.07,{x:.69,hit:.96,collision})
  assert.equal(events.length,1)
  assert.equal(events[0].tree,trees[1])
  assert.equal(events[0].hit,true)
})

test('tree load follows the incoming strike even when deflected towards another obstacle',()=>{
  const {step,events,trees,reset}=fixture('glove-left',true)
  for(const kind of ['lift','lodge','tree','tree']){
    reset()
    const collision={kind,x:trees[1].x,s:0,yaw:-.82,strength:events.length?.91:.07}
    step(0,-.62,{x:.69})
    step(.02,0,{x:.69,hit:1,collision})
    if(kind!=='tree')assert.equal(events.length,0)
  }
  assert.equal(events.length,2)
  assert.ok(events[0].strength<.55&&events[1].strength>.95)
  assert.equal(events[0].dx,Math.sin(-.82))
  assert.equal(events[0].dz,-Math.cos(-.82))
})

test('sweep follows the hand or visible deck and preserves earlier event snapshots after reset',()=>{
  for(const part of ['glove-left','ski-left','snowboard']){
    const {step,joint,events,reset}=fixture(part)
    joint.visible=false
    step(0,-.55)
    step(.04,.55)
    assert.equal(events.length,0)
    joint.visible=true
    for(let i=0;i<2;i++){
      reset()
      step(0,-.55)
      step(.04,.55)
      step(.04,.55)
      step(.05,.56)
    }
    assert.equal(events.length,2)
    assert.deepEqual(events[0],events[1])
    assert.notEqual(events[0],events[1])
    assert.notEqual(events[0].sources[0],events[1].sources[0])
    assert.ok(events.every(e=>!e.hit))
  }
})

test('the open piste needs no joint traversal or world matrices',()=>{
  const {step,root,events}=fixture()
  root.traverse=root.updateMatrixWorld=()=>assert.fail('unneeded pose traversal')
  for(let i=0;i<60;i++)step(i/60,.5*i-15,{x:14})
  assert.deepEqual(events,[])
})

test('overflight, a lateral miss, another obstacle and discontinuities cannot shake a tree',()=>{
  const {step,events,reset}=fixture()
  for(const params of [{y:13},{y:2.1},{x:1.78},{x:2,hit:1},{idle:true},{done:true}]){
    reset()
    step(0,-.55,{...params,hit:0})
    step(.04,.55,params)
  }
  for(const [to,params] of [[.04,{recoveries:1}],[.25,{}],[-.1,{}],[.003,{}]]){
    reset()
    step(0,-.55)
    step(to,.55,params)
  }
  reset()
  step(0,0)
  step(.04,0)
  step(.08,0)
  assert.deepEqual(events,[])
})
