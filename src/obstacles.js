import {catchNet} from './netline.js'

// The balcony projects beyond both gables. The camera also needs the snow
// overhangs, which are wider than the walls at the rider's height.
export function lodgeBoundary(x,s,y){
  return {x,s,y,halfWidth:4.21,halfDepth:4.44,height:9,roofWidth:5.34,roofDepth:4.70,eave:4.4}
}

const lodgeSide=o=>o.roofWidth+.52
const lodgeEnd=o=>o.halfDepth+1.12

// In midair a deflection changes the approach to the slope instantly.
// Give the board time to rotate and match the actual pitch by touchdown.
export function pitchSpeed(p,age=p.collision?p.time-p.collision.at:1){
  const speed=p.jump||0
  if(!p.collision||age>=.12||!(p.flight>age))return speed
  const t=Math.max(0,age/.12),h=Math.min(1,p.air/.28)
  const blend=(1-t*t*(3-2*t))*h*h*(3-2*h)
  return speed+((p.collision.jump??speed)-speed)*blend
}

// Project a step onto the face it crossed. Distance along the run never
// decreases. Leave room for the ski tips even after turning broadside.
function slidePastLodge(o,p,oldX,prev,inward,sliding){
  const x=p.x-o.x,side=lodgeSide(o),end=lodgeEnd(o),front=o.s-end
  if(p.s<=front||p.s>=o.s+end||Math.abs(x)>=side)return
  if(prev<=front){
    p.s=front
    // Continue in the direction of the first deflection. Only take the
    // outside corner when already skimming it, away from the centre.
    const outward=x*inward<1.8-side&&p.yaw*inward<0
    const direction=sliding?Math.sign(p.yaw):outward?-inward:inward
    const keep=.28+.25*Math.max(0,Math.sin(p.yaw)*direction)
    p.yaw=direction*1.32
    return keep
  }else{
    const normal=Math.sign(oldX-o.x)||inward
    p.x=o.x+side*normal
    const keep=.32+.44*Math.cos(p.yaw)
    p.yaw=normal*.42
    return keep
  }
}

// Sweep the body against the trunk, then spend the rest of the step on
// the downhill tangent. A glancing contact costs less than a direct hit.
// Neither a grace period nor a large change of heading can skip the trunk.
function glance(o,p,oldX,prev,inward,dx,ds,travel){
  const x=oldX-o.x,s=prev-o.s,r=o.r+.39
  if(Math.abs(x)>r+travel||Math.abs(s)>r+travel)return
  if(o.height&&p.y-p.sink>o.y+o.height)return
  const along=-x*dx-s*ds,cross=x*ds-s*dx
  if(Math.abs(cross)>=r)return
  const d=along-Math.sqrt(r*r-cross*cross)
  if(d>travel)return
  let nx,ns
  if(d<0){
    // Also allow starting in contact, e.g. after landing beside a tree.
    if(x*x+s*s>=r*r-1e-8&&along<=0)return
    ns=s/r
    nx=(Math.sign(x)||inward)*Math.sqrt(Math.max(0,1-ns*ns))
  }else{
    nx=(x+dx*d)/r
    ns=(s+ds*d)/r
  }
  const side=Math.sign(nx)||inward
  const keep=.22+.35*Math.abs(cross)/r
  const rest=(travel-Math.max(0,d))*keep
  p.x=o.x+nx*r+side*Math.max(0,-ns)*rest
  p.s=Math.max(prev,o.s+ns*r+Math.abs(nx)*rest)
  p.yaw=side*Math.min(1.32,Math.atan2(Math.max(0,-ns),Math.abs(nx))+.24)
  return keep
}

export function obstacleField(obstacles){
  const bins=new Map()
  for(const o of obstacles){
    // Include all intersected bins plus one 120 Hz step at top speed.
    const reach=(o.reach??(o.halfDepth?lodgeEnd(o):o.r+.39))+.36
    for(let i=Math.floor((o.s-reach)/5);i<=Math.floor((o.s+reach)/5);i++){
      if(!bins.has(i))bins.set(i,[])
      bins.get(i).push(o)
    }
  }
  let last
  function reset(){last=null}
  function atPorch(p){
    // The sweep pins s to the front face exactly until a boot clears it.
    return last?.halfWidth>0&&p.s===last.s-lodgeEnd(last)&&Math.abs(p.x-last.x)<lodgeSide(last)
  }
  function sweep(p,oldX,prev,inward,dx,ds,travel){
    const nearby=bins.get(Math.floor(prev/5))
    if(!nearby)return
    for(const o of nearby){
      let net,keep
      if(o.kind==='net'){
        net=catchNet(o.points,p,oldX,prev,dx,ds,travel)
        keep=net?.keep
      }else if(o.halfWidth)keep=slidePastLodge(o,p,oldX,prev,inward,o===last)
      else keep=glance(o,p,oldX,prev,inward,dx,ds,travel)
      if(!keep)continue
      const {slip,turn,carve}=p
      // The boots and board turn into the new line over the next few
      // tenths of a second, sweeping snow broadside as momentum changes.
      p.slip=p.boardYaw-p.yaw
      p.boardYaw=p.yaw+p.slip
      p.carve=p.turn=0
      if(o===last||net&&p.netTouch)return
      last=o
      // Measure the side in the incoming rider's frame. A long wall
      // makes contact along its normal, not at the centre of the house.
      const bearing=net?-net.normal:o.halfWidth?(prev<=o.s-lodgeEnd(o)?-dx:o.x-oldX)
        :(o.x-oldX)*ds-(o.s-prev)*dx
      const side=Math.sign(bearing)||-Math.sign(p.yaw)
      const kind=o.kind||(o.halfWidth?'lodge':'tree')
      // About 22 m/s of lost speed is a full-strength blow. Store the
      // incoming pose once. Camera, rider and audio share the same event.
      const strength=Math.min(1,p.speed*(1-keep)/22)
      return {...(net??{x:o.x,s:o.s,keep}),at:p.time,side,kind,speed:p.speed,strength,
        yaw:p.boardYaw-slip,slip,turn,carve,jump:p.jump}
    }
  }
  return {reset,sweep,atPorch}
}
