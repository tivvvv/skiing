import test from 'node:test'
import assert from 'node:assert/strict'
import {Group} from 'three'
import {course,createRun} from '../src/world.js'
import {motionClock} from '../src/motion.js'
import {createRider,placeRider} from '../src/rider.js'
import {forestGeometry,forestLayout} from '../src/forest.js'
import {branchFall} from '../src/branchfall.js'

test('pole snow starts at the pin on a bank, follows both racers and resets on restart',()=>{
  const world=course(1),group=new Group()
  const forest={trees:[],models:[],shake:events=>assert.equal(events.length,0)}
  const fx=branchFall(group,world,forest,{cloud:{value:{}}},()=>assert.fail('tree sound'))
  const [mesh]=group.children,g=mesh.geometry
  const {source,launch,bed,shape}=g.attributes
  const gate=world.gates[0]
  const event={kind:'gate',x:gate.x-gate.r,s:gate.s,time:2,side:-1,strength:1,seed:15}
  const read=t=>{
    fx.show(t)
    return [source,launch,bed,shape].map(a=>a.array.slice(0,g.instanceCount*a.itemSize))
  }
  fx.show(0,{idle:true,x:0,s:0})
  assert.equal(g.instanceCount,0)
  fx.flag(event)
  fx.flag({...event,time:2.4,x:gate.x+gate.r,rival:true,side:1,seed:27,strength:.6})
  read(1.99)
  assert.equal(mesh.visible,false)
  const first=read(2.05),count=g.instanceCount
  assert.ok(count>0)
  for(let i=0;i<count;i++){
    const x=source.getX(i),s=-source.getZ(i)
    assert.ok(Math.hypot(x-event.x,s-event.s)<.18)
    assert.ok(source.getY(i)>world.height(x,s))
    assert.ok(source.getW(i)>=2&&source.getW(i)+shape.getW(i)<3)
    assert.ok(launch.getZ(i)<0)
    assert.ok(Math.abs(bed.getX(i)-world.height(x,s))<.013)
  }
  const both=read(2.53)
  assert.ok(g.instanceCount>count&&g.instanceCount<2*count)
  assert.equal(group.children.length,1)
  const version=source.version
  read(2.73)
  assert.equal(source.version,version)
  read(4.8)
  assert.equal(mesh.visible,false)
  assert.deepEqual(read(2.62),both)
  assert.deepEqual(read(2.11),first)
  fx.reset()
  read(2.62)
  assert.equal(mesh.visible,false)
})

test('wind can shed a pocket without touching a tree, making a sound or replaying a hit',()=>{
  const world=course(0),forest=forestLayout(world),group=new Group()
  forest.models=forestGeometry()
  forest.shake=events=>assert.equal(events.length,0)
  const snow=branchFall(group,world,forest,{cloud:{value:{}}},()=>assert.fail('unexpected sound'))
  const mesh=group.children[0],g=mesh.geometry
  const {source,launch,shape,bed}=g.attributes
  const p={x:-18.5,s:14,weather:2}
  function sample(t){
    snow.show(t,p)
    return [source,launch,shape,bed].map(a=>a.array.slice(0,g.instanceCount*a.itemSize))
  }
  const first=sample(11.3)
  assert.ok(first[0].length>0)
  for(let i=0;i<g.instanceCount;i++){
    assert.ok(launch.getW(i)<0&&launch.getX(i)>0)
    assert.ok(source.getY(i)>bed.getX(i))
    assert.ok(shape.getW(i)>0&&shape.getW(i)<1.4)
  }
  const version=source.version
  sample(11.31)
  assert.equal(source.version,version)
  p.x=0;p.s=961
  sample(62)
  p.x=-18.5;p.s=14;p.weather=3
  assert.notDeepEqual(sample(11.3),first)
  p.weather=2
  assert.deepEqual(sample(11.3),first)
  snow.reset()
  assert.equal(mesh.visible,false)
  assert.deepEqual(sample(11.3),first)
})

test('a brush and trunk shake share the snow clock without replaying their sounds',()=>{
  const world=course(0),forest=forestLayout(world)
  forest.models=forestGeometry()
  const sounds=[],group=new Group(),cloud={value:{}}
  let lastShake
  forest.shake=(events,t)=>{lastShake={events,t}}
  const snow=branchFall(group,world,forest,{cloud},event=>sounds.push(event))
  const mesh=group.children[0],geometry=mesh.geometry,{source,launch,shape,bed}=geometry.attributes
  assert.equal(mesh.material.uniforms.flakeMap,cloud)
  const run=createRun(world,forest.obstacles),clock=motionClock(run)
  const rider=createRider(null,null,world.height),dt=1/60
  Object.assign(run.p,{idle:false,speed:4})
  function sample(t){
    snow.show(t)
    assert.equal(lastShake.t,t)
    assert.equal(mesh.material.uniforms.now.value,t)
    const count=geometry.instanceCount
    assert.equal(mesh.visible,count>0)
    return [source,launch,shape,bed].map(a=>a.array.slice(0,count*a.itemSize))
  }
  let brush,hit
  for(let i=0;i<280;i++){
    const t=17+(i+1)*dt
    const p=clock.advance(dt,{tuck:true,assist:true,turn:i<192?-1:0,progressiveTurn:true})
    placeRider(rider.root,world.height,p)
    rider.update(p,dt,t)
    snow.sample(p,rider.root,t)
    snow.show(t)
    if(!brush&&sounds.length===1)brush=sample(t)
    if(!hit&&sounds.length===2)hit=sample(t)
  }
  assert.deepEqual(sounds.map(e=>e.hit),[false,true])
  assert.equal(sounds[0].tree,sounds[1].tree)
  assert.ok(brush[0].length>0&&hit[0].length>2*brush[0].length)
  assert.ok(hit.every(array=>array.every(Number.isFinite)))
  assert.equal(geometry.instanceCount,hit[0].length/4)
  for(let i=0;i<geometry.instanceCount;i++){
    assert.ok(source.getY(i)>bed.getX(i))
    assert.ok(shape.getW(i)>0&&source.getW(i)+shape.getW(i)<sounds[1].time+1.8)
  }
  // A change of lens or advancing an existing burst only changes uniforms.
  const version=source.version
  snow.show(sounds[1].time+.12)
  assert.equal(source.version,version)
  for(const t of [sounds[1].time+2,sounds[0].time-.001,sounds[1].time+2]){
    sample(t)
    assert.equal(mesh.visible,false)
    assert.deepEqual(sample(sounds[0].time+.02),brush)
    assert.deepEqual(sample(sounds[1].time+.04),hit)
  }
  assert.equal(sounds.length,2)
  snow.reset()
  sample(sounds[1].time)
  assert.equal(lastShake.events.length,0)
  assert.equal(mesh.visible,false)
})
