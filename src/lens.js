import {clamp,smooth} from './world.js'

// Bearing from the tail, tilt, orbit radius in metres and vertical field
// of view. The drone uses the descent line and horizon as its reference.
const shots=[
  [1.07,.055,5.86,39],
  [2.76,.167,6.24,40],
  [.18,1.12,13.7,49],
  [.48,.14,8.86,49],
  [1.56,.045,6.35,43],
  [2.36,.48,54,52]
]

export function viewpoint(index,p,replay,world){
  const [angle,tilt,radius,fov]=shots[index]
  if(index===5){
    const path=flightPath(replay,world)
    const side=path?.side??1
    // Follow a finish from uphill, so neither the banner nor the clock
    // crosses the racer. Choose once for the whole clip, including seeks.
    const finish=world?.length-(path?.end??p.s)<62
    const bearing=finish?.65:angle
    return followRoofs({index,angle:bearing*side,side,tilt:tilt+(path?.rise??0),radius,fov,near:16,far:112,path,finish},world,replay)
  }
  // See the leading edge on the inside of the turn, clear of the plume.
  const side=Math.abs(p.carve)>.16?Math.sign(p.carve):p.board?-1:1
  return followRoofs({index,angle:angle*side,side,tilt,radius,fov,near:2.35,far:23},world,replay,p.at)
}

export function adjustLens(view,azimuth,tilt,scale){
  view.angle+=azimuth
  view.tilt=clamp(view.tilt+tilt,view.index===5?.36:-.62,1.48)
  view.radius=clamp(view.radius*scale,view.near,view.far)
}

// A uniform cubic B-spline through evenly spaced replay samples. The
// flight depends only on film time, including when scrubbing backwards.
function flightPath(replay,world){
  if(!replay||replay.end<=replay.start)return
  const {start,end}=replay
  const n=Math.ceil((end-start)/.84),step=(end-start)/n
  const keys=[]
  let margin=10,side=1
  for(let i=0;i<=n;i++){
    const p=replay.sample(start+i*step)
    keys.push({x:p.x,s:p.s,y:p.y-p.sink})
    // When the line comes near the trees, film from the piste side.
    // Select the bank once so it never flips in the middle of the shot.
    if(world?.width){
      const x=p.x-world.center(p.s),clear=world.width(p.s)-Math.abs(x)
      if(clear<margin){margin=clear;side=x>0?-1:1}
    }
  }
  const first=keys[0],last=keys[n]
  const heading=Math.atan2(last.x-first.x,Math.max(30,last.s-first.s))
  // Mirror the endpoints to keep the first and last poses in place
  // without making the camera stop at the ends of the shot.
  const mirror=(a,b)=>({x:2*a.x-b.x,s:2*a.s-b.s,y:2*a.y-b.y})
  keys.push(mirror(last,keys[n-1]))
  keys.unshift(mirror(first,keys[1]))
  function at(time=end){
    const u=clamp((time-start)/step,0,n),i=Math.min(n-1,Math.floor(u)),t=u-i
    const a=(1-t)**3/6,b=2/3-t*t+.5*t**3,d=t**3/6,c=1-a-b-d
    const blend=k=>a*keys[i][k]+b*keys[i+1][k]+c*keys[i+2][k]+d*keys[i+3][k]
    return {x:blend('x'),y:blend('y'),s:blend('s')}
  }
  return {at,heading,side,end:last.s,rise:.55*smooth((8-margin)/11)}
}

// A lens can be behind a wind lip even if its eye is clear.
function clearance(world,p,x,z,top,headroom=0){
  const ankle=Math.max(p.y-p.sink+.24,world.height(p.x,p.s)+.27)
  const n=Math.max(5,Math.ceil(Math.hypot(x,z)/.38))
  for(let i=1;i<=n;i++){
    const t=i/n
    const h=world.height(p.x+x*t,p.s-z*t)
    top=Math.max(top,ankle+(h+.145+.23*t-ankle)/t+headroom)
  }
  return top
}

// Ray/box intersection on the snow plane. Tilt above the roof or stop
// short of its eaves, whichever changes the chosen angle less.
function roofAngle(houses,p,bearing,radius){
  let tilt=-1
  const dx=Math.sin(bearing)||1e-9,dz=Math.cos(bearing)||1e-9
  for(const o of houses){
    const x=o.x-p.x,z=p.s-o.s
    if(Math.abs(x)>radius+7||Math.abs(z)>radius+7)continue
    const a=(o.roofWidth+.21)*Math.sign(dx),b=(o.roofDepth+.21)*Math.sign(dz)
    const near=Math.max(0,(x-a)/dx,(z-b)/dz)
    const far=Math.min(radius,(x+a)/dx,(z+b)/dz)
    if(far<near)continue
    const angle=Math.min(Math.atan2(o.y+o.height+.42-p.y+p.sink,near),Math.acos(near/radius))
    // Ease a grazing ray in over the padded corners as the user orbits.
    tilt=Math.max(tilt,-1+(angle+1)*smooth((far-near)/.39))
  }
  return tilt
}

const orbitRadius=(radius,arc)=>clamp(radius*(1+arc*(.60*arc-.24)),2.35,23)
const droneAngle=(arc,tall,finish)=>(finish?-1:1)*(.53*tall+(.13-.08*tall)*arc)

// Plan the rise before a house comes between the lens and the skier.
// The same path plays in either direction and on a direct seek.
function followRoofs(view,world,replay,focusTime){
  if(!world?.lodges?.length||!replay?.frames.length)return view
  const keys=[],{start,end}=replay,drone=view.index===5
  const n=Math.ceil((end-start)*30)||1
  for(let i=0;i<=n;i++){
    const p=replay.sample(start+(end-start)*i/n)
    const houses=world.lodges.filter(o=>Math.abs(o.s-p.s)<view.far+7&&Math.abs(o.x-p.x)<view.far+7)
    if(houses.length)keys.push({p,houses})
  }
  if(!keys.length)return view
  let angle,radius,aspect
  function plan(tall,mirror=1){
    angle=view.angle*mirror;radius=view.radius;aspect=tall
    const side=view.side*mirror
    let cost=0
    for(const key of keys){
      const {p,houses}=key
      const arc=view.index===4?p.orbit:0
      const yaw=drone?angle+side*droneAngle(p.orbit,tall,view.finish)-(view.path?.heading??0)
        :angle+side*1.24*arc-p.pan
      key.tilt=roofAngle(houses,p,yaw,drone?radius:orbitRadius(radius,arc))
      const weight=focusTime===undefined?1:1+6*smooth(1-Math.abs(p.at-focusTime)*2)
      cost+=weight*Math.max(0,key.tilt-view.tilt)
    }
    return cost
  }
  // Prefer the unobstructed side for the whole shot. Manual adjustments
  // keep this choice, even when dragging all the way around the rider.
  if(!drone&&plan(0,-1)+.25<plan(0)){
    view.angle*=-1
    view.side*=-1
  }
  view.rise=(p,bearing,distance,tall=0)=>{
    if(angle!==view.angle||radius!==view.radius||aspect!==tall)plan(tall)
    let tilt=roofAngle(world.lodges,p,bearing,distance)
    for(const key of keys){
      if(key.tilt<=tilt)continue
      const dt=p.at-key.p.at
      tilt=Math.max(tilt,key.tilt+.2-2*Math.sqrt(dt*dt+.01))
    }
    return tilt
  }
  return view
}

function aerial(camera,world,p,view,width,height,tall){
  const {sin,cos,atan2}=Math
  const arc=p.orbit||0
  const target=p.y-p.sink+.79
  const anchor=view.path?.at(p.at)
  // Keep the skier in the tighter frame when zooming in.
  const weight=clamp(view.radius/46)
  const x=anchor?(anchor.x-p.x)*weight:0
  const y=anchor?(anchor.y+.79-target)*weight:0
  const s=anchor?(anchor.s-p.s)*weight:0
  const station=p.s+s
  // Keep a long, slow diagonal across the hill. A portrait composition
  // looks more directly uphill to leave room on both sides of a turn.
  const heading=view.path?.heading??0
  const angle=view.angle+view.side*droneAngle(arc,tall,view.finish)
  const bearing=angle-heading,dx=sin(bearing),dz=cos(bearing)
  const grade=world.base?atan2(world.base(station-120)-world.base(station+120),240):.33
  const normal=clamp(view.tilt+(.33-grade)*.52-.028*arc,.32,1.50)
  const tilt=Math.max(normal,view.rise?.(p,bearing,view.radius,tall)??0)
  const follow=1.-smooth((tilt-normal)/.38)
  const range=view.radius*cos(tilt)
  const rx=dx*range+x*follow,rz=dz*range-s*follow
  // When pulled back over the uphill ridge, leave room under the
  // camera for the trees. The allowance tapers to zero at the skier.
  const headroom=26*smooth((view.radius-32)/54)
  const top=clearance(world,p,rx,rz,target+y*follow+view.radius*sin(tilt),headroom)
  const pitch=atan2(top-target-y*follow,range)
  camera.position.set(p.x+rx,top,-p.s+rz)
  camera.rotation.set(-pitch,bearing,0,'YXZ')
  camera.fov=view.fov+10*tall
  // Clear the two-row shutter controls in short portrait windows.
  const drop=.158-.09*smooth((600-height)/180)*smooth((565-width)/160)
  // From uphill, the finish is above the skier in the image. Leave
  // the upper third clear for the clock and the foot of the valley.
  const lead=view.finish?-.75:1
  camera.setViewOffset(width,height,-width*.182*lead*sin(angle),height*drop*lead*cos(angle),width,height)
  // The skier can move in the frame. Focus on their actual depth.
  return cos(pitch)*(rx*dx+rz*dz)+sin(pitch)*(top-target)
}

export function compose(camera,world,p,view,width,height){
  const {sin,cos,atan2}=Math
  const tall=smooth((1.12-width/height)/.66)
  if(view.index===5)return aerial(camera,world,p,view,width,height,tall)
  // A continuous dolly arc moves from a raised trailing view down to
  // the inside edge and out in front. Manual orbit and zoom stay relative.
  const arc=view.index===4?p.orbit||0:0
  const angle=view.angle+view.side*1.24*arc
  const radius=orbitRadius(view.radius,arc)
  const elevation=view.tilt+arc*(.19*arc-.09)
  const bearing=angle-(p.pan??p.yaw),dx=sin(bearing),dz=cos(bearing)
  const target=p.y-p.sink+.79
  const floor=r=>world.height(p.x+dx*r,p.s-dz*r)
  // Estimate the grade over a longer baseline at speed. Small wind lips
  // pass under the camera, while its actual clearance still uses the mesh.
  const base=1.8+6.6*smooth((p.speed||0)/30)
  const grade=atan2(floor(base)-floor(-base),2*base)
  const normal=clamp(elevation+grade*(1.-smooth((elevation-.48)/.97)),-.92,1.51)
  const tilt=Math.max(normal,view.rise?.(p,bearing,radius)??-1)
  const range=radius*cos(tilt)
  const top=clearance(world,p,range*dx,range*dz,target+radius*sin(tilt))
  camera.position.set(p.x+range*dx,top,-p.s+range*dz)
  camera.rotation.set(-atan2(top-target,range),bearing,0,'YXZ')
  camera.fov=view.fov+17*tall
  // Lead the turn into the empty side of the frame. A high camera leaves
  // space behind the bindings so the line through the powder remains visible.
  const room=smooth((radius-2.35)/3.8)
  const lead=.159*sin(angle)*(1.-.69*tall)
  const drop=-.051+.177*smooth((elevation-.4)/.69)+.047*smooth((Math.abs(Math.sin(angle/2))-.72)/.25)
  camera.setViewOffset(width,height,width*lead*room,height*drop*room,width,height)
  return Math.hypot(range,top-target)
}

// Integrate a circular aperture. A parallel shift of the sensor keeps
// the skier's focal plane fixed, even in an off-centre composition.
export function expose(camera,distance,count,draw,portrait=true){
  const {offsetX,offsetY,width,height}=camera.view
  const focus=camera.position.clone()
  const scale=height/(2*distance*Math.tan(camera.fov*Math.PI/360))
  const aperture=portrait?Math.min(.029,.006*distance):0
  try{
    for(let i=0;i<count;i++){
      const radius=aperture*Math.sqrt((i+.5)/count)
      const a=i*2.39996323,x=radius*Math.cos(a),y=radius*Math.sin(a)
      camera.position.copy(focus)
      camera.translateX(x).translateY(y)
      camera.setViewOffset(width,height,offsetX-x*scale,offsetY+y*scale,width,height)
      draw(i)
    }
  }finally{
    camera.position.copy(focus)
    camera.setViewOffset(width,height,offsetX,offsetY,width,height)
  }
}

// Move the camera with the skier during a short exposure. Keep the
// selected bearing and framing fixed while the terrain, spray and other
// racer move past at their actual relative speeds. Sampling in time
// order lets the track renderer extend the same patch between frames.
export function panShot(camera,distance,count,draw,{portrait,pose,replay,track}){
  // Use a faster shutter for a spinning rider. Wrap the angle across
  // touchdown so a completed revolution is never mistaken for a snap.
  const a=replay.sample(pose.at-.008),b=replay.sample(pose.at+.008)
  const turn=field=>{
    const delta=(b[field]??0)-(a[field]??0)
    return Math.atan2(Math.sin(delta),Math.cos(delta))
  }
  const rotation=Math.hypot(turn('flip'),turn('spin'))
  const span=Math.min(replay.end-replay.start,.012,distance*.026/Math.max(1,pose.speed),
    .0032*distance*(b.at-a.at)/Math.max(.0001,rotation))
  const start=clamp(pose.at-span/2,replay.start,replay.end-span)
  const origin=camera.position.clone(),subject=origin.clone()
  track(pose,origin)
  const depth=-camera.worldToLocal(subject.copy(origin)).z
  expose(camera,depth,count,i=>{
    const t=start+span*(i+.5)/count
    let p=replay.sample(t)
    // An impact can move the bindings discontinuously to clear a trunk.
    // Do not smear that correction across the frame.
    const travel=Math.hypot(p.x-pose.x,p.y-pose.y,p.s-pose.s)
    if(travel>Math.abs(t-pose.at)*(Math.max(p.speed,pose.speed)+12)+.045)p=pose
    track(p,subject)
    camera.position.add(subject.sub(origin))
    draw(i,p)
  },portrait)
}
