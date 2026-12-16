import test from 'node:test'
import assert from 'node:assert/strict'
import {Box3,DoubleSide,Group,Line3,MathUtils,Quaternion,Raycaster,Vector3} from 'three'
import {createRider,placeRider} from '../src/rider.js'
import {gripPitch,poleLength} from '../src/poles.js'
import {motionClock} from '../src/motion.js'
import {BACKFLIP,LEFT_SPIN,GRAB} from '../src/stunts.js'
import {course,createRun} from '../src/world.js'

const flat=()=>0
const apex={speed:23,x:0,y:1.46,s:0,boardYaw:0,sink:0,flight:.51,air:1.46,jump:0,load:0,time:0}
const v=(...a)=>new Vector3(...a)

function kneeAngle(part,side){
  const thigh=part('thigh-'+side)
  const lower=part('shin-'+side).position.clone().sub(thigh.position)
  return lower.angleTo(v(0,1,0).applyQuaternion(thigh.quaternion))
}

test('a queued trick bends both knees over fixed boots and keeps the tips on the snow',()=>{
  const {root,update,record,seek,clearHistory}=createRider(null,null,flat)
  const part=name=>root.getObjectByName(name),sides=['left','right']
  const knee=side=>kneeAngle(part,side)
  for(const board of [false,true]){
    clearHistory()
    const start={...apex,board,air:0,y:0,flight:0,load:1,tuck:1}
    update(start,0,0)
    const hip=part('pelvis'),height=hip.position.y
    const head=part('helmet').getWorldPosition(v())
    const angles=sides.map(knee),feet=sides.map(s=>part('shin-'+s).position.clone())
    const ready={...start,preload:1,time:.2}
    const marks=update(ready,.2,.2)
    record(.2)
    const low=hip.position.clone()
    assert.ok(height-low.y>.055&&height-low.y<.09)
    assert.ok(head.y-part('helmet').getWorldPosition(v()).y>height-low.y)
    for(const [i,s] of sides.entries()){
      assert.ok(angles[i]-knee(s)>.14)
      assert.ok(feet[i].equals(part('shin-'+s).position))
      if(!board){
        const pole=part('pole-'+s)
        assert.ok(pole.position.equals(part('glove-'+s).position))
        assert.ok(Math.abs(pole.localToWorld(v(0,-poleLength,0)).y+.027)<.001)
      }
    }
    assert.equal(marks?.length||0,board?0:2)
    update({...start,time:.5},.3,.5)
    record(.5)
    assert.ok(seek(ready,.2)&&hip.position.equals(low))
    update({...start,time:.51},.01,.51)
    assert.ok(hip.position.y>low.y+.05)
  }
})

test('a cancelled preload settles gently and a takeoff releases before the grab at different rates',()=>{
  const rider=createRider(),plain=createRider()
  const height=r=>r.root.getObjectByName('pelvis').position.y
  for(const board of [false,true])for(const launch of [false,true])for(const hz of [20,60,120]){
    let previous=0
    for(let i=0;i<=hz*.6;i++){
      const t=i/hz,age=t-.3,flight=launch?Math.max(0,age):0
      const p={...apex,board,time:t,air:flight*(4.7-4.905*flight),jump:flight?4.7-9.81*flight:0,
        flight,load:flight?0:1,tuck:1,fold:Math.min(1,flight/.17),grab:Math.min(1,flight/.2)}
      const preload=age>0?0:Math.min(1,t/.12)
      plain.update(p,1/hz,t)
      rider.update({...p,preload},1/hz,t)
      const drop=height(plain)-height(rider)
      assert.ok(Math.abs(drop-previous)*hz<2.2)
      if(age===0)assert.ok(drop>.06)
      if(age>(launch?.09:.21))assert.equal(drop,0)
      previous=drop
    }
  }
})

test('a timed landing sinks behind the boots, then extends forward over the same edges',()=>{
  const snow=(x,s)=>.03*x-.24*s
  const ready=createRider(null,null,snow),plain=createRider(null,null,snow)
  const part=(r,name)=>r.root.getObjectByName(name)
  const hip=r=>part(r,'pelvis').position
  const span=r=>part(r,'glove-left').position.distanceTo(part(r,'glove-right').position)
  const {smoothstep}=MathUtils
  for(const board of [false,true])for(const hz of [20,60,120]){
    ready.clearHistory()
    let low,rise
    for(let i=0;i<=hz*1.25;i++){
      const time=i/hz,t=time-.5,s=29*time,air=t<0?-t*(4.7+4.905*t):0
      const p={...apex,time,board,s,air,y:snow(0,s)+air,speed:29,tuck:1,
        load:t<0?0:1+Math.exp(-13*t),flight:t<0?.96+t:0,jump:t<0?-4.7-9.81*t:0}
      const absorb=t<0?.42*smoothstep(t,-.35,0):
        (.42+.58*smoothstep(t,0,.11))*(1-smoothstep(t,.11,.31))
      const rebound=smoothstep(t,.12,.36)*(1-smoothstep(t,.36,.7))
      for(const r of [ready,plain]){
        placeRider(r.root,snow,p)
        r.update(r===ready?{...p,absorb,rebound}:p,1/hz,time)
      }
      ready.record(time)
      for(const side of ['left','right']){
        const boot='shin-'+side
        assert.ok(part(ready,boot).position.equals(part(plain,boot).position))
        if(!board&&t>=0){
          const pole=part(ready,'pole-'+side),tip=pole.localToWorld(v(0,-poleLength,0))
          assert.ok(pole.position.equals(part(ready,'glove-'+side).position))
          assert.ok(Math.abs(tip.y-snow(tip.x,-tip.z)+.027)<.001)
        }
      }
      if(i===hz*.6){
        low=hip(ready).clone()
        assert.ok(low.y<hip(plain).y-.09&&low.z>hip(plain).z+.03)
        assert.ok(span(ready)>span(plain)+.2)
        for(const side of ['left','right'])
          assert.ok(kneeAngle(n=>part(ready,n),side)<kneeAngle(n=>part(plain,n),side)-.17)
      }
      if(i===hz*.85){
        rise=hip(ready).clone()
        assert.ok(rise.y>hip(plain).y+.08&&rise.z<hip(plain).z-.05)
      }
      if(t>=.71)assert.ok(hip(ready).equals(hip(plain)))
    }
    assert.ok(ready.seek({board},.85)&&hip(ready).equals(rise))
    assert.ok(ready.seek({board},.6)&&hip(ready).equals(low))
  }
})

test('a second takeoff eases out the remaining compression or drive before another grab',()=>{
  const active=createRider(),plain=createRider()
  const point=(r,name)=>r.root.getObjectByName(name).position
  for(const board of [false,true])for(const field of ['absorb','rebound']){
    const start={...apex,board,air:0,flight:0,load:1,tuck:1}
    active.update({...start,[field]:1},0,0)
    plain.update(start,0,0)
    const delta=()=>point(active,'pelvis').clone().sub(point(plain,'pelvis'))
    const initial=delta()
    for(let i=1;i<=26;i++){
      const t=i/120,p={...start,time:t,air:t*(4.7-4.905*t),flight:t,jump:4.7-9.81*t,
        load:0,fold:MathUtils.smoothstep(t,0,.17),grab:MathUtils.smoothstep(t,.04,.19)}
      for(const r of [active,plain])r.update(p,1/120,t)
      if(i===1)assert.ok(initial.distanceTo(delta())<.02)
      if(t>=.19){
        assert.equal(delta().length(),0)
        assert.ok(point(active,'glove-right').equals(point(plain,'glove-right')))
      }
    }
  }
})

test('a spin stays vertical on a bank while a flip turns around the local lateral axis',()=>{
  const root=new Group(),slope=(x,s)=>.23*x-.32*s
  const p={...apex,x:7,s:103,boardYaw:.52}
  placeRider(root,slope,p)
  const original=root.position.clone(),base=root.quaternion.clone()
  for(const sign of [-1,1]){
    const spin=sign*1.36,flip=-sign*1.73
    placeRider(root,slope,{...p,spin,flip})
    const expected=v(0,1,0).applyAxisAngle(v(1,0,0),flip).applyQuaternion(base).applyAxisAngle(v(0,1,0),spin)
    assert.ok(v(0,1,0).applyQuaternion(root.quaternion).distanceTo(expected)<1e-10)
    placeRider(root,slope,{...p,flip:sign*2*Math.PI,spin:-sign*2*Math.PI})
    assert.ok(root.position.distanceTo(original)<1e-10)
    assert.ok(root.quaternion.angleTo(base)<1e-6)
  }
})

test('the off-axis rotation banks to either side without moving the centre of mass',()=>{
  const root=new Group()
  for(const board of [false,true])for(const sign of [-1,1]){
    const p={...apex,board,fold:1,flip:Math.PI,spin:Math.PI*sign}
    placeRider(root,flat,p)
    const pivot=board?v(-.005,.665,-.08):v(0,.646,-.022)
    const centre=root.localToWorld(pivot.clone())
    placeRider(root,flat,{...p,cork:sign})
    assert.ok(root.localToWorld(pivot).distanceTo(centre)<1e-8)
    const axis=v(0,1,0).applyQuaternion(root.quaternion)
    assert.ok(axis.x*sign>.55&&axis.y<-.75)
  }
})

test('the tuck draws equipment and wrists toward the centre while the hips stay on the flight arc',()=>{
  const {root,update}=createRider(),part=name=>root.getObjectByName(name)
  const width=()=>part('glove-left').position.distanceTo(part('glove-right').position)
  for(const board of [false,true]){
    const p={...apex,board}
    placeRider(root,flat,p)
    update(p,0,0)
    const span=width(),height=part('pelvis').getWorldPosition(v()).y
    for(const spin of [-1,1]){
      const trick={...p,fold:1,spin,flip:Math.PI}
      placeRider(root,flat,trick)
      update(trick,0,0)
      assert.ok(width()<span-.42)
      const hips=part('pelvis').getWorldPosition(v()).y
      assert.ok(Math.abs(hips-height)<.16)
      assert.ok(part('helmet').getWorldPosition(v()).y<hips-.15)
      assert.ok(part(board?'snowboard':'ski-right').getWorldPosition(v()).y>hips+.36)
    }
  }
})

test('the glove touches the running edge while the shaft stays outside the ski',()=>{
  const {root,update}=createRider(),part=name=>root.getObjectByName(name)
  for(const board of [false,true])for(const tweak of [0,.25,.5,.75,1]){
    const p={...apex,board,fold:1,grab:1,flip:2.6,spin:-2,tweak}
    placeRider(root,flat,p)
    update(p,0,0)
    const deck=part(board?'snowboard':'ski-right')
    // Local cross-section at the grab, between the bindings or ahead of the toe.
    const rail=board?new Box3(v(.132,.01,-.08),v(.135,.039,.08))
      :new Box3(v(.051,.002,-.43),v(.055,.031,-.26))
    function gap(name){
      const mesh=part(name),vertices=mesh.geometry.attributes.position
      const matrix=deck.matrixWorld.clone().invert().multiply(mesh.matrixWorld)
      let min=Infinity
      for(let i=0;i<vertices.count;i++){
        const point=v().fromBufferAttribute(vertices,i).applyMatrix4(matrix)
        min=Math.min(min,rail.distanceToPoint(point))
      }
      return min
    }
    root.updateMatrixWorld()
    assert.ok(gap('glove-right')<.004)
    assert.ok(gap('forearm-right')>.03)
    if(!board)assert.ok(gap('pole-right')>.008)
  }
})

test('a second grab extends one leg and opens the free arm while the grip stays fixed',()=>{
  const {root,update}=createRider(),part=name=>root.getObjectByName(name)
  for(const board of [false,true]){
    const p={...apex,board,fold:1,grab:1,flip:2.6,spin:-2}
    const rail=part(board?'snowboard':'ski-right'),free=part(board?'snowboard':'ski-left')
    const grip=board?v(.189,.022,.009):v(.124,.054,-.336)
    const hand=part('glove-right'),arm=new Line3(part('sleeve-right').position,hand.position)
    const front=part('thigh-left').position,rear=part('thigh-right').position
    placeRider(root,flat,p)
    update(p,0,0)
    const q=free.quaternion.clone(),initial=part('glove-left').position.clone(),prev=front.clone()
    for(let i=1;i<=40;i++){
      // A quick second jump can still carry the previous landing's recovery.
      const pose={...p,tweak:i/40,stumble:1-i/40}
      placeRider(root,flat,pose)
      update(pose,0,0)
      const wrist=rail.worldToLocal(hand.getWorldPosition(v()))
      assert.ok(wrist.distanceTo(grip)<.001)
      assert.ok(arm.closestPointToPoint(rear,true,v()).distanceTo(rear)>.19)
      assert.ok(prev.distanceTo(front)<.055)
      prev.copy(front)
    }
    assert.ok(kneeAngle(part,'left')>2.3&&kneeAngle(part,'right')<1.3)
    assert.ok(initial.distanceTo(part('glove-left').position)>.29)
    assert.ok(q.angleTo(free.quaternion)>.55)
  }
})

test('the pole shafts clear the sleeves from a racing tuck through a spin or grab',()=>{
  const {root,update}=createRider(),part=name=>root.getObjectByName(name)
  const fabric=root.children.filter(m=>/^(forearm|sleeve|jacket)/.test(m.name))
  for(const m of fabric)m.material.side=DoubleSide
  // Start outside the glove and catch exits as well as entries through a sleeve.
  const shaft=new Raycaster(v(),v(),.1,poleLength)
  for(const direction of [-1,0,1])for(const reach of [false,true]){
    for(let i=0;i<=114;i++){
      const t=i/120,u=Math.min(1,t/.17,(.95-t)/.19),fold=u*u*(3-2*u)
      const turn=t/.95,angle=2*Math.PI*turn*turn*(3-2*turn)
      const g=Math.max(0,Math.min(1,(t-.04)/.15,(.92-t)/.18))
      const p={...apex,time:t,flight:t,air:t*(4.7-4.905*t),jump:4.7-9.81*t,tuck:1,
        spin:direction*angle,flip:angle,fold,grab:reach?g*g*(3-2*g):0,
        tweak:reach&&t>.21&&t<.67?Math.sin((t-.21)/.46*Math.PI)**2:0}
      update(p,1/120,t)
      root.updateMatrixWorld()
      for(const side of ['left','right']){
        const pole=part('pole-'+side)
        shaft.ray.origin.setFromMatrixPosition(pole.matrixWorld)
        shaft.ray.direction.set(0,-1,0).transformDirection(pole.matrixWorld)
        const hit=shaft.intersectObjects(fabric,false).at(-1)
        assert.ok(!hit,`${side} shaft crossed ${hit?.object.name} at ${hit?.distance} m on frame ${i}`)
      }
    }
  }
})

test('the elbows clear the knees and grips stay rigid through entering and releasing a grab',()=>{
  const {root,update}=createRider(),part=name=>root.getObjectByName(name)
  const grip=new Quaternion().setFromAxisAngle(v(1,0,0),gripPitch)
  for(const board of [false,true])for(const spin of [-3,3])for(const together of [true,false]){
    const hand=part('glove-right'),elbow=part('sleeve-right'),knee=part('thigh-right')
    const arm=new Line3(hand.position,elbow.position)
    const q=new Quaternion(),prev=v()
    for(let i=0;i<=200;i++){
      const u=1-Math.abs(i/100-1)
      const fold=together?u:Math.min(1,2*u),grab=together?u:Math.max(0,2*u-1)
      update({...apex,board,spin,flip:-spin,fold,grab},0,0)
      if(i){
        assert.ok(hand.quaternion.angleTo(q)<.2)
        assert.ok(elbow.position.distanceTo(prev)<.046)
      }
      prev.copy(elbow.position)
      q.copy(hand.quaternion)
      assert.ok(arm.closestPointToPoint(knee.position,true,v()).distanceTo(knee.position)>.16)
      for(const side of ['left','right']){
        for(const bone of ['forearm','sleeve','shin','thigh']){
          assert.ok(Math.abs(part(bone+'-'+side).scale.y-1)<.02)
        }
        const pole=part('pole-'+side),glove=part('glove-'+side)
        assert.equal(pole.visible,!board)
        if(!board){
          assert.ok(pole.position.equals(glove.position))
          assert.ok(pole.quaternion.clone().multiply(grip).angleTo(glove.quaternion)<1e-6)
        }
      }
    }
  }
})

test('a linked board grab releases below the shoulder without whipping the wrist past the knee',()=>{
  const world=course(1),combo=BACKFLIP|LEFT_SPIN|GRAB
  const {root,update,record,seek,clearHistory}=createRider()
  const part=name=>root.getObjectByName(name)
  const hand=part('glove-right').position,knee=part('thigh-right').position
  const deck=part('snowboard'),arm=new Line3(hand,part('sleeve-right').position)
  const previous=v(),nearest=v()
  for(const hz of [24,60,120,144]){
    const run=createRun(world),p=run.p,clock=motionClock(run)
    Object.assign(p,{idle:false,board:true,speed:4})
    clearHistory()
    let linked=0,start=false,held=false,peak=0,saved
    for(let i=1;i<=13*hz;i++){
      let tricks=0
      if(!start&&p.s>=164){start=true;tricks=combo}
      else if(start){tricks=p.linkable&~linked;linked|=tricks}
      const pose=clock.advance(1/hz,{tuck:true,assist:true,tricks})
      if(pose.s<155)continue
      placeRider(root,world.height,pose)
      update(pose,1/hz,i/hz)
      record(i/hz)
      if(pose.grab===1){
        held=true
        const anchor=v(.189,.022,.009).applyQuaternion(deck.quaternion).add(deck.position)
        assert.ok(hand.distanceTo(anchor)<.001)
      }else if(held){
        peak=Math.max(peak,hand.distanceTo(previous)*hz)
        assert.ok(hand.y<1.05)
        assert.ok(arm.closestPointToPoint(knee,true,nearest).distanceTo(knee)>.18)
        if(!saved&&pose.grab<.25)saved={t:i/hz,position:hand.clone()}
      }
      previous.copy(hand)
      if(p.trickLandedAt>=0)break
    }
    assert.equal(linked,combo)
    assert.ok(p.trickLandedAt>0&&peak>0&&peak<10)
    assert.ok(saved&&seek(p,saved.t)&&hand.equals(saved.position))
  }
})

test('hard steering or braking frees the rear arm before a board landing goes off balance',()=>{
  const held=createRider(),free=createRider()
  const wrist=r=>r.root.getObjectByName('glove-right').position
  for(const correction of [{steer:1},{brake:1}])for(let i=0;i<=54;i++){
    const time=i/120,flight=.6+time
    const p={...apex,...correction,board:true,time,flight,fold:MathUtils.smoothstep(.4-time,0,.18)}
    held.update({...p,grab:p.fold},1/120,time)
    free.update(p,1/120,time)
    if(i===0)assert.ok(wrist(held).distanceTo(wrist(free))>.2)
    if(i>=48)assert.ok(wrist(held).equals(wrist(free)))
  }
})

test('replaying a grab and a stagger restores each contact pose and leaves the next run clean',()=>{
  const {root,update,record,seek}=createRider(),part=name=>root.getObjectByName(name)
  const hipHeight=()=>part('pelvis').position.y
  for(const board of [false,true]){
    const start={...apex,board,air:0,jump:0,flight:0,load:1}
    const air={...apex,board,fold:1,grab:1,tweak:1,flip:3.2,spin:.63}
    update(start,0,0)
    const upright=hipHeight()
    update(air,0,0)
    record(1)
    const hand=part('glove-right').position.clone(),foot=part('shin-left').position.clone()
    update({...start,stumble:1},0,0)
    record(2)
    const low=hipHeight()
    assert.ok(upright-low>.055)
    assert.ok(part('glove-right').position.y-part('glove-left').position.y>.5)
    seek(air,1)
    assert.ok(part('glove-right').position.equals(hand))
    assert.ok(part('shin-left').position.equals(foot))
    seek(start,2)
    assert.equal(hipHeight(),low)
    update(start,0,0)
    assert.equal(hipHeight(),upright)
  }
})

test('rival dyes stay local to that rider and leave the printed snow mask intact',()=>{
  const rival=createRider(null,null,null,{rival:true})
  const skier=createRider()
  function colors({root}){
    const c=root.getObjectByName('sleeve-left').geometry.attributes.color,mean=v()
    for(let i=0;i<c.count;i++)mean.add(v().fromBufferAttribute(c,i))
    return mean.divideScalar(c.count)
  }
  const a=colors(skier),b=colors(rival)
  assert.ok(a.x>4*a.y&&b.y>4*b.x&&b.z>3*b.x)
  const ink=r=>r.root.getObjectByName('ski-left').material.map.image.data
  const left=ink(skier),right=ink(rival)
  assert.notDeepEqual(left,right)
  for(let i=3;i<left.length;i+=4)assert.equal(left[i],right[i])
})
