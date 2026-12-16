import * as T from 'three'
import {clamp,ease,smooth} from './world.js'
import {holdPole,poleLength} from './poles.js'

const {sin,cos,atan,tan,min,max}=Math
// Keep the athlete in the shadow pass. No second set of arms or equipment.
function visor(root){
  const parts=['jacket','helmet','sleeve-left','sleeve-right'].map(name=>root.getObjectByName(name))
  const materials=parts.map(mesh=>mesh.material)
  const shadow=new T.MeshBasicMaterial({colorWrite:false,depthWrite:false,depthTest:false})
  materials[0].addEventListener('dispose',()=>shadow.dispose())
  let active=false
  return fp=>{
    if(fp===active)return
    active=fp
    parts.forEach((part,i)=>{part.material=fp?shadow:materials[i]})
  }
}

// The wide helmet lens sits behind the goggle plane. Keep the wrists in
// the peripheral field and the elbows tucked under it. Work in metres in
// the lens frame, then reconnect both arm segments in the rider frame.
function gloveRig(root){
  const sides=[-1,1].map(s=>{
    const part=name=>root.getObjectByName(name+(s<0?'-left':'-right'))
    return {s,upper:part('sleeve'),arm:part('forearm'),hand:part('glove'),pole:part('pole')}
  })
  const view=new T.Matrix4(),local=new T.Matrix4(),up=new T.Vector3(0,1,0)
  const level=new T.Quaternion(),natural=new T.Quaternion()
  const wrist=new T.Vector3(),shoulder=new T.Vector3(),elbow=new T.Vector3(),axis=new T.Vector3()
  const tip=new T.Vector3()
  function span(part,a,b){
    axis.subVectors(b,a)
    part.position.copy(a)
    part.scale.y=axis.length()/.3
    part.quaternion.setFromUnitVectors(up,axis.normalize())
  }
  return (camera,p,release)=>{
    camera.updateMatrixWorld()
    view.multiplyMatrices(camera.matrixWorldInverse,root.matrixWorld)
    local.copy(view).invert()
    level.setFromRotationMatrix(local)
    for(const side of sides){
      const {s,upper,arm,hand,pole}=side
      shoulder.set(0,.3,0).applyQuaternion(upper.quaternion).add(upper.position)
      wrist.copy(hand.position).applyMatrix4(view)
      if(p.board){
        // Left hand leads. The trailing hand only comes forward in a
        // counter-rotation, or when spreading both arms in flight.
        wrist.x=.37*wrist.x+s*(.369+.082*clamp(p.air))
        wrist.y=-.266+.27*wrist.y+.068*s*p.carve+.062*clamp(p.air)
        wrist.z=-.215+.33*wrist.z+.059*s-.098*clamp(p.air)
      }else{
        // The baskets still have purchase when the skier sinks into
        // powder. Raise the grips relative to the lowered helmet.
        const plant=smooth((p.sink-.13)/.24)*(1-p.tuck*.45)
        wrist.x=s*.158+.57*wrist.x
        wrist.y=.68*wrist.y-.163+.085*plant
        wrist.z=.58*wrist.z-.092-.053*plant
      }
      wrist.x=s*clamp(s*wrist.x,.22,.54)
      wrist.y=clamp(wrist.y,-.55,-.194)
      wrist.z=clamp(wrist.z,-.401,-.255)
      elbow.copy(wrist)
      elbow.x+=s*.065
      elbow.y-=.203
      elbow.z+=.227
      wrist.applyMatrix4(local)
      elbow.applyMatrix4(local)
      if(release){
        wrist.lerp(hand.position,release)
        elbow.lerp(upper.position,release)
      }
      if(!p.board){
        // Reframe the hands for the wider lens without moving either tip
        // away from its contact point or stretching the pole.
        tip.set(0,-poleLength,0).applyQuaternion(pole.quaternion).add(pole.position)
        axis.subVectors(tip,wrist).normalize()
        wrist.copy(tip).addScaledVector(axis,-poleLength)
        holdPole(side,wrist,axis)
      }
      span(arm,wrist,elbow)
      span(upper,elbow,shoulder)
      hand.position.copy(wrist)
      if(p.board){
        if(release)natural.copy(hand.quaternion)
        hand.quaternion.copy(level)
        hand.rotateX(.55+.18*s*p.carve)
        hand.rotateY(s*.41)
        hand.rotateZ(s*1.26-.31*p.carve)
        hand.rotateX(.53)
        if(release)hand.quaternion.slerp(natural,release)
      }
    }
  }
}

// Orbit the trailing arm around the skier rather than pushing the lens
// into their back. Viewed from above, the safe bearing is tangent to the
// outer corner of the roof, or to its long side for a shorter boom.
function clearLodges(houses,p,boom,back,arm,dt,cut){
  const {bias}=arm
  let uphill
  let bearing=boom+(Math.abs(bias)>.0001?ease(bias,0,3.8,dt):0)
  for(const o of houses){
    const x=p.x-o.x,s=p.s-o.s
    const near=s-o.roofDepth-.45,far=s+o.roofDepth+.45
    if(far<=0||near>=back||Math.abs(x)>back+o.roofWidth+1)continue
    // Below a chalet the end of the arm may already clear the downhill
    // gallery. Clip the angular interval to the actual camera distance.
    if(near>2)uphill=o
    const width=o.roofWidth+.45+.4*smooth((near-2)/3)
    const cap=near>0?Math.acos(near/back):Math.PI/2
    // Close to a side wall, the low sight line can pass below the
    // eaves for a couple of metres, but never through the balcony.
    function tangent(d){
      if(d>=0)return max(Math.asin(min(1,d/back)),Math.atan2(d,far))
      const eave=Math.atan2(d,max(2.8*smooth((d+4)/3),near))
      const wall=Math.atan2(d+width-o.halfWidth-.3,max(.1,s-o.halfDepth-.3))
      return max(-cap,min(eave,wall))
    }
    const lo=tangent(x-width),hi=-tangent(-x-width)
    if(bearing<=lo||bearing>=hi)continue
    const left=near<=0?x>0:boom+bias<(lo+hi)*.5
    let limit=left?lo:hi
    if(near>5&&!cut)limit=clamp(limit,boom+bias-2.8*dt,boom+bias+2.8*dt)
    bearing+=(limit-bearing)*smooth(far/2.6)
  }
  arm.bias=bearing-boom
  arm.pull=arm.pull>.001?ease(arm.pull,0,2.75,dt):0
  // Between two balconies there may be no clear tangent at full length.
  // Pull in just enough to stay downhill of the uphill roof.
  if(uphill){
    const depth=p.s-uphill.s-uphill.roofDepth-.45
    const x=p.x-uphill.x,a=x-depth*tan(bearing),b=x-back*sin(bearing)
    const lateral=max(min(a,b),-max(a,b))
    const overlap=depth>5?smooth((uphill.roofWidth+.85-lateral)/.65):0
    const anticipate=smooth((Math.abs(arm.bias)-.18)/.56)*smooth((depth-2)/5)
    arm.pull=max(arm.pull,max(anticipate,overlap)*(back-depth/cos(bearing)))
  }
}

// On narrow screens the gaze frequently reaches its framing limit during
// an edge change. Join free tracking to that limit with a parabola whose
// slope falls from one to zero. The centre stays exact with no added lag.
function followLead(angle,aspect){
  const maxLead=.31,limit=min(maxLead,.184*aspect)
  const band=min(.8*limit,maxLead-limit),a=Math.abs(angle)
  if(a<=limit-band)return angle
  if(a>=limit+band)return Math.sign(angle)*limit
  const room=limit+band-a
  return Math.sign(angle)*(limit-room*room/(4*band))
}

// Start clearing a rise before contact. The parabola is tangent to
// the free arm at +room and to the required clearance at -room.
function above(y,floor,room){
  const overlap=max(0,room-Math.abs(y-floor))
  return max(y,floor)+overlap*overlap/(4*room)
}

function performing(p){
  return !p.idle&&!!(p.trickName||p.flip||p.spin||p.fold||p.grab)
}

export function cameraRig(camera,world,root,houses=[]){
  const helmet=root.getObjectByName('helmet'),mask=visor(root),hands=gloveRig(root)
  const anchor=new T.Vector3(),offset=new T.Vector3(),visorEye=new T.Vector3()
  const h=world.height
  // Aim along the run, even when a turn points the preview samples past
  // the reset margin onto a high ice wall or over the lip of a bowl.
  // Camera clearance still uses the actual surface at the lens.
  const bed=world.pisteBed??h
  let yaw,swing,slope,lean,lift,speed,gaze,tracking
  let pitchAim,lastMode,aspect,action,acting,firstPerson
  let tuck,lastImpact,shock,age
  const arm={bias:0,pull:0}
  function reset(p){
    yaw=swing=p.yaw*.75
    slope=atan((bed(p.x,p.s+14)-bed(p.x,p.s))/14)
    lean=p.carve;lift=p.air;speed=min(1,p.speed/36)
    gaze=p.yaw;tracking=false
    tuck=p.tuck;lastImpact=p.impact;age=shock=0
    pitchAim=undefined
    acting=performing(p)
    action=acting?1:0
    firstPerson=false
  }
  function update(p,mode,transition,time,dt,width,height){
    const menu=p.idle,helmetMode=!menu&&mode===2,wide=!menu&&mode===1
    const tall=width<height*.92
    const f=helmetMode?1:smooth(transition),tour=sin(time*.19)*.029
    // Follow the flight path, never the rotating head. A shorter boom
    // makes the trick legible. Hold it through the landing before easing
    // back into the selected lens, even if several tricks are chained.
    const performingNow=performing(p)
    // The request or touchdown can fall between rendered frames.
    // Account only for the part of this frame after the simulation event.
    const event=performingNow?p.trickAt:p.trickLandedAt
    const span=acting!==performingNow&&event>=0?clamp(p.time-event,0,dt):dt
    action=menu?0:clamp(action+span*(performingNow?3.1:-1.84))
    acting=performingNow
    const view=smooth(action*(helmetMode?1.11:1))
    const fp=helmetMode&&!view
    firstPerson=helmetMode&&view<.075
    // Read the fall line across the next second of travel. A single
    // point hitting a kicker used to nod the camera before the jump.
    // The boots can glance off a trunk in one tick. Let the gaze catch
    // up over the following turn instead of snapping to that tangent.
    const collision=p.collision
    const since=collision?max(0,p.time-collision.at):0
    const lag=collision?1-smooth((since+.016)/(helmetMode?.165:.21)):0
    const bearing=lag?p.yaw+lag*(collision.yaw-p.yaw):p.yaw
    const turn=lag?p.turn+lag*(collision.turn-p.turn):p.turn
    const look=9+min(19,p.speed*.58)
    const dx=sin(bearing)*look,ds=cos(bearing)*look
    const near=bed(p.x-dx*.19,p.s-ds*.19)+bed(p.x+dx*.19,p.s+ds*.19)
    const far=bed(p.x+dx*.72,p.s+ds*.72)+bed(p.x+dx*1.28,p.s+ds*1.28)
    const profile=atan((far-near)*.5/look)
    // The trailing arm lags behind the gaze as the athlete changes edge.
    yaw=ease(yaw,bearing*.75,4.6,dt)
    swing=ease(swing,yaw,5.4,dt)
    slope=ease(slope,profile,4.2,dt)
    lean=ease(lean,p.carve*(1-clamp(2*p.air)*.84),5,dt)
    lift=ease(lift,p.air,7.6,dt)
    speed=ease(speed,min(1,p.speed/36),3.3,dt)
    tuck=ease(tuck,p.tuck,3.25,dt)
    // A landing is the rising edge of contact, not the entire decay
    // that drives the snow spray. Collisions have their own shake.
    if(dt>0){
      if(p.impact>lastImpact&&!p.hit){
        shock=p.impact
        age=dt*12
      }else if(shock){
        age+=dt*24
        if(age>24)shock=0
      }
      lastImpact=p.impact
    }
    gaze=ease(gaze,.96*bearing+.089*turn*clamp(p.speed*.2)+.045*lean,11,dt)

    const eye=camera.position
    let pitch,heading,roll
    mask(firstPerson)
    const visorPitch=.94*slope-.237-.016*clamp(lift)
    const visorFov=89.5+speed*3+(tall?7:0)
    if(helmetMode){
      // Filter only the relative helmet motion. Filtering the downhill
      // translation as well would put the eyes several metres behind.
      helmet.getWorldPosition(anchor).sub(root.position)
      // Follow the head towards the nose as the knees flex into the turn.
      const shift=p.board?.356-.133*smooth((Math.abs(lean)-.16)/.74):.165
      anchor.x-=shift*sin(p.boardYaw)
      anchor.z+=shift*cos(p.boardYaw)
      anchor.y+=.094-shift*tan(slope)
      if(performingNow)anchor.set(0,1.36,0)
      offset.lerp(anchor,tracking?1-Math.exp(-dt*15):1)
      visorEye.set(p.x,p.y-p.sink,-p.s).add(offset)
      visorEye.y=max(visorEye.y,h(visorEye.x,-visorEye.z)+.83)
    }
    if(fp){
      pitchAim=undefined
      eye.copy(visorEye)
      heading=gaze
      pitch=visorPitch
      roll=-lean*.072
      camera.fov=visorFov
    }else{
      heading=tour*(1-f)+(yaw+lean*.052)*f
      let boom=tour*(1-f)+swing*f
      heading=boom+followLead(heading-boom,width/height)
      const narrow=smooth((.94-width/height)/.48)
      // Look slightly across the right-hand edge to reveal the grab.
      if(helmetMode)boom=heading=gaze-.083
      else{
        const side=(wide?.065:.105)*view
        boom-=side
        heading-=side
      }
      // Drop closer to the passing snow in a fast tuck. Keep the arm
      // length and lens independent so the athlete stays the same size.
      const rush=wide?0:smooth((speed-.36)/.64)*tuck*(1-.82*narrow)
      const dist=tall?6.7:5.85
      // Leave room for the outside plume and the fall line beyond the
      // skier. A phone has a wider vertical lens, so shorten the arm to
      // keep the hands and board legible through the same turn.
      const follow=9.15+speed*3.9-narrow*(3.48+speed*2.53)
      // On wide screens, ease the retreat to a stop as the lens opens.
      // Keep the eye height so the next gate remains visible over the
      // skier's shoulders.
      const pull=wide||helmetMode?0:1.95*speed*speed*smooth((width/height-.96)/.5)
      const overlook=14.3+speed*4.4-narrow*3.5
      let back=dist+((wide?overlook:follow-pull)-dist)*f
      const cut=pitchAim===undefined||mode!==lastMode||aspect!==width/height
      let rise=wide?5.2+speed*.7:2.35+speed*.69-narrow*.35-.77*rush
      if(helmetMode){
        back=4.24+.34*narrow
        rise=2.06+.1*speed
      }else{
        back*=1-(wide?.146:.2)*view
        rise*=1-.086*view
      }
      if(!menu&&houses.length){
        if(cut)arm.bias=arm.pull=0
        if(cut||dt>0)clearLodges(houses,p,boom,back,arm,dt,cut)
        boom+=arm.bias
        heading+=arm.bias
        rise*=1-arm.pull/back
        back-=arm.pull
      }
      const camH=(tall?2.68:2.79)+.046*cos(time*.33)
      // One compression, peaking 125 ms after touchdown. Do not pitch
      // the horizon in response to that short vertical displacement.
      const dip=shock?shock*age**3*Math.exp(-age)*(wide?.052:.114)*f:0
      const y=camH+(rise-back*tan(slope)-camH)*f-dip
      const liftShare=.66
      eye.set(p.x-sin(boom)*back,p.y+y-p.air+lift*liftShare,-p.s+cos(boom)*back)
      const free=eye.y,ground=h(eye.x,-eye.z)
      // Leave the low start view without stepping up to the chase
      // clearance on the very first frame of the run.
      const departure=menu?0:smooth(transition/.65)
      eye.y=departure?above(eye.y,ground+.7+.37*departure,1.17*departure):max(eye.y,ground+.7)
      // Keep the sight line clear of convex shoulders and jump lips,
      // including those between the camera and the skier.
      if(!menu){
        const target=p.y-p.sink+.42
        for(let i=1;i<6;i++){
          const t=i/6
          const floor=h(p.x+(eye.x-p.x)*t,p.s-(eye.z+p.s)*t)
          eye.y=above(eye.y,target+(floor+.21-target)/t,.6)
        }
      }
      // A narrow screen crops both sides of a gate well before the
      // crossing. Open the lens progressively on phones; keep a gradual
      // change in perspective as the skier picks up speed.
      const lens=wide?58+speed*6:54+speed*9
      camera.fov=helmetMode?76+8*narrow:(tall?61:48)*(1-f)+(lens+narrow*(wide?14:19-2*speed))*f
      // Ease out the extra landing room without a hard stop at one metre.
      // Match the boom's share of filtered lift so its delayed descent
      // doesn't tip the lens down and back up at touchdown.
      const foot=helmetMode?.345:(wide?.274:.23)+.036*speed+.046*(1-Math.exp(-1.25*lift))+narrow*.026+.021*rush+.051*view
      // On a convex lip let the boots slide lower before rotating the
      // whole view. Limit this freedom on steep or narrow passages.
      const room=back*.12
      const clearance=room*Math.tanh((eye.y-free)/room)
      const targetHeight=p.y-p.sink-liftShare*(p.air-lift)
      const aim=atan((targetHeight-eye.y+clearance-dip)/back)+atan((1-2*foot)*tan(camera.fov*Math.PI/360))
      // Leave collision clearance immediate. Only the pitch absorbs the
      // last short bump, and a change of framing starts on its own target.
      pitchAim=cut?aim:ease(pitchAim,aim,10,dt)
      lastMode=mode;aspect=width/height
      pitch=(tall?-.39:-.169)*(1-f)+pitchAim*f
      roll=-lean*(wide?.024:.043+.015*rush)*f
      if(helmetMode&&view<1){
        // Pass above the shell on the way out, then settle behind it.
        eye.lerp(visorEye,1-view)
        const arc=.87*(1-Math.exp(-13*view))*(1-view)**2
        eye.y=max(eye.y+arc,h(eye.x,-eye.z)+.83)
        heading=gaze+(heading-gaze)*view
        pitch=visorPitch+(pitch-visorPitch)*view
        roll=roll*view-lean*.072*(1-view)
        camera.fov=visorFov+(camera.fov-visorFov)*view
      }
    }
    tracking=helmetMode
    if(collision){
      // One damped deflection with a smaller rebound. Both start at
      // zero and depend only on the impact, even on a paused redraw.
      const kick=collision.strength*(fp?.42:wide?.68:1)*Math.exp(-13*since)
      eye.y-=kick*.132*sin(34*since)
      roll+=collision.side*kick*.047*sin(29*since)
    }
    camera.rotation.set(pitch,-heading,roll,'YXZ')
    // Reserve a central lane between both thumbs on small landscapes.
    const titleSpace=min(width/height<1.3?.194:.135,max(0,width-380)*.0004)
    const shift=tall||fp?0:titleSpace*(1-f)
    camera.setViewOffset(width,height,-width*shift,0,width,height)
    if(firstPerson)hands(camera,p,smooth(view/.075))
  }
  return {reset,update,reveal:()=>mask(false),get firstPerson(){return firstPerson}}
}
