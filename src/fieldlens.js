import {clamp,smooth} from './world.js'
import {herdPose} from './wildlife.js'
import {blink} from './fauna.js'

const {sin,cos,abs,hypot,atan2,max,min,PI}=Math

// The simulation's encounter timestamp and the film clock have different
// origins. Select an actual frame, while the ears are up and before the
// first animal has turned away. A partial clip can still show the flight.
export function fieldView(world,replay){
  if(!world?.explore||world.session||!world.habitats?.length||!replay?.frames?.length)return null
  const {frames}=replay
  let site,event,best,start,end
  let cost=Infinity
  for(let i=frames.length-1;i>=0;i--){
    const p=frames.at(i)
    if(p.at<replay.start)break
    const e=p.encounter
    if(!event){
      if(!e||p.time-e.at>4.8||p.time<e.at)continue
      site=world.habitats.find(s=>s.id===e.id)
      if(!site)continue
      event=e
    }
    const elapsed=p.time-event.at
    if(elapsed<-.62)break
    // Keep the subject and camera on the detailed snow around the rider.
    if(hypot(site.x-p.x,site.s-p.s)>65){
      if(best)break
      continue
    }
    const seen=e?.id===event.id&&e.at===event.at&&elapsed>=0
    if(!seen&&!best)break
    end??=p.at
    start=p.at
    if(seen){
      const score=abs(elapsed-(site.kind==='fox'?.497:.37))+.32*blink(p.at)
      if(score<cost){best=p;cost=score}
    }
  }
  if(!best)return null
  const {side,kind}=site
  const anchor=herdPose(world,site,0,{})
  // Frame the approach just past the animal's muzzle. Keep the camera
  // outside its path even if the skier turned across the line of sight.
  const rider=anchor.yaw-atan2(anchor.x-best.x,anchor.s-best.s)
  const cross=clamp(side*atan2(sin(rider),cos(rider))-.35,.71,1.36)
  const radius=kind==='stag'?8.2:kind==='fox'?2.68:6.26
  return {index:6,site,side,at:best.at,start,end,angle:PI-anchor.yaw+side*cross,
    arc:side*(cross-.16),tilt:kind==='fox'?-.05:-.074,
    radius,near:radius*.45,far:18,fov:24.5}
}

// Trace back from low on the chest to the lens. A snow bank between
// the two can hide the legs even when the camera itself is clear.
function clear(world,q,x,s,top){
  const y=q.y+.092,n=max(4,Math.ceil(hypot(x,s)/.36))
  for(let i=1;i<=n;i++){
    const u=i/n
    const snow=world.height(q.x+u*x,q.s+u*s)
    top=max(top,y+(snow+.033+.19*u-y)/u)
  }
  return top
}

// A long orbit can run through a second animal on the far side of
// the glade. Ease over its outline as it enters the line of sight.
function overHerd(world,site,pose,q,x,s,top){
  const span=hypot(x,s)
  if(span<5)return top
  const fox=site.kind==='fox'
  for(let i=1;i<=(fox?1:2);i++){
    const other=herdPose(world,site,i,pose)
    const a=other.x-q.x,b=other.s-q.s
    const u=clamp((a*x+b*s)/(span*span))
    const gap=hypot(a-x*u,b-s*u)
    if(gap>=3||u===0)continue
    const crown=other.y+(fox?1.06:i===1?2.23:1.91)
    const rise=(crown-(q.y+.092)*(1-u))/u-top
    top+=max(0,rise)*smooth((3-gap)/1.87)
  }
  return top
}

export function frameWildlife(camera,world,pose,view,width,height){
  const {site,side,radius}=view
  const q=herdPose(world,site,0,pose)
  const dt=pose.encounter?.id===site.id?(pose.herdTime??pose.time)-pose.encounter.at:-1
  const follow=smooth((dt-.54)/2.1)
  const tall=smooth((1.14-width/height)/.72)
  const fox=site.kind==='fox',stag=site.kind==='stag'
  const bearing=view.angle-view.arc*follow
  // Tighten onto the face from the side and front. From the rear keep
  // the existing aim so that the camera stays behind the lifted tail.
  const room=smooth((radius-view.near)/(view.near*.86))
  const close=(1-room)*smooth((.65-cos(bearing+q.yaw))/.68)
  const lift=(fox?.298:stag?1.182:.855)+close*(fox?.124:stag?.49:.39)
  const fore=(fox?-.16:stag?.16:.08)+close*(fox?.436:stag?.47:.34)
  // Follow the body on the bank, not the vertical above its hoofprint.
  // Exclude the cyclic bounce of the animal's back from the dolly.
  const along=fore*cos(q.pitch)-lift*sin(q.pitch)*cos(q.roll)
  const lateral=-lift*sin(q.roll)
  const x=along*sin(q.yaw)+lateral*cos(q.yaw)
  const s=along*cos(q.yaw)-lateral*sin(q.yaw)
  const y=q.y+lift*cos(q.pitch)*cos(q.roll)+fore*sin(q.pitch)
  const dx=sin(bearing),ds=-cos(bearing)
  const h=r=>world.height(q.x+dx*r,q.s+ds*r)
  const grade=atan2(h(2)-h(-2),4)
  const tilt=clamp(view.tilt+grade*(1-smooth((view.tilt-.43)/.96)),-.95,1.51)
  let d=radius*cos(tilt)
  const desired=y+radius*sin(tilt)
  let top=clear(world,q,x+dx*d,s+ds*d,desired)
  // Lifting a low lens over a bank shortens the effective radius. Slide
  // it back along the ground so maximum zoom still clears the fox tail.
  if(top>desired&&tilt<0){
    const reach=radius*cos(atan2(top-y,d))
    if(reach>d+.001){
      d=reach
      top=clear(world,q,x+dx*d,s+ds*d,desired)
    }
  }
  top=overHerd(world,site,pose,q,x+dx*d,s+ds*d,top)
  camera.position.set(q.x+x+dx*d,top,-q.s-s-ds*d)
  camera.rotation.set(-atan2(top-y,d),bearing,0,'YXZ')
  // Preserve horizontal room for the tail when the frame is narrow.
  const full=view.fov+(fox?34:21)*tall
  const fit=2*Math.atan((fox?.337:.256)*height/width)*180/PI
  camera.fov=max(full,fit)
  const lead=side*(fox?.073:.094)*(1-1.82*follow)*(1-.82*tall)*room
  camera.setViewOffset(width,height,-width*lead,height*.012,width,height)
  return hypot(d,top-y)
}
