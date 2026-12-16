import test from 'node:test'
import assert from 'node:assert/strict'
import {Box3,PerspectiveCamera,Plane,Ray,Vector3} from 'three'
import {course,createRun} from '../src/world.js'
import {createRider,placeRider} from '../src/rider.js'
import {cameraRig} from '../src/camera.js'
import {motionClock} from '../src/motion.js'
import {lodgeBoundary} from '../src/obstacles.js'

test('a fast tuck increases near-snow parallax without a lens zoom',()=>{
  const {root}=createRider(),{p}=createRun(course(0))
  const world={height:(x,s)=>-.3*s}
  const surface=new Plane(new Vector3(0,1,-.3).normalize(),0)
  function pass(speed,tuck){
    const camera=new PerspectiveCamera(48,1.6,.16,35000)
    const rig=cameraRig(camera,world,root)
    Object.assign(p,{s:0,x:0,y:0,idle:false,tuck,speed})
    rig.reset(p)
    function draw(){
      rig.update(p,0,1,p.time,1/60,1440,900)
      camera.updateMatrixWorld()
    }
    draw()
    const near=new Vector3(.75,-.64,0)
    const dir=near.clone().unproject(camera).sub(camera.position).normalize()
    const mark=new Ray(camera.position,dir).intersectPlane(surface,new Vector3())
    p.s+=speed/60/Math.hypot(1,.3)
    p.y=world.height(p.x,p.s)
    draw()
    mark.project(camera)
    return {motion:Math.hypot(mark.x-near.x,mark.y-near.y),lens:camera.fov}
  }
  assert.deepEqual(pass(7,1),pass(7,0))
  const high=pass(36,0),tuck=pass(36,1)
  assert.equal(high.lens,tuck.lens)
  assert.ok(tuck.motion>high.motion*1.15&&tuck.motion<high.motion*1.35)
})

test('a landing compresses the camera once and leaves the horizon level',()=>{
  const {root}=createRider(),{p}=createRun(course(0))
  const world={height:()=>0}
  for(const hz of [20,30,60,120])for(const mode of [0,1]){
    const camera=new PerspectiveCamera(48,1.6,.16,35000)
    const rig=cameraRig(camera,world,root)
    Object.assign(p,{idle:false,speed:32,tuck:1,impact:0})
    rig.reset(p)
    const frame=dt=>rig.update(p,mode,1,p.time,dt,1440,900)
    frame(0)
    const height=camera.position.y,pitch=camera.rotation.x
    let peak=0,when=0,previous=0
    for(let i=0;i<=hz;i++){
      p.impact=Math.max(0,1-i/hz*3.2)
      frame(1/hz)
      const dip=height-camera.position.y
      assert.ok(Math.abs(camera.rotation.x-pitch)<.0002)
      if(i<.15*hz){
        frame(0)
        assert.equal(height-camera.position.y,dip)
      }
      if(dip>peak){peak=dip;when=i/hz}
      else assert.ok(dip<=previous+1e-7)
      previous=dip
    }
    assert.ok(when>.06&&when<.16)
    assert.ok(mode===0?peak>.13&&peak<.16:peak>.06&&peak<.08)
    assert.ok(previous<1e-5)
  }
})

test('a blow rolls toward the contact with one damped rebound and no wall clock phase',()=>{
  const {root}=createRider(),{p}=createRun(course(0))
  for(const mode of [0,1,2]){
    const camera=new PerspectiveCamera(48,1.6,.16,35000)
    const rig=cameraRig(camera,{height:()=>0},root)
    function sample(time,side,strength,delay){
      Object.assign(p,{idle:false,speed:18,hit:0,collision:null,time:4})
      rig.reset(p)
      rig.update(p,mode,1,time,0,1440,900)
      const y=camera.position.y
      Object.assign(p,{time:4+delay,hit:1-delay*1.9,collision:{at:4,yaw:0,turn:0,strength,side}})
      rig.update(p,mode,1,time+delay,delay,1440,900)
      const roll=camera.rotation.z,dip=y-camera.position.y
      rig.update(p,mode,1,time+delay,0,1440,900)
      assert.equal(camera.rotation.z,roll)
      assert.ok(Math.abs(y-camera.position.y-dip)<1e-7)
      return {roll,dip}
    }
    const initial=sample(1,1,1,0)
    assert.ok(!initial.dip&&!initial.roll)
    const peak=sample(1,1,1,.04)
    assert.ok(peak.roll>0&&peak.roll<.028&&peak.dip>0&&peak.dip<.08)
    assert.deepEqual(sample(93,1,1,.04),peak)
    assert.equal(sample(1,-1,1,.04).roll,-peak.roll)
    assert.equal(sample(1,1,.25,.04).roll,.25*peak.roll)
    const rebound=sample(1,1,1,.15)
    assert.ok(rebound.roll<0&&Math.abs(rebound.roll)<peak.roll*.3)
    assert.ok(Math.abs(sample(1,1,1,.48).roll)<.0001)
  }
})

test('a helmet keeps sight of the approach, then follows the new heading after a hard deflection',()=>{
  const w={height:()=>0},rider=createRider(),{p}=createRun(course(1))
  for(const hz of [30,60,120])for(const side of [-1,1]){
    const camera=new PerspectiveCamera(48,1.6,.16,35000)
    const rig=cameraRig(camera,w,rider.root)
    Object.assign(p,{idle:false,speed:24,yaw:0,boardYaw:0,hit:0,collision:null,time:1})
    rig.reset(p)
    rig.update(p,2,1,1,0,1440,900)
    Object.assign(p,{speed:6,yaw:-1.3*side,collision:{at:1,side,strength:.84,yaw:0,turn:0}})
    let last=0
    for(let i=0;i<=hz*.5;i++){
      p.time=1+i/hz;p.hit=1-1.9*i/hz
      rig.update(p,2,1,p.time,1/hz,1440,900)
      const angle=camera.rotation.y*side
      if(!i)assert.ok(angle<.02)
      assert.ok(angle>=last&&angle-last<8/hz)
      if(i>=hz*.3)assert.ok(angle>1.05)
      last=angle
    }
    assert.ok(last>1.2&&last<=1.3)
  }
})

test('the chase lens frames the full skier against the slope as speed rises',()=>{
  const world=course(1),{p}=createRun(world),rider=createRider()
  const {x,s}=world.gates[0]
  const helmet=rider.root.getObjectByName('helmet')
  const camera=new PerspectiveCamera(48,1,.16,35000)
  const rig=cameraRig(camera,world,rider.root)
  Object.assign(p,{idle:false,x,s:s-24,y:world.height(x,s-24),tuck:1})
  for(const board of [false,true]){
    p.board=board
    function frame(speed,mode,width=1440,height=900){
      p.speed=speed
      placeRider(rider.root,world.height,p)
      rider.update(p,0,0)
      rig.reset(p)
      rig.update(p,mode,1,0,1/60,width,height)
      camera.updateMatrixWorld()
      const boot=rider.root.getWorldPosition(new Vector3()).project(camera)
      const top=helmet.localToWorld(new Vector3(0,.255,0)).project(camera)
      assert.ok(Math.abs(boot.x)<.02&&boot.y>-.59&&boot.y<-.31)
      return (top.y-boot.y)*.5
    }
    const cruise=frame(24,0),fast=frame(34,0),wide=frame(24,1)
    assert.ok(cruise>.09&&cruise<.12)
    assert.ok(fast>.09&&fast<cruise-.005)
    assert.ok(wide>.05&&wide<cruise-.02)
    assert.ok(frame(36,0)>1.7*frame(36,1))
    assert.ok(frame(24,0,390,844)>cruise+.012)
  }
})

test('the chase arm slows its retreat at full speed without lowering the view of the next gate',()=>{
  const w=course(1),{p}=createRun(w),{root}=createRider()
  const {x,s,r}=w.gates[0]
  Object.assign(p,{idle:false,x,s:s-24,y:w.height(x,s-24),tuck:1})
  const camera=new PerspectiveCamera(),rig=cameraRig(camera,w,root)
  let last=0,travel=Infinity
  for(let speed=0;speed<=36;speed++){
    p.speed=speed
    rig.reset(p)
    rig.update(p,0,1,1,0,1920,1080)
    const back=camera.position.z+p.s
    assert.ok(back>last&&back-last<travel)
    travel=back-last
    last=back
  }
  assert.ok(travel<.003)
  assert.equal(camera.fov,63)
  const eye=camera.position
  assert.ok(eye.y-w.height(eye.x,-eye.z)>2.15)
  camera.updateMatrixWorld()
  for(const side of [-1,1]){
    const pole=x+side*r
    const flag=new Vector3(pole,w.height(pole,s)+2,-s).project(camera)
    assert.ok(Math.abs(flag.x)<.6&&Math.abs(flag.y)<.6&&Math.abs(flag.z)<1)
  }
})

test('leaving the menu keeps the boots still on the first frame and eases into full clearance',()=>{
  const {root}=createRider(),boot=new Vector3()
  for(const i of [0,1])for(const mode of [0,1]){
    const w=course(i)
    for(const [width,height] of [[400,240],[568,320],[1920,1080],[390,844]]){
      const run=createRun(w),{p}=run
      const camera=new PerspectiveCamera(),rig=cameraRig(camera,w,root)
      function draw(t,dt){
        rig.update(p,mode,Math.min(1,t*1.12),t,dt,width,height)
        camera.updateMatrixWorld()
        boot.set(p.x,p.y-p.sink,-p.s).project(camera)
      }
      rig.reset(p)
      draw(0,0)
      const initial=boot.clone(),eye=camera.position.clone()
      if(width===400)assert.ok(Math.abs(initial.x)<.05)
      p.idle=false;p.speed=4
      rig.reset(p)
      for(let frame=1;frame<=60;frame++){
        for(let k=0;k<2;k++)run.step(1/120,{assist:true,tuck:true})
        draw(frame/60,1/60)
        if(frame===1){
          assert.ok(Math.abs(boot.y-initial.y)<.008)
          assert.ok(Math.abs(camera.position.y-eye.y)<.06)
        }
        const {x,y,z}=camera.position
        assert.ok(y-w.height(x,-z)>(frame<35?.69:1.06))
        assert.ok(boot.y>-.91&&boot.y<0)
      }
    }
  }
})

test('a portrait approach shows both inside poles of a centered gate and keeps the rider legible',()=>{
  // Test the wider gate opening on Cloud Ridge.
  const world=course(0),{p}=createRun(world),{root}=createRider()
  const {x,s,r}=world.gates[4]
  Object.assign(p,{idle:false,time:7,x,s:s-24,speed:24,y:world.height(x,s-24)})
  for(const mode of [0,1]){
    const camera=new PerspectiveCamera(48,1,.16,35000)
    const rig=cameraRig(camera,world,root)
    rig.reset(p)
    for(const [width,height] of [[390,844],[320,568]]){
      rig.update(p,mode,1,p.time,1/60,width,height)
      camera.updateMatrixWorld()
      for(const side of [-1,1]){
        const pole=x+side*r
        const marker=new Vector3(pole,world.height(pole,s)+1.89,-s).project(camera)
        assert.ok(Math.abs(marker.x)<.91&&Math.abs(marker.y)<.92&&Math.abs(marker.z)<1)
      }
      const heel=new Vector3(p.x,p.y,-p.s).project(camera)
      const head=new Vector3(p.x,p.y+1.45,-p.s).project(camera)
      assert.ok((head.y-heel.y)*.5>(mode===0?.11:.05))
    }
  }
})

test('the follow and wide cameras stay clear of the slope and keep the boots in frame',()=>{
  const {root}=createRider(),boot=new Vector3()
  for(const i of [0,1]){
    const w=course(i),run=createRun(w),p=run.p
    const rigs=[0,1].map(mode=>{
      const camera=new PerspectiveCamera(48,1,.16,35000)
      const rig=cameraRig(camera,w,root)
      rig.reset(p)
      return {camera,rig,mode}
    })
    p.speed=4;p.idle=false
    for(let j=1;!p.done&&j<6500;j++){
      const n=p.recoveries
      const input={tuck:true,assist:true,turn:Math.sin(p.time*.8)*.37,jump:j%209===1}
      for(let k=0;k<4;k++)run.step(1/120,input)
      for(const {camera,rig,mode} of rigs){
        if(n!==p.recoveries)rig.reset(p)
        rig.update(p,mode,1,p.time,1/30,390,844)
        camera.updateMatrixWorld()
        const {x,y,z}=camera.position
        assert.ok(y>w.height(x,-z)+1)
        boot.set(p.x,p.y-p.sink,-p.s).project(camera)
        assert.ok(Math.abs(boot.x)<.56&&boot.y>-.81&&boot.y<.15)
      }
    }
    assert.equal(p.done,true)
  }
})

test('a quick edge change crosses the portrait frame smoothly without delaying the turn',()=>{
  const world=course(0),{root}=createRider(),boot=new Vector3()
  for(const mode of [0,1])for(const hz of [30,60,120]){
    const run=createRun(world),clock=motionClock(run)
    Object.assign(run.p,{idle:false,board:true,speed:4})
    const camera=new PerspectiveCamera(48,390/844,.16,35000)
    const rig=cameraRig(camera,world,root)
    rig.reset(run.p)
    let x=0,velocity=0,peak=0,reach=0,cross
    for(let i=0;i<2.75*hz;i++){
      const t=i/hz,turn=t<.9||t>=1.95?1:-1
      const p=clock.advance(1/hz,{turn,assist:true,progressiveTurn:true})
      rig.update(p,mode,1,p.time,1/hz,390,844)
      camera.updateMatrixWorld()
      boot.set(p.x,p.y-p.sink,-p.s).project(camera)
      // Measure lateral acceleration in half-screen widths per second squared.
      const next=(boot.x-x)*hz
      if(t>1.5)peak=Math.max(peak,Math.abs(next-velocity)*hz)
      velocity=next;x=boot.x
      if(t>2.15&&x<0&&cross===undefined)cross=p.time
      if(t>1.5)reach=Math.max(reach,Math.abs(x))
    }
    assert.ok(peak<20)
    assert.ok(reach>.17&&reach<.25)
    assert.ok(cross>2.35&&cross<2.5)
  }
})

test('a long jump off the ridge leaves room below the board without pitching sharply at touchdown',()=>{
  const w=course(0),{root}=createRider(),boot=new Vector3()
  for(const hz of [30,60,120]){
    const run=createRun(w),p=run.p,clock=motionClock(run)
    // Approach the roll on the centre line at full speed.
    const s=1450,x=w.center(s),yaw=Math.atan((w.center(s+18)-x)/18)
    Object.assign(p,{idle:false,board:true,s,x,y:w.height(x,s),yaw,boardYaw:yaw,speed:32,time:17})
    const rigs=[0,1].map(mode=>{
      const camera=new PerspectiveCamera(48,1.6,.16,35000)
      const rig=cameraRig(camera,w,root)
      rig.reset(p)
      return {camera,rig,mode}
    })
    let peak=0
    for(let i=1;i<=hz*7;i++){
      const pose=clock.advance(1/hz,{tuck:true,assist:true,jump:i===hz*2+1})
      peak=Math.max(peak,pose.air)
      for(const {camera,rig,mode} of rigs){
        const angle=camera.rotation.x
        rig.update(pose,mode,1,i/hz,1/hz,1440,900)
        if(i<=hz)continue
        camera.updateMatrixWorld()
        boot.set(pose.x,pose.y-pose.sink,-pose.s).project(camera)
        assert.ok(boot.y>-.75&&boot.y<0)
        assert.ok(Math.abs(camera.rotation.x-angle)*hz<.42)
      }
    }
    assert.ok(peak>4&&p.air===0)
  }
})

test('the low chase arm clears the icefall rollers without snapping up at the clearance limit',()=>{
  const w=course(1),{root}=createRider()
  for(const hz of [30,60,120]){
    const run=createRun(w),clock=motionClock(run)
    const camera=new PerspectiveCamera(48,1.6,.16,35000)
    const rig=cameraRig(camera,w,root)
    const s=2200,x=w.center(s),yaw=Math.atan((w.center(s+30)-x)/30)
    Object.assign(run.p,{idle:false,time:42,x,s,y:w.height(x,s),yaw,boardYaw:yaw,speed:36,tuck:1})
    rig.reset(run.p)
    let velocity=0,minClearance=Infinity
    for(let i=0;i<6*hz;i++){
      const p=clock.advance(1/hz,{assist:true,tuck:true})
      const eye=camera.position,y=eye.y,pitch=camera.rotation.x
      rig.update(p,0,1,p.time,1/hz,1440,900)
      const next=(eye.y-y)*hz
      if(i>hz){
        minClearance=Math.min(minClearance,eye.y-w.height(eye.x,-eye.z))
        assert.ok(Math.abs(next-velocity)*hz<150)
        assert.ok(Math.abs(camera.rotation.x-pitch)*hz<.3)
      }
      velocity=next
    }
    assert.ok(minClearance>1&&minClearance<1.2)
  }
})

test('the helmet view keeps real equipment visible, restores the outfit and retains shadows',()=>{
  const w=course(0),run=createRun(w),p=run.p
  const rider=createRider(),root=rider.root
  const camera=new PerspectiveCamera(48,1,.16,35000)
  const rig=cameraRig(camera,w,root)
  const part=name=>root.getObjectByName(name)
  const jacket=part('jacket'),original=jacket.material
  const tip=new Vector3(),grip=new Vector3()
  for(const board of [false,true]){
    for(const hz of [20,60,120]){
      run.reset()
      p.speed=18;p.idle=false;p.board=board
      rig.reset(p)
      const dt=1/hz
      for(let j=0;j<hz;j++){
        for(let k=0;k<120/hz;k++)run.step(1/120,{tuck:true,assist:true})
        root.position.set(p.x,p.y-p.sink,-p.s)
        root.rotation.set(Math.atan((w.height(p.x,p.s+1)-w.height(p.x,p.s-1))*.5),-p.boardYaw,0,'YXZ')
        rider.update(p,dt,p.time)
        rig.update(p,2,1,p.time,dt,1440,860)
      }
      assert.ok(camera.position.y>p.y+.8)
      assert.equal(jacket.material.colorWrite,false)
      assert.ok(jacket.visible&&jacket.castShadow&&part('helmet').castShadow)
      assert.equal(part('pole-left').visible,!board)
      assert.ok(part('glove-left').getWorldPosition(grip).project(camera).x<0)
      if(!board)assert.deepEqual(part('pole-left').position.toArray(),part('glove-left').position.toArray())
      const deck=part(board?'snowboard':'ski-right')
      deck.localToWorld(tip.set(0,board?.09:.15,board?-.86:-1)).project(camera)
      assert.ok(deck.visible&&tip.y> -1&&tip.y<-.41,JSON.stringify(tip))
      rider.update(p,dt,p.time)
      rig.update(p,0,1,p.time,dt,1440,860)
      assert.equal(jacket.material,original)
      assert.ok(part('helmet').material.colorWrite)
    }
  }
})

test('turning across the edge of the run does not pitch the lens into distant cliffs',()=>{
  for(const [route,s,turn] of [[0,1860,1],[1,1580,-1]])for(const mode of [0,2]){
    const w=course(route),run=createRun(w),p=run.p
    const x=w.center(s)
    Object.assign(p,{idle:false,time:11,s,x,speed:34,y:w.height(x,s)})
    const rigs=[w,{height:w.pisteBed}].map(world=>{
      const rider=createRider(),camera=new PerspectiveCamera(48,1.6,.16,35000)
      const rig=cameraRig(camera,world,rider.root)
      rig.reset(p)
      return {rider,camera,rig}
    })
    let frames=0
    for(let i=0;i<180;i++){
      for(let k=0;k<2;k++)run.step(1/120,{assist:true,tuck:true,turn})
      if(p.recoveries)break
      for(const {rider,camera,rig} of rigs){
        rider.root.position.set(p.x,p.y-p.sink,-p.s)
        rider.update(p,1/60,p.time)
        rig.update(p,mode,1,p.time,1/60,1440,900)
        const eye=camera.position
        assert.ok(eye.y>w.height(eye.x,-eye.z)+.8)
      }
      const delta=rigs[0].camera.rotation.x-rigs[1].camera.rotation.x
      assert.ok(Math.abs(delta)<.01)
      frames++
    }
    assert.ok(frames>120)
  }
})

test('both trailing cameras clear walls and overhanging roofs while rounding either corner',()=>{
  const w={height:(x,s)=>-.28*s}
  const boxes=[],ray=new Ray(),target=new Vector3(),hit=new Vector3()
  const house=(x,s)=>{
    const o=lodgeBoundary(x,s,w.height(x,s))
    const box=(a,b,lo,hi)=>boxes.push(new Box3(
      new Vector3(x-a,o.y+lo,-s-b),new Vector3(x+a,o.y+hi,-s+b)))
    box(o.halfWidth,o.halfDepth,-4,o.eave)
    box(o.roofWidth,o.roofDepth,o.eave,o.height)
    return o
  }
  const {root}=createRider()
  for(const side of [-1,1])for(const mode of [0,1])for(const hz of [30,120]){
    boxes.length=0
    const houses=[house(0,0),house(side*7,17)]
    const camera=new PerspectiveCamera(48,1,.16,35000)
    const rig=cameraRig(camera,w,root,houses),{p}=createRun(course(0))
    Object.assign(p,{x:side*5.36,s:-9,yaw:side*.36,idle:false,speed:8})
    rig.reset(p)
    // Skim the first side wall, cut across the next porch, then
    // straighten with the long arm still between the two buildings.
    for(let i=0;i<hz*7;i++){
      const t=i/hz
      p.s=Math.min(11.44,-9+t*8)+Math.max(0,t-4)*8
      p.x=side*(5.36-Math.min(6,Math.max(0,t-2.56)*4.5))
      p.yaw=side*(t<2.56?.36:t<4?-1.32:0)
      p.y=w.height(p.x,p.s)
      rig.update(p,mode,1,t,1/hz,1440,900)
      camera.updateMatrixWorld()
      const eye=camera.position
      assert.ok(eye.y>w.height(eye.x,-eye.z)+1)
      // Pausing and redrawing the same pose must not wind the arm in.
      const pose=camera.matrixWorld.clone()
      rig.update(p,mode,1,t,0,1440,900)
      camera.updateMatrixWorld()
      assert.ok(camera.matrixWorld.equals(pose))
      for(const h of [.1,1.55]){
        target.set(p.x,p.y+h,-p.s)
        ray.origin.copy(eye)
        ray.direction.subVectors(target,eye).normalize()
        for(const box of boxes){
          assert.ok(!box.containsPoint(eye))
          if(ray.intersectBox(box,hit))assert.ok(eye.distanceTo(hit)>eye.distanceTo(target))
        }
        target.project(camera)
        assert.ok(Math.abs(target.x)<.6&&Math.abs(target.y)<.85)
      }
    }
  }
})

test('recovery clears the camera deflection and leaves unobstructed framing exact',()=>{
  const world=course(0),{p}=createRun(world)
  const root=createRider().root
  const camera=new PerspectiveCamera(),reference=new PerspectiveCamera()
  const house=lodgeBoundary(0,320,world.height(0,320))
  const rig=cameraRig(camera,world,root,[house])
  const free=cameraRig(reference,world,root)
  for(const mode of [0,1]){
    Object.assign(p,{idle:false,x:5.9,s:323,y:world.height(5.9,323),speed:22,yaw:.45})
    function frame(){
      for(const r of [rig,free]){
        r.reset(p)
        r.update(p,mode,1,12,1/60,390,844)
      }
    }
    frame()
    assert.ok(!camera.position.equals(reference.position))
    p.x=24;p.y=world.height(p.x,p.s)
    frame()
    assert.ok(camera.position.equals(reference.position))
    assert.ok(camera.quaternion.equals(reference.quaternion))
    assert.equal(camera.fov,reference.fov)
  }
})
