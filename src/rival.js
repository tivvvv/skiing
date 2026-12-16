import * as THREE from 'three'
import {createRun,clamp,smooth} from './world.js'
import {motionClock} from './motion.js'
import {GRAB,LEFT_SPIN,RIGHT_SPIN} from './stunts.js'
import {createRider,placeRider} from './rider.js'
import {createReplay} from './replay.js'
import {bindPoleBaskets,tracks} from './snowprint.js'
import {spray} from './powder.js'
import {crosswind} from './wind.js'
import {aimBeam,beamHaze,singleBeam} from './headlamp.js'

// The race clock stops at the line. Keep the same skier on the snow for
// the run-out, including any landing still in progress at the finish.
export function rivalRun(world,obstacles=[]){
  const {center,height,length,gates}=world
  const start=3.6,offsets=gates.map(g=>g.x-center(g.s))
  const run=createRun({...world,length:length+140},obstacles)
  const preview=createRun(world)
  const q=run.p,p={},input={smoothSteering:true}
  const race={p,body:q,pose:q,step,draw,reset,advance}
  let hard,lastTrick,jumped,shift,side,scan,solo
  let lookAt,lookEnd,nextLook,lookAngle
  function reset(expert=world.index===1){
    hard=expert
    lastTrick=-10
    jumped=false
    shift=side=scan=0
    lookAt=lookEnd=-1
    nextLook=hard?1.65:1.3
    lookAngle=0
    run.reset()
    solo?.reset()
    race.pose=q
    Object.assign(q,{idle:false,speed:4,board:false,x:start,y:height(start,0)})
    Object.assign(p,q)
  }
  function target(s){
    // Cut the inside of bends, then weight the nearest pair of flags.
    // Stay in a separate start lane through the first few turns.
    const radius=hard?30:15
    let x=.5*center(s)+.25*(center(s-radius)+center(s+radius))
    for(let i=Math.max(0,q.passed-1);i<=q.passed+1&&i<gates.length;i++){
      x+=(hard?.75:.4)*offsets[i]*smooth(1-Math.abs(s-gates[i].s)/55)
    }
    return x+start*smooth(1-s/360)
  }
  function steer(player,line){
    const plan=++scan%12===0
    if(plan)shift=0
    input.smoothSteering=true
    let dodge=0,weight=0
    const dx=player?q.x-player.x:Infinity,ds=player?q.s-player.s:Infinity
    if(Math.abs(ds)<=34&&Math.abs(dx)<=12&&!player.done&&!p.done){
      // Compare lines in a shared frame. Replan the passing side at
      // 10 Hz and keep it through a brief crossing of the projected paths.
      const angle=(q.yaw+player.yaw)*.5
      const across=dx*Math.cos(angle)-ds*Math.sin(angle)
      const ahead=dx*Math.sin(angle)+ds*Math.cos(angle)
      const crossSpeed=(q.speed+player.speed)*Math.sin(q.yaw-angle)
      const closing=(q.speed-player.speed)*Math.cos(q.yaw-angle)
      if(plan){
        const separation=Math.abs(ahead)+.7*Math.min(0,Math.sign(ahead)*closing)
        if(Math.abs(across)>.35||!side)side=across<0?-1:1
        const gap=side*(across+.9*crossSpeed)
        shift=side*.3*smooth((2.8-gap)/2.2)*smooth((3.4-separation)/1.5)
      }
      // A sudden edge change can start and finish between two plans.
      // Forecast the closing gap every tick. Unweighted skis cannot
      // turn in the air, so reserve more room when leaving a crest.
      if(!q.hit&&q.speed>=5&&Math.abs(ds)<=7&&Math.abs(dx)<=9){
        const dir=Math.sign(across),light=1-smooth((q.load-.18)/.68)
        const bend=q.speed*q.turn*(1-light)-(player.flight?0:player.speed*player.turn)
        const gap=Math.abs(across)+(.4+light*.8)*(dir*crossSpeed)+.053*dir*bend
        const crossing=2.8*smooth((dir*player.steer-.025)/.25)*(1-light)
        const risk=smooth((1.8+light*1.45+crossing-gap)/1.18)*smooth((2.1-Math.abs(ahead+.4*closing))/1.05)
        if(risk){
          // Leave room for the exit of the turn. Use the same steering
          // response as a manual edge change, never move either skier.
          const look=q.speed*1.18
          const x=q.x+look*Math.sin(q.yaw),at=q.s+look*Math.cos(q.yaw)
          const room=1-smooth((dir*(x-center(at))/world.width(at)-.4)/.64)
          dodge=clamp((q.yaw+dir*.54)/1.17,-1,1)
          weight=risk*room
          input.smoothSteering=room<.2
        }
      }
    }
    const heading=line+shift
    const aim=clamp((heading+(hard?.1:0)*(heading-q.yaw))/1.17,-1,1)
    return aim+weight*(dodge-aim)
  }
  function pop(body){
    return !hard&&!jumped&&!body.flight&&body.speed>30&&body.load<.44&&Math.abs(body.yaw)<.26
  }
  // Probe a short continuation of the loaded edge before looking away.
  // Only run the forecast for a nearby skier when the cooldown is over.
  function clearRunout(duration){
    preview.reset()
    const body=Object.assign(preview.p,q)
    const held={turn:input.turn,tuck:input.tuck,smoothSteering:true}
    for(let i=0;i<60*duration;i++){
      preview.step(1/60,held)
      if(body.flight||pop(body)||body.load<.19||Math.abs(body.carve)>.8)return false
    }
    return true
  }
  // Look across for a moment on a clear traverse. Estimate where the
  // other rider will be when the helmet turns, then hold that bearing.
  // This is a pose only. Steering still follows the gates and clearance.
  function glance(player){
    const time=q.time
    const active=time<lookEnd+.05
    if(!active&&(time<nextLook||!player||Math.abs(player.s-q.s)>12)){
      q.glance=q.shoulderCheck=0
      return
    }
    const gate=(gates[q.passed]?.s??length)-q.s
    const clear=player&&!player.done&&!player.idle&&!player.hit&&!p.done&&
      !q.flight&&!q.hit&&!q.pole&&!input.jump&&q.impact<.08&&Math.abs(q.carve)<.81&&q.load>.19
    const dx=player?player.x-q.x:0,ds=player?player.s-q.s:0
    const s=Math.sin(q.boardYaw),c=Math.cos(q.boardYaw)
    const across=dx*c-ds*s,ahead=dx*s+ds*c
    const yaw=player?player.yaw-q.boardYaw:0
    const crossing=player?player.speed*Math.sin(yaw)+q.speed*Math.sin(q.slip):0
    if(!active){
      if(!clear||gate<q.speed*1.1+3||time-q.gateAt<.24||q.speed<9||player.speed<8)return
      if(Math.abs(q.carve)>.56||Math.abs(player.y-q.y)>2.1||q.load<.58)return
      const width=Math.abs(across)
      if(width<1.3||width>5.7||Math.abs(yaw)>.35||Math.abs(player.speed-q.speed)>8)return
      const lateral=across+.31*crossing
      const along=ahead+.31*(player.speed*Math.cos(yaw)-q.speed)
      if(lateral*across<1.3||along<-.7*width||along>1.15*width)return
      const duration=(hard?.65:.84)-.09*smooth(Math.abs(player.speed-q.speed)/5)
      if(!clearRunout(duration+.08)){
        nextLook=time+.17
        return
      }
      const limit=hard?.88:1
      lookAngle=clamp(.87*Math.atan2(lateral,along),-limit,limit)
      lookAt=time
      lookEnd=time+duration
      nextLook=time+(hard?7.6:6.5)+.32*Math.abs(ahead)
    }else if(!clear||gate<q.speed*.34||(across+.19*crossing)*lookAngle<.2||Math.abs(ahead)>6){
      lookEnd=Math.min(lookEnd,time+.26)
    }
    // The shoulders follow the visor into the glance and unwind last.
    const age=time-lookAt,left=lookEnd-time
    q.glance=lookAngle*smooth(age/.24)*smooth(left/.26)
    q.shoulderCheck=lookAngle*smooth((age-.052)/.28)*smooth((left+.05)/.3)
  }
  function step(dt,player){
    if(q.done)return
    const look=4+Math.max(10,q.speed)*(hard?1.3:1.06)
    input.turn=steer(player,Math.atan((target(q.s+look)-q.x)/look))
    input.brake=p.done
    input.tuck=hard||q.s<320||Math.sin(q.time*1.1+Math.sin(q.s*.01))<.73
    // The intermediate skier pops off the first open lip. The expert stays
    // low for speed and uses the time offered by the terrain instead.
    input.jump=pop(q)
    if(input.jump)jumped=true
    input.tricks=0
    const ready=hard?q.flight>.095&&q.air>.1:q.flight>.065&&q.air>.22
    if(!p.done&&ready&&q.flight<.19&&q.jump>.8&&q.time-lastTrick>(hard?8.5:11)){
      input.tricks=GRAB
      lastTrick=q.time
    }else if(hard&&q.flight&&q.trickName&&!q.unbalanced&&!p.done){
      // Read the same landing estimate and extension window as the player.
      // Keep the skis tucked on short hops and reach out on long drops.
      const age=q.time-q.trickAt,room=q.touchdown-q.time
      if(age===0&&room>.66&&room<.88)input.tricks=q.turn>0?RIGHT_SPIN:LEFT_SPIN
      if(age>.31&&(q.linkable&GRAB)&&room>.55)input.tricks=GRAB
    }
    glance(player)
    run.step(dt,input)
    if(!p.done&&q.s>=length)Object.assign(p,q,{done:true})
  }
  function draw(pose){
    if(!p.done)Object.assign(p,q)
    race.pose=pose
    return pose
  }
  function advance(dt){
    solo??=motionClock({p:q,step:dt=>step(dt)})
    return draw(solo.advance(dt,{}))
  }
  reset()
  return race
}

export function createRival(scene,world,snowAt,obstacles=[],playerRoot){
  snowAt??=(x,s)=>world.height(x,s)
  const race=rivalRun(world,obstacles),replay=createReplay()
  const {beam,lamplight,skyUniforms}=scene.userData
  const emitter={value:1}
  const rider=createRider(lamplight,skyUniforms,snowAt,{rival:true,beam,emitter})
  const root=rider.root,sprayGroup=new THREE.Group()
  const ski=root.getObjectByName('ski-right')
  const jacket=root.getObjectByName('jacket'),playerJacket=playerRoot?.getObjectByName('jacket')
  root.name='rival'
  scene.add(root,sprayGroup)
  const plume=spray(sprayGroup,world,true,emitter),lines=tracks(scene,true)
  bindPoleBaskets(scene,root,true)
  const light=singleBeam(beam,true),lamp=root.getObjectByName('headlamp')
  if(light)sprayGroup.add(beamHaze(light,emitter))
  const wind=new THREE.Vector3(),offset=new THREE.Vector3()
  const target=new THREE.Vector3(),racer=new THREE.Vector3()
  const line=new THREE.Vector3(),delta=new THREE.Vector3(),right=new THREE.Vector3()
  let impact,visible,live,displayed
  const materials=new Set()
  root.traverse(node=>{
    if(node.material?.isMeshPhongMaterial){
      // Fade the whole silhouette through the same subpixel samples.
      // A per-triangle hash leaves the overlapping clothing nearly solid.
      node.material.alphaToCoverage=!!scene.userData.antialias
      node.material.alphaHash=!node.material.alphaToCoverage
      materials.add(node.material)
    }
  })
  // Use the actual sightline, including orbit and helmet cameras. Only
  // the nearer skier fades on a pass, never the player or their controls.
  const before=scene.onBeforeRender
  scene.onBeforeRender=function(renderer,scene,camera,output){
    before.call(this,renderer,scene,camera,output)
    if(!visible)return
    // The torso can travel well inside the line of the boots in a turn.
    if(playerJacket){
      target.set(0,.12,0).applyMatrix4(playerJacket.matrixWorld)
      racer.set(0,.12,0).applyMatrix4(jacket.matrixWorld)
    }
    const eye=camera.position
    const range=line.subVectors(target,eye).length()
    const distance=delta.subVectors(racer,eye).length()
    let opacity=smooth((distance-.84)/.46)
    if(range>1.8){
      // Project the player's silhouette onto the plane of the nearer
      // skier. A racer passing below the boots stays fully opaque.
      line.divideScalar(range)
      const depth=delta.dot(line)
      if(depth>0&&depth<range+.75){
        right.set(-line.z,0,line.x)
        if(right.lengthSq()<.0001)right.set(1,0,0)
        else right.normalize()
        const scale=1+Math.min(1,depth/range)
        const x=Math.abs(delta.dot(right))/(.35*scale)
        const y=Math.abs(delta.dot(right.cross(line)))/(.65*scale)
        const gap=Math.max(x,y,(depth-range)/.75)
        opacity*=smooth((gap-.68)/.60)
      }
    }
    root.visible=opacity>.01
    emitter.value=opacity
    for(const material of materials)material.opacity=opacity
  }
  function illuminate(pose){
    if(!light)return
    if(pose)aimBeam(light,lamp,world,pose,root,.8)
    else light.lampAxis.value.w=0
  }
  function reset(hard){
    race.reset(hard)
    plume.reset()
    lines.reset()
    replay.clear()
    rider.clearHistory()
    live=displayed=null
    impact=0
    visible=root.visible=sprayGroup.visible=false
    illuminate(null)
  }
  function place(player,pose,t){
    displayed=player.idle?null:pose??null
    visible=root.visible=sprayGroup.visible=!!displayed&&Math.abs(player.s-pose.s)<180
    if(!visible){illuminate(null);return false}
    placeRider(root,world.height,pose)
    if(!playerJacket){
      target.set(player.x,player.y-(player.sink||0)+.75-.15*player.tuck,-player.s)
      racer.set(pose.x,pose.y-pose.sink+.75-.15*pose.tuck,-pose.s)
    }
    if(player.weather===2)crosswind(t,offset,wind)
    else wind.set(1.12,0,.23)
    return true
  }
  function update(player,dt,t,flagTouch=null){
    plume.resume()
    lines.resume()
    // The shutter can open on the start line before the first clock tick.
    if(player.idle||(!dt&&live)){
      if(place(player,live,t)){
        rider.seek(live,t)
        illuminate(live)
      }
      return
    }
    const pose=Object.assign(live??={},race.pose)
    pose.weather=player.weather
    pose.flagTouch=flagTouch
    const onScreen=place(player,pose,t)
    pose.poleContacts=onScreen?rider.update(pose,dt,t):null
    pose.skiStance=onScreen?ski.position.x:null
    // Keep the whole line even while the opponent is too distant to
    // animate. Record fresh contacts so a seek never stamps an old plant.
    replay.record(t,pose,1,0)
    lines.stamp(pose,t)
    if(!onScreen)return
    illuminate(pose)
    rider.record(t)
    plume.update(pose,Math.min(dt,.065),t,Math.max(0,pose.impact-impact),wind)
    plume.follow(player,pose)
    impact=pose.impact
  }
  function seek(player,t){
    const pose=replay.sample(t)
    if(t>=replay.end)lines.resume()
    else if(pose)lines.seek(pose,t,replay.frames)
    if(place(player,pose,t)){
      rider.seek(pose,pose.riderTime)
      illuminate(pose)
      plume.seek(pose,t,wind)
      plume.follow(player,pose)
    }
  }
  function dispose(){
    scene.onBeforeRender=before
    illuminate(null)
    lines.dispose()
    for(const group of [root,sprayGroup]){
      group.removeFromParent()
      group.traverse(node=>{
        node.geometry?.dispose()
        if(node.material)materials.add(node.material)
      })
    }
    for(const m of materials){
      m.map?.dispose()
      m.uniforms?.cloud?.value.dispose()
      m.dispose()
    }
  }
  reset()
  return {race,p:race.p,root,get pose(){return displayed},reset,update,seek,dispose,
    wash(){return visible?plume.wash():0}}
}
