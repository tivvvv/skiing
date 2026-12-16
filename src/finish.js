import {PerspectiveCamera} from 'three'
import {clamp} from './world.js'
import {postOffset} from './gantry.js'

// The results use a dedicated camera. Off-axis projection moves the
// picture into the space beside the times without turning the lens away
// from the skier or changing their next chase or helmet camera.
export function finishCamera(){
  return new PerspectiveCamera(48,1,.12,35000)
}

export function frameFinish(camera,world,p,other,width,height,panel){
  const side=width>height&&panel.left>width*.24
  const top=!side&&panel.top>height*.2
  const w=side?panel.left:width,h=top?panel.top:height
  const dx=other.x-p.x,ds=other.s-p.s
  const gap=Math.hypot(dx,ds)
  const edge=p.x-world.center(world.length)
  const racing=gap<4.6&&Math.abs(other.y-p.y)<3
  // From the outside lane, look outwards from the piste. Placing
  // the camera beyond the skier there can put it inside a lodge.
  const flank=Math.abs(edge)
  const inside=flank>world.width(world.length)-4||flank>postOffset-5&&flank<postOffset
  let angle=(inside?-.84:.84)*Math.sign(edge||1)+clamp(p.yaw,-.22,.22)
  const range=5.4
  if(racing){
    // Look across the line joining the two skiers. A small lead then
    // reads as separation instead of a pair of overlapping helmets.
    angle=clamp(Math.atan2(-ds*Math.sign(dx||1),Math.abs(dx)),-1.21,1.21)
  }else if(ds>0&&Math.hypot(dx-range*Math.sin(angle),ds-range*Math.cos(angle))<3.25){
    // The winner can already be skiing through the original viewpoint.
    angle=-angle
  }
  const c=Math.cos(angle),s=Math.sin(angle)
  const across=racing?ds*s-dx*c:0
  const rise=racing?other.y-other.sink-p.y+p.sink:0
  // A skier who is closer to the lens occupies more of the frame.
  // Centre the two projected chests, not their midpoint on the snow.
  const distance=range+Math.abs(across)*.67
  const magnify=racing?distance/(distance-s*dx-c*ds):1
  const span=across*magnify,lift=rise*magnify
  const scale=Math.min(w/(3.65+Math.abs(span)),h/(4.25+Math.abs(lift)))
  const y=p.y-p.sink+.77
  camera.position.set(p.x+s*distance,y-.07,-p.s-c*distance)
  camera.lookAt(p.x,y,-p.s)
  const x=w*.5-span*scale*.5
  const mid=h*(side?.45:.5)+lift*scale*.5
  camera.fov=360/Math.PI*Math.atan(height/(2*scale*distance))
  camera.setViewOffset(width,height,width*.5-x,height*.5-mid,width,height)
  camera.updateMatrixWorld()
}
