import test from 'node:test'
import assert from 'node:assert/strict'
import {Group,MeshLambertMaterial,PerspectiveCamera,Scene,Vector3} from 'three'
import {course,createRun} from '../src/world.js'
import {bindImprint,tracks} from '../src/snowprint.js'
import {createRival,rivalRun} from '../src/rival.js'
import {motionClock} from '../src/motion.js'
import {controls} from '../src/controls.js'
import {createBeam} from '../src/headlamp.js'
import {forestLayout} from '../src/forest.js'
import {createLift} from '../src/lift.js'
import {createLodges} from '../src/lodges.js'

test('the two lines race the player physics through bends, gates, takeoffs and clean landings',()=>{
  for(const index of [0,1]){
    const world=course(index),race=rivalRun(world),{p}=race
    const player=createRun(world)
    Object.assign(player.p,{speed:4,idle:false})
    assert.ok(p.x>2&&p.x<5)
    assert.equal(p.y,world.height(p.x,0))
    assert.equal(p.s,0)
    assert.equal(p.time,0)
    let led=false,passed=false,spin=false,grab=false,extended=false
    const dt=1/120
    while(!p.done||!player.p.done){
      const x=p.x,y=p.s
      race.advance(dt)
      player.step(dt,{assist:true,tuck:true})
      assert.ok(Math.max(p.time,player.p.time)<120)
      assert.ok(Math.hypot(p.x-x,p.s-y)<=43*dt+.001)
      assert.ok(Math.abs(p.x-world.center(p.s))<world.width(p.s))
      if(player.p.s<650){
        if(p.s>player.p.s+.5)led=true
        if(led&&p.s<player.p.s-.5)passed=true
      }
      if(p.grab>.6)grab=true
      if(p.tweak===1)extended=true
      if(Math.abs(p.spin)>Math.PI)spin=true
    }
    assert.ok(passed)
    assert.equal(p.recoveries,0)
    assert.equal(p.passed,world.gates.length)
    assert.ok(p.hits>=.8*p.passed&&p.carveMetres>.33*world.length)
    assert.ok(grab&&p.trickScore>0&&p.tricksLanded>=2)
    assert.equal(spin,index===1)
    assert.equal(extended,index===1)
    assert.ok(index?p.time<player.p.time:p.time>player.p.time)
    const finish={...p}
    let stopped
    for(let i=0;i<240;i++)stopped=race.advance(1/30)
    assert.deepEqual(p,finish)
    assert.ok(stopped.s>world.length&&stopped.speed<.1)
  }
})

test('a player reacting to the air and landing cues can beat the expert on either kit',()=>{
  const world=course(1),scene=new Scene()
  const obstacles=[...forestLayout(world).obstacles,...createLift(scene,world).obstacles,...createLodges(scene,world).obstacles]
  for(const board of [false,true]){
    const run=createRun(world,obstacles),race=rivalRun(world,obstacles),keys=controls()
    const motion=motionClock(run,race),{p}=run
    Object.assign(p,{idle:false,speed:4,board})
    keys.down('KeyW')
    // At 60 Hz allow ten frames to see a cue and act. One half-second
    // turn sets up the two closely spaced crests after the first split.
    let turn=-1,air=0,last=-120,cue='',age=0,released=false
    for(let frame=0;!p.done&&frame<7200;frame++){
      if(turn<0&&Math.ceil(world.length-p.s)<=1780){
        keys.down('KeyD')
        turn=frame
      }
      if(turn>=0&&frame===turn+30)keys.up('KeyD')
      air=p.air>.15?air+1:0
      if(air===11&&frame-last>=108){
        keys.down('KeyG')
        last=frame
      }
      if(frame===last+6)keys.up('KeyG')
      if(cue!==p.absorbCue){cue=p.absorbCue;age=0}
      age++
      if(cue==='release'&&age===11){
        keys.up('KeyW')
        released=true
      }
      if(released&&(!p.flight||cue==='press'&&age===11)){
        keys.down('KeyW')
        released=false
      }
      motion.advance(1/60,keys.sample(true,{turn:0}))
      assert.equal(p.collision,null)
    }
    assert.ok(p.done&&!race.p.done)
    assert.ok(p.tricksLanded>0&&p.recoveries===0)
  }
})

test('fixed race steps preserve the finish and difficulty across refresh rates and restarts',()=>{
  const race=rivalRun(course(0)),{p}=race
  function finish(hz,hard){
    race.reset(hard)
    assert.equal(p.trickScore,0)
    assert.equal(p.done,false)
    while(!p.done&&p.time<120)race.advance(1/hz)
    assert.ok(p.done)
    return {...p}
  }
  const easy=finish(30,false),hard=finish(90,true)
  assert.ok(hard.time<easy.time-2&&hard.trickScore>easy.trickScore)
  assert.deepEqual(finish(60,true),hard)
  assert.deepEqual(finish(144,false),easy)
})

test('the rival leaves room on a converging line without moving the player or forcing a result',()=>{
  for(const index of [0,1]){
    const world=course(index),race=rivalRun(world)
    const player=createRun(world),keys=controls()
    function ride(hz,aware,mark=-1,board=false){
      const dt=1/hz,motion=motionClock(player,aware?race:null)
      player.reset();race.reset()
      Object.assign(player.p,{speed:4,idle:false,board})
      keys.clear();keys.down('KeyW')
      let release=null,gap=Infinity,passes=0,lead=0
      while(!player.p.done||!race.p.done){
        const p=player.p
        if(release===null&&Math.ceil(world.length-p.s)<=mark){
          keys.down('KeyD')
          release=p.time+.45
        }
        if(release&&p.time>=release-1e-8){keys.up('KeyD');release=0}
        const x=race.p.x,s=race.p.s
        const pose=motion.advance(dt,keys.sample(true,{}))
        const q=aware?race.pose:race.advance(dt)
        assert.ok(Math.hypot(race.p.x-x,race.p.s-s)<=43*Math.ceil(dt*120)/120+.001)
        assert.ok(Math.max(race.p.time,p.time)<120)
        if(p.done||race.p.done)continue
        const diff=q.s-pose.s
        if(diff*lead<0)passes++
        lead=diff
        gap=Math.min(gap,Math.hypot(diff,q.x-pose.x))
      }
      return {gap,passes,time:race.p.time,player:player.p.time,hits:race.p.hits}
    }
    // Hold W, tap right once at the distance shown on the HUD.
    const mark=index?2815:2060
    const solo=ride(60,false,mark),duel=ride(60,true,mark)
    assert.ok(solo.gap<.4&&duel.gap>1.3)
    assert.equal(duel.player,solo.player)
    assert.ok(duel.passes>=2&&duel.hits>=.8*world.gates.length)
    const straight=ride(30,true)
    assert.ok(index?straight.time<straight.player:straight.time>straight.player)
    assert.equal(ride(90,true).time,straight.time)
    const board=ride(60,true,-1,true)
    assert.ok(board.gap>1.3&&board.hits>=.8*world.gates.length)
    assert.deepEqual(ride(60,true,mark),duel)
  }
})

test('a quick cut before a crest leaves room to land side by side on either kit',()=>{
  for(const [index,board,mark,frames] of [
    [1,false,290,8],[1,false,475,18],[1,false,710,42],[0,true,480,42]
  ]){
    const world=course(index),run=createRun(world),race=rivalRun(world)
    const clock=motionClock(run,race),keys=controls(),p=run.p,q=race.body
    Object.assign(p,{idle:false,speed:4,board})
    keys.down('KeyW')
    const key=board?'KeyA':'KeyD'
    let first=-1,gap=Infinity
    for(let i=0;p.s<mark+90&&i<2400;i++){
      if(first<0&&p.s>=mark){
        first=i
        keys.down(key)
      }
      if(first>=0&&i===first+frames)keys.up(key)
      const x=q.x,s=q.s
      clock.advance(1/60,keys.sample(true,{turn:0}))
      assert.ok(Math.hypot(q.x-x,q.s-s)<.72)
      if(first>=0)gap=Math.min(gap,Math.hypot(p.x-q.x,p.y-q.y,p.s-q.s))
    }
    assert.ok(first>0&&p.s>=mark+90)
    assert.ok(gap>1.1,mark+' m, gap '+gap)
    assert.equal(q.recoveries,0)
    assert.equal(q.collision,null)
  }
})

test('both riders protect the passing side on the same ticks, including a paused redraw',()=>{
  const world=course(1),run=createRun(world),race=rivalRun(world)
  const clock=motionClock(run,race),p=run.p,q=race.body
  const input={assist:true,tuck:true}
  function ride(hz){
    run.reset();race.reset();clock.reset()
    Object.assign(p,{idle:false,speed:4})
    assert.equal(p.passGuard,0)
    assert.equal(q.passGuard,0)
    const values=[]
    for(let frame=1;frame<=hz*48;frame++){
      const pose=clock.advance(1/hz,input)
      if(frame%(hz/30))continue
      values.push([pose.passGuard,race.pose.passGuard])
      clock.pause()
      const held=clock.advance(0,input)
      assert.deepEqual([held.passGuard,race.pose.passGuard],values.at(-1))
    }
    return values
  }
  const values=ride(60)
  assert.ok(values.some(([a,b])=>a*b<-.1))
  assert.deepEqual(ride(120),values)
  run.recover()
  assert.equal(p.passGuard,0)
})

test('the rival briefly checks the passing side on clear snow, with the shoulders following',()=>{
  for(const index of [0,1]){
    const world=course(index),player=createRun(world),race=rivalRun(world)
    const clock=motionClock(player,race),q=race.body,p=player.p
    Object.assign(p,{idle:false,speed:4})
    let last=-10,peak=0,start=0,seen=0
    const sides=new Set()
    while(p.time<52){
      const before=q.glance
      clock.advance(1/120,{assist:true,tuck:true})
      assert.equal(p.glance,0)
      assert.equal(p.shoulderCheck,0)
      assert.ok(Math.abs(q.glance-before)<.055)
      if(!q.glance&&!q.shoulderCheck)continue
      assert.ok(!q.flight&&!q.hit&&!q.pole&&!q.fold)
      assert.ok(world.gates[q.passed].s>q.s+4)
      if(!before&&q.glance){
        assert.ok(q.time-last>5)
        assert.ok(!q.shoulderCheck)
        start=q.time
      }
      if(Math.abs(q.glance)>.5){
        const side=(p.x-q.x)*Math.cos(q.boardYaw)-(p.s-q.s)*Math.sin(q.boardYaw)
        assert.ok(q.glance*side>0&&Math.abs(side)<6)
        sides.add(Math.sign(q.glance))
        peak=Math.max(peak,Math.abs(q.glance))
      }
      if(before&&!q.glance){
        assert.ok(q.shoulderCheck)
        assert.ok(q.time-start>.5&&q.time-start<.9)
        last=q.time
        seen++
      }
    }
    assert.ok(seen>=2&&seen<6)
    assert.ok(sides.has(-1))
    if(index)assert.ok(sides.has(1))
    assert.ok(peak>.8&&peak<=(index?.9:1))
  }
})

test('a distant skier never draws a glance, and a restart cancels one in progress',()=>{
  const race=rivalRun(course(0)),q=race.body
  for(let i=0;i<400;i++){
    race.step(1/120,{...q,x:q.x-3,s:q.s+28})
    assert.equal(q.glance,0)
  }
  race.reset()
  for(let i=0;i<216;i++)race.step(1/120,{...q,x:q.x-3.6})
  assert.ok(q.glance<-.8&&q.shoulderCheck<-.8)
  race.reset()
  assert.equal(q.glance,0)
  assert.equal(q.shoulderCheck,0)
  assert.equal(race.pose.glance,0)
})

test('the same pass has identical results at irregular frame intervals, including sub-tick redraws',()=>{
  const world=course(1),player=createRun(world),race=rivalRun(world)
  const clock=motionClock(player,race),input={assist:true,tuck:true}
  function finish(interval){
    player.reset();race.reset();clock.reset()
    Object.assign(player.p,{speed:4,idle:false})
    let i=0
    while(!player.p.done||!race.p.done){
      const dt=interval(i++)
      clock.advance(dt,input)
      if(!player.p.done&&!race.p.done)assert.equal(player.p.time,race.p.time)
      if(i%73===0){
        const before={...race.pose}
        clock.pause()
        clock.advance(0,input)
        assert.deepEqual(race.pose,before)
      }
      assert.ok(i<15000)
    }
    return {player:{...player.p},opponent:{...race.p}}
  }
  const baseline=finish(()=>1/120)
  assert.deepEqual(finish(()=>1/24),baseline)
  assert.deepEqual(finish(i=>.021+.015*Math.sin(i*2.7)),baseline)
})

test('a manual recovery leaves the opponent on course and a restart returns both to the line',()=>{
  const world=course(0),player=createRun(world),race=rivalRun(world)
  const clock=motionClock(player,race)
  clock.advance(.05,{})
  assert.equal(race.p.time,0)
  Object.assign(player.p,{speed:4,idle:false})
  for(let i=0;i<120;i++)clock.advance(1/60,{tuck:true})
  const before={...race.p}
  player.recover();clock.reset()
  clock.advance(1/240,{})
  assert.deepEqual(race.p,before)
  clock.advance(1/240,{})
  assert.equal(race.p.time,before.time+1/120)
  assert.ok(race.p.s>before.s)
  player.reset();race.reset();clock.reset()
  assert.equal(player.p.s,0)
  assert.equal(race.pose.s,0)
  assert.equal(race.p.time,0)
})

test('the finish panel and last replay frame stop at the winning tick even on a slow frame',()=>{
  const world=course(0)
  function finish(hz){
    const player=createRun(world),race=rivalRun(world),clock=motionClock(player,race)
    Object.assign(player.p,{speed:4,idle:false,board:true})
    while(!player.p.done&&player.p.time<90)clock.advance(1/hz,{assist:true,tuck:true})
    assert.ok(player.p.done&&!race.p.done)
    assert.equal(race.p.time,player.p.time)
    assert.equal(race.pose.s,race.p.s)
    return world.length-race.p.s
  }
  assert.equal(finish(24),finish(120))
})

function snowSurface(scene,detail=true){
  const material=new MeshLambertMaterial()
  bindImprint(material,scene,detail)
  const shader={uniforms:{},fragmentShader:'// IMPRINT_NORMAL\n// IMPRINT_COLOR'}
  material.onBeforeCompile(shader)
  return Object.fromEntries(Object.entries(shader.uniforms).map(([k,u])=>[k,u.value]))
}

function rowAt(map,x,s){
  const {width,height,data}=map.image
  const base=(Math.floor(s*40)&(height-1))*width
  const mid=Math.floor(x*40)
  return Array.from({length:41},(_,i)=>data[base+((mid+i-20)&(width-1))])
}

test('the two cuts follow the actual tucked stance, break during flight and restart at landing',()=>{
  const scene=new Scene(),world=course(0),player=createRun(world)
  const rival=createRival(scene,world),clock=motionClock(player,rival.race)
  const ski=rival.root.getObjectByName('ski-right')
  const {rivalFoot,rivalStance,rivalMap,rivalBows}=snowSurface(scene)
  Object.assign(player.p,{speed:4,idle:false})
  let tucked=false,carved=false,flight=false,landed=false
  for(let i=1;i<=720;i++){
    const playerPose=clock.advance(1/60,{tuck:true,assist:true})
    rival.update(playerPose,1/60,i/60)
    const p=rival.pose
    assert.equal(rivalFoot.x,p.x)
    assert.equal(rivalFoot.y,-p.s)
    assert.equal(rivalStance.z,ski.position.x)
    assert.equal(rivalBows.y,.076*p.carve)
    if(p.air>.4){
      assert.equal(rivalFoot.w,0)
      assert.equal(rivalBows.x,0)
      assert.ok(rowAt(rivalMap,p.x,p.s).every(v=>v===128))
      flight=true
    }
    if(p.air>.015||p.load<=0||p.speed<10)continue
    if(Math.abs(p.carve)>.5)carved=true
    if(ski.position.x<.16)tucked=true
    if(flight&&!landed){
      const row=rowAt(rivalMap,p.x,p.s-.18)
      assert.ok(Math.min(...row.slice(0,20))<128&&Math.min(...row.slice(20))<128)
      landed=true
    }
  }
  assert.ok(tucked&&carved&&landed)
  rival.dispose()
})

test('the loaded ski cuts deeper and the two fields retain independent banks at a crossing',()=>{
  const scene=new Scene(),lines=tracks(scene,true),player=tracks(scene)
  const {rivalMap,printMap}=snowSurface(scene)
  const {p}=createRun(course(0))
  Object.assign(p,{x:0,speed:30,load:1,idle:false,carve:.8,boardYaw:0,yaw:0,slip:0,skiStance:.22})
  for(let i=0;i<=20;i++)lines.stamp({...p,s:i*.5})
  const row=rowAt(rivalMap,0,5)
  assert.ok(Math.min(...row.slice(0,20))<Math.min(...row.slice(20)))
  assert.ok(row[11]<128&&row[28]<128&&row[20]===128&&Math.max(...row)>128)
  assert.ok(rowAt(printMap,0,5).every(v=>v===128))
  for(let i=0;i<=20;i++)player.stamp({...p,s:i*.5,board:true,skiStance:0,x:.5*(i-10),yaw:Math.PI/4})
  assert.ok(rowAt(printMap,0,5)[20]<128)
  assert.deepEqual(rowAt(rivalMap,0,5),row)
  lines.dispose()
  player.dispose()
})

test('rewind restores the rival, powder, grooves and live pose without changing the race',()=>{
  const scene=new Scene(),world=course(1),player=createRun(world)
  const rival=createRival(scene,world),root=scene.getObjectByName('rival')
  const clock=motionClock(player,rival.race)
  const plume=scene.children.find(o=>o.isGroup&&o!==root).children[0]
  const {rivalMap,rivalArchive,rivalBounds,rivalFoot,rivalStance}=snowSurface(scene)
  const far=snowSurface(scene,false)
  assert.equal(far.rivalArchive,rivalArchive)
  assert.equal(far.rivalFoot,rivalFoot)
  assert.notEqual(far.archive,rivalArchive)
  assert.equal(far.rivalMap,undefined)
  let freed=0
  for(const map of [rivalMap,rivalArchive])map.addEventListener('dispose',()=>freed++)
  const helmet=root.getObjectByName('helmet')
  function frame(){
    const {geometry:g}=plume
    return {
      position:root.position.toArray(),rotation:root.quaternion.toArray(),
      helmet:helmet.quaternion.toArray(),snow:g.instanceCount,
      grains:g.attributes.origin.array.slice(),feet:rivalFoot.toArray(),
      stance:rivalStance.toArray(),grooves:rivalMap.image.data.slice()
    }
  }
  rival.update(player.p,.02,0)
  assert.equal(root.visible,false)
  assert.equal(rival.p.time,0)
  Object.assign(player.p,{speed:4,idle:false,weather:2})
  const shots=new Map()
  for(let i=1;i<=1200;i++){
    const pose=clock.advance(1/30,{assist:true,tuck:true})
    rival.update(pose,1/30,i/30)
    if(i>=960&&i%60===0)shots.set(i,{image:frame(),pose:{...pose}})
  }
  const live=shots.get(1200),score={...rival.p}
  assert.ok(live.image.snow>0&&live.image.grooves.some(v=>v<128))
  const history=rivalArchive.image.data.slice(),bounds=rivalBounds.clone()
  assert.ok(bounds.y>bounds.x+230)
  for(const i of [960,1140,1020,960,960]){
    const {pose,image}=shots.get(i)
    rival.seek(pose,i/30)
    assert.deepEqual(frame(),image)
  }
  rival.update(player.p,0,40)
  assert.deepEqual(frame(),live.image)
  assert.deepEqual(rivalArchive.image.data,history)
  assert.deepEqual(rivalBounds,bounds)
  assert.deepEqual(rival.p,score)
  rival.update(clock.advance(1/30,{}),1/30,40+1/30)
  assert.ok(rival.p.s>score.s)
  rival.reset()
  assert.ok(!root.visible&&!plume.visible)
  assert.equal(rivalBounds.y,rivalBounds.x)
  assert.equal(rivalFoot.w,0)
  assert.ok(rivalMap.image.data.every(v=>v===128))
  assert.equal(rival.p.time,0)
  rival.dispose()
  assert.equal(freed,2)
  assert.equal(scene.children.length,0)
})

test('crossing a real wake, scrubbing backward and resuming restores the same spray pressure',()=>{
  const scene=new Scene(),world=course(0),player=createRun(world)
  const rival=createRival(scene,world),clock=motionClock(player,rival.race)
  const cloud=scene.children.find(o=>o.isGroup&&o!==rival.root).children[0]
  const {chaser,heading,pace}=cloud.material.uniforms
  Object.assign(player.p,{idle:false,speed:4,board:true})
  function sample(){
    return {feet:chaser.value.toArray(),aim:heading.value.toArray(),speed:pace.value,wash:rival.wash()}
  }
  const frames=[]
  for(let i=1;i<=20*60;i++){
    const p=clock.advance(1/60,{assist:true,tuck:true})
    rival.update(p,1/60,i/60)
    if(i<13*60)continue
    const shot=sample()
    assert.ok(shot.wash>=0&&shot.wash<1)
    if(i%30===0||shot.wash>.6)frames.push({at:i/60,pose:{...p},shot})
  }
  const best=frames.reduce((a,b)=>a.shot.wash>b.shot.wash?a:b)
  assert.ok(best.shot.wash>.5&&best.at>16&&best.at<20)
  const far=frames.find(f=>!f.shot.wash)
  assert.ok(far)
  const live=frames.at(-1)
  for(const frame of [best,far,best,far]){
    rival.seek(frame.pose,frame.at)
    assert.deepEqual(sample(),frame.shot)
  }
  rival.update(live.pose,0,live.at)
  assert.deepEqual(sample(),live.shot)
  rival.reset()
  assert.equal(rival.wash(),0)
  rival.dispose()
})

test('a pass cannot fill the lens or hide the player, including a change of photo angle',()=>{
  const scene=new Scene(),camera=new PerspectiveCamera(),world=course(0)
  const previous=scene.onBeforeRender
  const rival=createRival(scene,world),root=scene.getObjectByName('rival')
  const player=Object.freeze({...createRun(world).p,idle:false})
  rival.update(player,0,0)
  rival.seek(player,0)
  assert.ok(root.visible)
  assert.equal(root.position.x,rival.p.x)
  rival.race.advance(1/60)
  rival.update(player,1/60,1/60)
  function visible(x,y,z){
    camera.position.set(x,y,z)
    scene.onBeforeRender(null,scene,camera)
    return root.visible
  }
  assert.ok(visible(0,2,10))
  assert.ok(!visible(8,.85,0))
  assert.ok(!visible(root.position.x,.85,root.position.z))
  assert.ok(visible(-8,.85,0))
  const helmet=root.getObjectByName('helmet').material
  assert.equal(helmet.opacity,1)
  assert.ok(visible(8,4.3,0))
  assert.equal(helmet.opacity,1)
  assert.ok(visible(8,.85,2))
  assert.equal(helmet.opacity,1)
  rival.dispose()
  assert.equal(scene.onBeforeRender,previous)
})

test('an overlapping jacket fades on a lean even with fixed feet, then clears the sightline',()=>{
  const scene=new Scene(),camera=new PerspectiveCamera(),world=course(0)
  scene.userData.antialias=true
  scene.userData.beam=createBeam()
  const player=new Group(),chest=new Group()
  chest.name='jacket'
  player.add(chest)
  scene.add(player)
  const rival=createRival(scene,world,null,[],player)
  rival.update({...createRun(world).p,idle:false},0,0)
  const haze=scene.getObjectByName('Light in the snow')
  const spray=haze.parent.children[0]
  const {emitter}=spray.material.uniforms
  assert.equal(haze.material.uniforms.emitter,emitter)
  assert.equal(scene.getObjectByName('headlamp-glow').material.uniforms.emitter,emitter)
  const jacket=scene.getObjectByName('rival').getObjectByName('jacket')
  const m=jacket.material
  assert.ok(m.alphaToCoverage&&!m.alphaHash)
  const center=jacket.localToWorld(new Vector3(0,.12,0))
  camera.position.copy(center)
  camera.position.x+=4
  function coverage(lean){
    chest.position.set(center.x-4,center.y-.12,center.z+lean)
    scene.updateMatrixWorld(true)
    scene.onBeforeRender(null,scene,camera)
    // Only the source and new births fade. Older particles stay in view.
    assert.equal(spray.parent.visible,true)
    assert.equal(emitter.value,m.opacity)
    return m.opacity
  }
  assert.equal(coverage(0),0)
  assert.ok(coverage(1)>.1&&coverage(1)<.9)
  assert.equal(coverage(2),1)
  assert.equal(coverage(0),0)
  rival.dispose()
})
